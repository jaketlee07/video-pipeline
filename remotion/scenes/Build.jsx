import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { H, PERSPECTIVE, W } from "../screen.js";
import { colors, fonts, graded, lookStyle } from "../theme.js";
import { StyledLabel } from "./LookLabel.jsx";

// A before-and-after told in 3D (`media.build`, set by the scene planner): the
// camera starts straight down on the site, its outline draws in amber, the camera
// tilts toward the horizon, and then, at `wipeAt` (the moment the plain
// before-and-after would wipe, so the whoosh lands on it):
//   "rise"   the new building rises out of the ground with its real roof from the
//            after photo, while the ground turns into the after year;
//   "sink"   the old building, standing with its real roof from the before photo,
//            sinks into the ground, which turns into the after year; its outline stays;
//   "ghost"  a building that was proposed and never built rises as a see-through
//            amber frame over the site as it is today (the after photo only).
// The building stands on its real outline from the map (`media.outline`, one ring
// as shares of the frame), a wall along each edge and the roof cut to its shape;
// with none (a proposed building), on the site's box. Plain CSS 3D (Chrome draws
// it). The ground fades at its edges into the look's background, since a tilted
// photo shows its far edge. Walls are drawn taller than true scale for a low
// building, so they read.
//
// One clock across the scenes that hold the shot (`elapsed`, as Change.jsx);
// under words (`dim`) it shows how it ends, held still.

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const ease = Easing.inOut(Easing.cubic);
const WAREHOUSE = /warehouse|fulfil|distribution|logistics|data cent/i;

// The outline in pixels, without points closer than `min` to the last one kept
// (a mapped outline can have hundreds), and without a closing point that repeats the first.
function cleaned(points, min = 8) {
  const kept = [];
  for (const p of points) if (!kept.length || Math.hypot(p[0] - kept.at(-1)[0], p[1] - kept.at(-1)[1]) >= min) kept.push(p);
  if (kept.length > 3 && Math.hypot(kept[0][0] - kept.at(-1)[0], kept[0][1] - kept.at(-1)[1]) < min) kept.pop();
  return kept;
}

export function Build({ media, dim = false }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const intro = media.intro !== false;
  const at = media.wipeAt ?? Math.max(2.2 * fps, durationInFrames * 0.32);
  // A held scene carries the clock on; one that doesn't know where it got to, and a
  // shot under words, show the end.
  const clock = dim || (!intro && media.elapsed == null) ? at + 6 * fps : frame + (intro ? 0 : media.elapsed);
  const s = (sec) => sec * fps;
  const kind = media.build;
  const ghost = kind === "ghost";
  const sink = kind === "sink";

  // The camera: straight down, then tilting toward the horizon and turning slowly
  // about the site, pushing in a little the whole time. For a building that sinks,
  // the camera gets low before it goes, so it's seen going down, not just shrinking;
  // a rise tilts as it rises.
  const low = sink ? [at - s(2), at - s(0.1)] : [at - s(0.9), at + s(1.6)];
  const tilt = interpolate(clock, low, [0, sink ? 58 : 44], { ...clamp, easing: ease });
  const turn = -Math.min(16, Math.max(0, clock - low[0]) * (2.4 / fps));
  // Lower down, closer in, so the far edge of the photo stays out of the frame.
  const zoom = Math.min(sink ? 1.5 : 1.34, 1.1 + clock * (0.028 / fps) + (sink ? (tilt / 58) * 0.12 : 0));
  // The outline draws before the move; the building moves on the beat; the ground
  // turns into the after year just after.
  const drawn = interpolate(clock, [at - s(1.8), at - s(0.6)], [0, 1], { ...clamp, easing: ease });
  // A rise springs up; a sink goes down slowly and evenly over two seconds, so it's
  // watched going, and the ground turns once it's mostly gone.
  const move = sink ? interpolate(clock, [at, at + s(2.2)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) }) : spring({ frame: clock - at, fps, config: { damping: 24, stiffness: 55 } });
  const today = ghost ? 1 : interpolate(clock, sink ? [at + s(1.5), at + s(2.7)] : [at + s(0.4), at + s(1.9)], [0, 1], { ...clamp, easing: ease });

  const { x0, x1, y0, y1 } = media.site;
  const ring = media.outline?.length > 2 ? cleaned(media.outline.map(([fx, fy]) => [fx * W, fy * H])) : cleaned([[x0 * W, y0 * H], [x1 * W, y0 * H], [x1 * W, y1 * H], [x0 * W, y1 * H]], 0);
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const [w, h] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  const [cx, cy] = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
  const height = Math.max(60, Math.min(130, 0.32 * Math.min(w, h)));
  const z = height * (sink ? 1 - move : move);
  const sides = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length];
    return { x: p[0], y: p[1], length: Math.hypot(q[0] - p[0], q[1] - p[1]), angle: Math.atan2(q[1] - p[1], q[0] - p[0]) };
  });
  const edge = sides.reduce((sum, s) => sum + s.length, 0);
  const longest = Math.max(...sides.map((s) => s.length));
  const points = ring.map(([px, py]) => `${px},${py}`).join(" ");
  const clip = `polygon(${ring.map(([px, py]) => `${px}px ${py}px`).join(", ")})`;
  // The same outline from the building's own top left, for the roof.
  const [x0r, y0r] = [Math.min(...xs), Math.min(...ys)];
  const localPoints = ring.map(([px, py]) => `${px - x0r},${py - y0r}`).join(" ");
  const localClip = `polygon(${ring.map(([px, py]) => `${px - x0r}px ${py - y0r}px`).join(", ")})`;

  const fade = `radial-gradient(ellipse 62% 66% at ${(cx / W) * 100}% ${(cy / H) * 100}%, black 58%, transparent 100%)`;
  const ground = (src, opacity) => (
    <Img src={staticFile(src)} style={{ position: "absolute", left: 0, top: 0, width: W, height: H, objectFit: "cover", opacity, filter: graded("contrast(1.06) saturate(1.12)"), maskImage: fade, WebkitMaskImage: fade }} />
  );
  // Walls: vertical ribs, lit by which way they face (the light from the upper
  // left); a band of loading-dock doors along a warehouse's long sides. A wall
  // stands on its edge: turned to the edge's angle, then stood up.
  const ribs = (base) => `repeating-linear-gradient(90deg, ${base} 0 14px, rgba(0,0,0,0.06) 14px 16px)`;
  const docked = WAREHOUSE.test(`${media.label} ${media.was ?? ""}`);
  const docks = "repeating-linear-gradient(90deg, transparent 0 22px, rgba(40,46,56,0.75) 22px 40px)";
  const grey = (side) => {
    const v = Math.round(178 + 40 * Math.cos(side.angle - 0.5));
    return `rgb(${v}, ${v + 4}, ${v + 9})`;
  };
  const fill = (side) => (docked && side.length > 0.6 * longest ? `${docks} top / 100% 42% no-repeat, ${ribs(grey(side))}` : ribs(grey(side)));
  // A ghost is only its frame: amber edges on faint amber glass.
  const glass = `${colors.accent}2E`;
  const frameEdge = `3px solid ${colors.accent}`;
  const roofSrc = sink ? media.before.src : media.after.src;

  // What stood there: the old name until the ground has turned, then the new.
  const name = media.was && today < 0.5 ? media.was : media.label;
  const labelIn = intro ? interpolate(frame, [s(0.15), s(0.5)], [0, 1], clamp) : 1;

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, perspective: PERSPECTIVE, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: W,
          height: H,
          transformStyle: "preserve-3d",
          transformOrigin: `${cx}px ${cy}px`,
          transform: `rotateX(${tilt}deg) rotateZ(${turn}deg) scale3d(${zoom}, ${zoom}, ${zoom})`,
        }}
      >
        {!ghost && ground(media.before.src, 1)}
        {ground(media.after.src, today)}
        {/* The outline in the brand's amber: it fades as a new building rises, and
            stays where an old one stood or a proposed one would have. */}
        <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
          <polygon points={points} fill={ghost ? `${colors.accent}22` : "none"} stroke={colors.accent} strokeWidth={7} strokeLinejoin="round" strokeDasharray={ghost ? "26 16" : edge} strokeDashoffset={ghost ? 0 : edge * (1 - drawn)} opacity={ghost ? drawn : kind === "rise" ? 1 - 0.7 * move : drawn} />
        </svg>
        {/* Its shadow on the ground, cast to the lower right (blurred outside the cut, so it's soft). */}
        {!ghost && (
          <div style={{ position: "absolute", inset: 0, filter: "blur(18px)", opacity: Math.min(1, (z / height) * 1.2), transform: `translate(${z * 0.5}px, ${z * 0.25}px)` }}>
            <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)", clipPath: clip }} />
          </div>
        )}
        {z > 0.5 &&
          sides.map((side, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: side.x,
                top: side.y,
                width: side.length + 1,
                height: z,
                transformOrigin: "top left",
                transform: `rotateZ(${side.angle}rad) rotateX(90deg)`,
                ...(ghost ? { background: glass, borderLeft: frameEdge, borderBottom: frameEdge } : { background: fill(side) }),
              }}
            />
          ))}
        {/* The roof: the photo's own roof, cut to the outline and lifted; a ghost's is
            its frame. Only as big as the building (a sheet the size of the frame, cut
            down, let Chrome draw the back wall over a corner of it), and half a pixel
            above the walls' tops so their edges don't meet exactly. */}
        {z > 0.5 && (
          <div style={{ position: "absolute", left: x0r, top: y0r, width: w, height: h, transform: `translateZ(${z + 0.5}px)`, ...(ghost ? {} : { filter: graded("brightness(0.97)") }) }}>
            {ghost ? (
              <svg width={w} height={h} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
                <polygon points={localPoints} fill={glass} stroke={colors.accent} strokeWidth={3} strokeLinejoin="round" />
              </svg>
            ) : (
              <div style={{ position: "absolute", inset: 0, backgroundImage: `url(${staticFile(roofSrc)})`, backgroundSize: `${W}px ${H}px`, backgroundPosition: `${-x0r}px ${-y0r}px`, clipPath: localClip }} />
            )}
          </div>
        )}
      </div>
      {dim && <AbsoluteFill style={{ background: dim === "light" ? "radial-gradient(ellipse at 50% 50%, rgba(8, 12, 20, 0.5) 0%, rgba(8, 12, 20, 0.28) 80%)" : "radial-gradient(ellipse at 50% 45%, rgba(8, 12, 20, 0.62) 0%, rgba(8, 12, 20, 0.84) 75%)" }} />}
      {!dim && labelIn > 0 && lookStyle.label !== "bar" && <StyledLabel text={name} note={media.sublabel} p={labelIn} at={media.at} />}
      {!dim && labelIn > 0 && lookStyle.label === "bar" && (
        <>
          <AbsoluteFill style={{ background: "radial-gradient(ellipse at 0% 0%, rgba(8, 12, 20, 0.7) 0%, rgba(8, 12, 20, 0) 42%)", opacity: labelIn }} />
          <div style={{ position: "absolute", left: 70, top: 58, display: "flex", gap: 18, opacity: labelIn }}>
            <div style={{ width: 8, borderRadius: 4, background: colors.accent }} />
            <div>
              <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 58, lineHeight: 1, letterSpacing: 1, color: colors.overlay, textTransform: lookStyle.caps, textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>{name}</div>
              {media.sublabel && <div style={{ marginTop: 8, fontFamily: fonts.body, fontWeight: 600, fontSize: 30, color: colors.overlay, opacity: 0.9, textShadow: "0 1px 6px rgba(0,0,0,0.8)" }}>{media.sublabel}</div>}
            </div>
          </div>
        </>
      )}
      {!dim && (
        <div style={{ position: "absolute", left: 70, bottom: 84, display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ padding: "8px 26px 4px", borderRadius: 8, background: "rgba(14, 20, 32, 0.82)", fontFamily: fonts.figure, fontWeight: 800, fontSize: 92, lineHeight: 1, letterSpacing: 2, color: colors.overlay }}>
            {today > 0.5 ? media.after.year : media.before.year}
          </div>
          {ghost && (
            <div style={{ padding: "10px 22px 6px", border: `4px solid ${colors.accent}`, borderRadius: 6, background: "rgba(14, 20, 32, 0.82)", fontFamily: fonts.figure, fontWeight: 800, fontSize: 54, lineHeight: 1, letterSpacing: 2, color: colors.accent, opacity: interpolate(clock, [at + s(1.2), at + s(1.6)], [0, 1], clamp) }}>
              NEVER BUILT
            </div>
          )}
        </div>
      )}
      {/* Darkens the bottom edge so the imagery credit stays readable. */}
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.55) 0%, rgba(8, 12, 20, 0) 16%)" }} />
      <div style={{ position: "absolute", right: 28, bottom: 22, fontFamily: fonts.body, fontWeight: 500, fontSize: 20, color: "rgba(243, 239, 230, 0.7)", textShadow: "0 1px 3px rgba(0, 0, 0, 0.8)" }}>Imagery: USDA NAIP · Microsoft Planetary Computer</div>
    </AbsoluteFill>
  );
}
