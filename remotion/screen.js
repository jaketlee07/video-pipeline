// Where things sit on screen, for the scenes that draw them and for src/beats.mjs,
// which keeps number tags off the names on a map: the ground under an aerial or a
// satellite map (where its camera is at a moment of the shot, where a point on
// the ground lands on screen, and where the names drawn on it sit), and where a
// number tag goes. Plain JavaScript with no Remotion, so Node can load it too.

export const W = 1920;
export const H = 1080;
// Kept clear at the bottom of the frame, where YouTube's player controls and
// closed captions sit.
export const BOTTOM_SPACE = 120;
// The camera tilts toward the horizon as it arrives, like a drone leveling off,
// and turns a little. A regional map is tilted from the start.
export const PERSPECTIVE = 1600;
export const TILT = 34;
export const MAP_TILT = 40;
export const TURN = 5;
const radians = (deg) => (deg * Math.PI) / 180;

// Where a point on the ground (in frame pixels, from the frame's center) lands on
// screen under the tilt and turn, or null if it's behind the camera.
export function project([x, y], tilt, turn) {
  const [a, b] = [radians(turn), radians(tilt)];
  const [u, v] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const z = v * Math.sin(b);
  if (z >= PERSPECTIVE * 0.9) return null;
  const k = PERSPECTIVE / (PERSPECTIVE - z);
  return [W / 2 + u * k, H / 2 + v * Math.cos(b) * k];
}

// Whether the ground image (half-width hw, half-height hh, centered) still fills
// the frame at this tilt and turn: each corner of the screen traced back to the ground.
export function covers(tilt, turn, hw, hh) {
  const [a, b] = [radians(turn), radians(tilt)];
  return [
    [-W / 2, -H / 2],
    [W / 2, -H / 2],
    [-W / 2, H / 2],
    [W / 2, H / 2],
  ].every(([xs, ys]) => {
    const v = (ys * PERSPECTIVE) / (PERSPECTIVE * Math.cos(b) + ys * Math.sin(b));
    if (!(v * Math.sin(b) < PERSPECTIVE * 0.9)) return false;
    const u = (xs * (PERSPECTIVE - v * Math.sin(b))) / PERSPECTIVE;
    const [x, y] = [u * Math.cos(a) + v * Math.sin(a), -u * Math.sin(a) + v * Math.cos(a)];
    return Math.abs(x) <= hw && Math.abs(y) <= hh;
  });
}

// Remotion's Easing.inOut(Easing.cubic) and a clamped interpolate, for Node.
// Aerial.jsx passes Remotion's own, so what it draws doesn't change.
export const easeInOutCubic = (t) => (t < 0.5 ? (2 * t) ** 3 / 2 : 1 - (2 * (1 - t)) ** 3 / 2);
const clamped = (x, [a, b], [c, d]) => c + (d - c) * Math.min(1, Math.max(0, (x - a) / (b - a)));

/**
 * The camera `t` of the way through the shot (0 to 1): how far along its move
 * it is (`p`), the meters per screen pixel, which image level is the finest that
 * fills the frame, and the tilt and turn. `ease` and `interpolate` (clamped) are
 * Remotion's inside a render.
 */
export function groundView(media, t, { ease = easeInOutCubic, interpolate = clamped } = {}) {
  const isMap = media.move === "map";
  const intro = media.intro !== false;
  const arriving = intro && (media.move ?? "in") === "in";
  const p = isMap ? ease(t) : !intro ? t : arriving ? 0.9 * ease(Math.min(t / 0.75, 1)) + 0.1 * t : 0.85 * ease(t) + 0.15 * t;
  const mpp = Math.exp(Math.log(media.startMpp) + (Math.log(media.endMpp) - Math.log(media.startMpp)) * p);
  // Screen pixels per image pixel.
  const scales = media.levels.map((l) => l.mpp / mpp);
  let finest = 0;
  for (const [i, s] of scales.entries()) if (media.levels[i].width * s >= W && media.levels[i].height * s >= H) finest = i;
  // The tilt wanted now, then as much of it as the widest image shown can cover.
  const wanted = isMap ? MAP_TILT : arriving ? TILT * ease(interpolate(t, [0.45, 0.85], [0, 1])) : TILT;
  const turn = (isMap ? 2 : 1) * TURN * (t - 0.5) * (wanted / TILT);
  const under = media.levels[Math.max(0, finest - 1)];
  const [hw, hh] = [(under.width * scales[Math.max(0, finest - 1)]) / 2, (under.height * scales[Math.max(0, finest - 1)]) / 2];
  let tilt = wanted;
  while (tilt > 0 && !covers(tilt, turn, hw, hh)) tilt -= 0.5;
  tilt = Math.max(0, tilt);
  return { isMap, intro, arriving, p, mpp, scales, finest, tilt, turn };
}

// When the marks on the ground draw, as a share of the shot.
export const markTimes = (view) => (view.isMap ? [0.12, 0.4] : view.arriving ? [0.62, 0.8] : [0.04, 0.18]);
// When the pins land, as a share of the shot.
export const PINS_AT = 0.35;

/**
 * The names drawn on the ground at `t` (0 to 1) of a shot `frames` long, as
 * screen boxes { x0, y0, x1, y1, text }: each pin with its label and note, each
 * area's name and each nearby city's. Sizes follow Aerial.jsx's fonts, a little
 * generously, since a tag that only grazes a name still reads as covering it.
 */
export function groundNames(media, t, frames) {
  if (!media?.levels?.length) return [];
  const view = groundView(media, t);
  const onScreen = (pt) => project([pt.x / view.mpp, -pt.y / view.mpp], view.tilt, view.turn);
  const boxes = [];
  if (t >= 0.05) {
    for (const c of media.context ?? []) {
      const at = onScreen(c);
      if (at) boxes.push({ x0: at[0] - 8, y0: at[1] - 26, x1: at[0] + 16 + c.label.length * 18, y1: at[1] + 20, text: c.label });
    }
  }
  if (!view.intro || t > markTimes(view)[0]) {
    for (const a of media.areas ?? []) {
      const at = a.labelAt && onScreen(a.labelAt);
      if (!at) continue;
      const half = (a.label.length * 30) / 2;
      boxes.push({ x0: at[0] - half, y0: at[1] - 40, x1: at[0] + half, y1: at[1] + 12, text: a.label });
    }
  }
  const frame = t * Math.max(1, frames - 1);
  for (const [i, pin] of (media.pins ?? []).entries()) {
    const pinsAt = Math.round(PINS_AT * frames) + i * 6;
    if (frame < pinsAt) continue;
    const at = onScreen(pin);
    if (!at) continue;
    const width = 32 + pin.label.length * 32;
    const [x0, x1] = pin.labelLeft ? [at[0] - width, at[0] + 32] : [at[0] - 32, at[0] + width];
    boxes.push({ x0, y0: at[1] - 34, x1, y1: at[1] + 30, text: pin.label });
    const noteAt = pin.noteAt ?? pinsAt + 18;
    if (pin.note && frame >= noteAt) {
      const noteWidth = pin.note.length * 48;
      const [n0, n1] = pin.labelLeft ? [at[0] - 32 - noteWidth, at[0] - 32] : [at[0] + 32, at[0] + 32 + noteWidth];
      boxes.push({ x0: n0, y0: at[1] + 26, x1: n1, y1: at[1] + 112, text: pin.note });
    }
  }
  // Only what's in the frame: a name near the edge fades out.
  return boxes.filter((b) => b.x1 > 0 && b.x0 < W && b.y1 > 0 && b.y0 < H - 120);
}

/**
 * The site's own mark at `t` (0 to 1) of a shot `frames` long, as a screen box
 * { x0, y0, x1, y1, text }, once it has started to draw, or null: an aerial
 * zoom's outline or circle (Aerial.jsx) or a before-and-after's circle
 * (Change.jsx). A tag over it hides what the shot points at. A mark filling over
 * half the frame isn't one: the site is the whole picture, and no tag could miss it.
 */
export function siteMark(media, t, frames, fps = 30) {
  const box = markBox(media, t, frames, fps);
  if (!box) return null;
  const [x0, y0, x1, y1] = [Math.max(0, box.x0), Math.max(0, box.y0), Math.min(W, box.x1), Math.min(H, box.y1)];
  if (x1 <= x0 || y1 <= y0 || (x1 - x0) * (y1 - y0) > (W * H) / 2) return null;
  return box;
}

function markBox(media, t, frames, fps) {
  if (media?.kind === "change" && media.build && media.site) {
    // In 3D (Build.jsx) the building is the mark, from its outline drawing on; the
    // camera tilts and pushes in about it and the walls stand up the screen, so it
    // reaches further above it than its outline.
    const intro = media.intro !== false;
    const clock = t * Math.max(1, frames - 1) + (intro ? 0 : (media.elapsed ?? 0));
    const at = media.wipeAt ?? Math.max(2.2 * fps, frames * 0.32);
    if ((intro || media.elapsed != null) && clock < at - 1.8 * fps) return null;
    const { x0, x1, y0, y1 } = media.site;
    const [cx, cy] = [((x0 + x1) / 2) * W, ((y0 + y1) / 2) * H];
    const [rx, ry] = [((x1 - x0) * W * 1.34) / 2 + 40, ((y1 - y0) * H * 1.34) / 2 + 40];
    return { x0: cx - rx, y0: cy - ry - 170, x1: cx + rx, y1: cy + ry, text: "the building" };
  }
  if (media?.kind === "change") {
    if (!media.circle || !media.site) return null;
    // Drawn from 1.9 s after the wipe starts, on the shot's own clock (a held scene
    // carries on from `elapsed`).
    const intro = media.intro !== false;
    const clock = t * Math.max(1, frames - 1) + (intro ? 0 : (media.elapsed ?? 0));
    const wipeAt = media.wipeAt ?? Math.max(1.4 * fps, frames * 0.32);
    if ((intro || media.elapsed != null) && clock < wipeAt + 1.9 * fps) return null;
    // At the end of its slow push in, the most it covers.
    const push = 1.1;
    const { x0, x1, y0, y1 } = media.site;
    const [cx, cy] = [((x0 + x1) / 2) * W, ((y0 + y1) / 2) * H];
    const rx = Math.max(90, (((x1 - x0) * W * push) / 2) * 1.2);
    const ry = Math.max(70, (((y1 - y0) * H * push) / 2) * 1.2);
    return { x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry, text: "the circled site" };
  }
  const outlined = media?.outline?.length > 0;
  if (!media?.levels?.length || !(outlined || (media.circle && media.box))) return null;
  const view = groundView(media, t);
  if (view.intro && t < markTimes(view)[0]) return null;
  let points;
  if (outlined) points = media.outline.flat();
  else {
    const [x0, y0, x1, y1] = media.box;
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const rx = Math.max(90 * view.mpp, ((x1 - x0) / 2) * 1.3);
    const ry = Math.max(70 * view.mpp, ((y1 - y0) / 2) * 1.3);
    points = [[cx - rx, cy - ry], [cx + rx, cy - ry], [cx + rx, cy + ry], [cx - rx, cy + ry]];
  }
  const on = points.map(([x, y]) => project([x / view.mpp, -y / view.mpp], view.tilt, view.turn)).filter(Boolean);
  if (!on.length) return null;
  const [xs, ys] = [on.map((p) => p[0]), on.map((p) => p[1])];
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), text: outlined ? "the outlined site" : "the circled site" };
}

// A number tag (scenes/Beats.jsx): its size, and how far it sits from the bottom
// of the frame (higher over a flyover, to keep the attribution readable) or the top.
export const TAG = {
  size: (text) => (text.length <= 9 ? 150 : text.length <= 13 ? 124 : 104),
  noteSize: 38,
  bottom: (high) => BOTTOM_SPACE + (high ? 150 : 70),
  top: 70,
};

// The screen box a tag takes at `place` ("bottom" or "top"), a little generous.
export function tagBox({ text, note }, place = "bottom", high = false) {
  const size = TAG.size(text);
  const height = size * 0.95 + (note ? 10 + TAG.noteSize * 1.25 : 0);
  const width = Math.max(text.length * size * 0.6, (note?.length ?? 0) * TAG.noteSize * 0.55) + 40;
  const [y0, y1] = place === "top" ? [TAG.top - 10, TAG.top + height + 10] : [H - TAG.bottom(high) - height - 10, H - TAG.bottom(high) + 10];
  return { x0: (W - width) / 2, y0, x1: (W + width) / 2, y1 };
}

export const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
