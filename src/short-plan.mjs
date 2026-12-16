// A Short's plan (shots.json) turned into what remotion/VerticalShort.jsx draws.
// Nothing here reads a file or spends anything, so it's all in test/short.test.mjs.
//
// A shot is one of the ready-made KINDS below, named by `kind`, and says which
// `picture` it shows, what `of` it, and the `cue` (a word or phrase of the script) it
// starts on. Anything inside it can have its own `cue` to arrive on, and `until` to
// leave on. A shot written out by hand (`file`, `from`, `to`, `parts`, as
// VerticalShort.jsx describes them) works too, and any kind takes extra `parts`.
import { VOLUME } from "./sfx.mjs";

const W = 1080;
const H = 1920;
const MIDDLE = 540;
const PICTURE_Y = 610; // where the eye goes: the middle of the space above the captions
const TITLE_Y = 290;
const CAPTION_Y = 1130;
const CAPTION_HALF = 62;
const LABEL_Y = 1345;
const LOWEST = 1490; // the credit sits under this, and YouTube's own text under that

const round = (s) => Math.round(s * 1000) / 1000;
const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const asText = (x) => (typeof x === "string" ? { text: x } : x);

// ---- Words and times ----

const plain = (t) => t.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9$%']/g, "");

// When a cue is said: "dog" or "dog#2" for the second time, from `after` on.
export function cueAt(words, cue, after = 0) {
  const [phrase, nth = "1"] = cue.split("#");
  const want = phrase.split(/\s+/).map(plain);
  let n = Number(nth);
  for (let i = 0; i + want.length <= words.length; i++) {
    if (words[i].start < after - 0.001) continue;
    if (want.every((w, k) => plain(words[i + k].text) === w) && --n === 0) return words[i].start;
  }
  throw new Error(`shots.json: "${cue}" isn't said${after ? ` after ${after.toFixed(1)} s` : ""}.`);
}

// Two to four words at a time, broken at punctuation and where the picture changes.
export function captionsOf(words, cuts = []) {
  const lines = [];
  let line = [];
  const flush = () => line.length && lines.push(line) && (line = []);
  for (const [i, w] of words.entries()) {
    if (cuts.some((at) => at <= w.start && w.start - at < 0.1)) flush();
    line.push(w);
    const letters = line.map((x) => x.text).join(" ").length;
    const next = words[i + 1];
    if (/[.,:;?!]["”’)]*$/.test(w.text) || line.length >= 4 || (next && letters + next.text.length > (line.length >= 3 ? 12 : 16))) flush();
  }
  flush();
  return lines.map((l, i) => ({ start: l[0].start, end: Math.min(lines[i + 1]?.[0].start ?? Infinity, l.at(-1).end + 0.4), words: l }));
}

// The same words as a captions file for YouTube: up to about 40 letters at a time.
export function srtOf(words) {
  const rows = [];
  let row = [];
  for (const [i, w] of words.entries()) {
    row.push(w);
    const letters = row.map((x) => x.text).join(" ").length;
    if (/[.?!]["”’)]*$/.test(w.text) || letters + (words[i + 1]?.text.length ?? 99) > 40) rows.push(row) && (row = []);
  }
  if (row.length) rows.push(row);
  const stamp = (s) => `${new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace(".", ",")}`;
  return `${rows.map((r, i) => `${i + 1}\n${stamp(r[0].start)} --> ${stamp(Math.min(rows[i + 1]?.[0].start ?? Infinity, r.at(-1).end + 0.3))}\n${r.map((w) => w.text).join(" ")}`).join("\n\n")}\n`;
}

// ---- Pictures ----

// The letters of the display face run about 0.46 of its size wide, in capitals.
const LETTER = 0.46;
const widest = (text) => Math.max(...text.split("\n").map((l) => l.length));
const fit = (text, most, width = 940) => Math.min(most, Math.floor(width / (LETTER * widest(text))));

const within = (a, b) => {
  const over = Math.max(0, b - 1);
  return a < 0 ? [0, Math.min(1, b - a)] : [Math.max(0, a - over), b - over];
};

// The part of a picture round a box: square for a circle, with a little air.
export function cropRound([x0, y0, x1, y1], { w, h }, { square = false, air = 1.12 } = {}) {
  let cw = (x1 - x0) * w * air;
  let ch = (y1 - y0) * h * air;
  if (square) cw = ch = Math.max(cw, ch);
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const across = within(cx - cw / w / 2, cx + cw / w / 2);
  const down = within(cy - ch / h / 2, cy + ch / h / 2);
  // A square bigger than the picture runs past its edge, onto the card's white.
  if (square && cw > w) [across[0], across[1]] = [0.5 - cw / w / 2, 0.5 + cw / w / 2];
  if (square && ch > h) [down[0], down[1]] = [0.5 - ch / h / 2, 0.5 + ch / h / 2];
  return [across[0], down[0], across[1], down[1]].map((v) => Math.round(v * 10000) / 10000);
}

// Two views of a picture filling the frame, for a move that ends (in) or starts (out)
// with the box `fill` of the frame wide, its middle at `y`. Nothing outside `area` ever
// shows: the photo itself, when the picture is a web page with a photo on it.
export function viewsOf(box, { w, h }, { fill = 0.62, move = "in", y = PICTURE_Y, area = [0, 0, 1, 1] } = {}) {
  const [x0, y0, x1, y1] = box;
  const cover = Math.max(W / ((area[2] - area[0]) * w), H / ((area[3] - area[1]) * h));
  const wanted = Math.min((fill * W) / ((x1 - x0) * w), 820 / ((y1 - y0) * h));
  const close = Math.max(wanted, cover * 1.12);
  const wide = Math.max(close * 0.84, cover);
  const inside = (at, half, from, to) => Math.min(Math.max(at, from + half), to - half);
  const view = (scale) =>
    [
      inside((x0 + x1) / 2, W / 2 / (w * scale), area[0], area[2]),
      inside((y0 + y1) / 2 + (H / 2 - y) / (h * scale), H / 2 / (h * scale), area[1], area[3]),
      W / (scale * w),
    ].map((v) => Math.round(v * 10000) / 10000);
  if (move === "hold") return { from: view(close), to: view(close) };
  return move === "out" ? { from: view(close), to: view(wide) } : { from: view(wide), to: view(close) };
}

const boxed = (aspect, most, tall) => Math.round(Math.min(most, tall * aspect));
const boxedAspect = ({ file, crop }, sizeOf) => ((crop[2] - crop[0]) * sizeOf(file).w) / ((crop[3] - crop[1]) * sizeOf(file).h);

// ---- The ready-made shots ----

// What each takes, for shots.json and the new-short skill.
export const KINDS = {
  full: "One picture filling the frame, moving in on `of` (or `move`: out, hold). `fill`: how much of the width `of` takes (0.62).",
  card: "A picture, or the part of it `of` names, on a card over its own blur. A logo stands by itself with no card.",
  badge: "`of` in a big circle. `loses`: the cue it turns grey and tips on.",
  pair: "`left` and `right`, side by side, each a picture with its own `of` and `cue`; `between` (VS, ≈); `loser` (left or right) and `loses`, its cue. `shape`: circle or card.",
  board: "Up to six `places` in circles; null is an empty one with a question mark, the thing to find out.",
  steps: "`of` in a circle, and up to four `steps` listed under it as they're said, each with a `ring` round a part of the picture (or all of it). Captions stand aside.",
  quote: "`lines` lifted out of a document as they're said, over the page itself, and a `ring` round some of the words.",
  share: "`lit` of 100 coins, lighting up on the cue `counts`, over a blurred picture: a percentage to see, with a `title` and `label`.",
  number: "A figure counting up (`value`, `prefix`, `suffix`) over a dim picture, with a `label` under it.",
};

const CUTS = ["whoosh-1", "swish", "whoosh-2", "swish-2", "whoosh-3", "swish-3"];
const POPS = ["pop-1", "pop-2", "pop-3"];
export const levelOf = (sound) => VOLUME[sound] ?? VOLUME[sound.replace(/-\d$/, "")] ?? 0.16;
const sound = (name) => ({ sfx: name, sfxVolume: levelOf(name) });

// Places for one to six circles.
function placesFor(n) {
  if (n < 1 || n > 6) throw new Error(`shots.json: a board has one to six places, not ${n}.`);
  const rows = { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3] }[n];
  const size = n <= 2 ? 440 : n === 4 ? 380 : 280;
  const gap = n <= 2 ? 510 : n === 4 ? 440 : 340;
  const top = rows.length === 1 ? 640 : 520;
  return rows.flatMap((count, r) => Array.from({ length: count }, (_, i) => [Math.round(MIDDLE + (i - (count - 1) / 2) * gap), top + r * (n === 4 ? 400 : 310), size]));
}

// What to look for on a picture that's a piece of a web page.
export const PHOTO_ITSELF = "the photograph or artwork itself, without the web page, headline, caption or white margin around it";

/**
 * Every box the plan needs looked up: [{ file, what }] and [{ file, text }].
 * `isPage(file)` says which pictures are pieces of a web page.
 */
export function wantsOf(shots, isPage = () => false) {
  const wants = [];
  for (const file of new Set(shots.filter((s) => s.kind).flatMap(filesOf))) if (isPage(file)) wants.push({ file, what: PHOTO_ITSELF });
  const look = (o) => {
    if (o?.picture && o.of && !o.box) wants.push({ file: o.picture, what: o.of });
  };
  for (const s of shots) {
    for (const o of [s, s.left, s.right, ...(s.places ?? [])]) look(o);
    for (const step of s.steps ?? []) if (step.ring && step.ring !== "all") wants.push({ file: s.picture, what: step.ring });
    if (s.kind === "quote") {
      for (const l of s.lines) if (!asText(l).box) wants.push({ file: s.picture, text: asText(l).text });
      if (s.ring) wants.push({ file: s.picture, text: s.ring.text });
    }
  }
  return wants;
}

/** Every picture file a shot (ready-made or by hand) shows, in order. */
export function filesOf(shot) {
  const files = new Set();
  const walk = (o) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== "object") return;
    for (const [k, v] of Object.entries(o)) (k === "file" || k === "picture") && typeof v === "string" ? files.add(v) : walk(v);
  };
  walk(shot);
  return [...files];
}

/**
 * A ready-made shot written out as VerticalShort.jsx draws it. `find(file, {what|text})`
 * gives a box, `sizeOf(file)` its { w, h } in pixels, `isLogo(file)` whether it's a logo
 * that stands by itself, `isPage(file)` whether it's a piece of a web page with a photo
 * on it, and `creditOf(shot)` the line of credit under it.
 */
export function buildShot(shot, i, { find, sizeOf, isLogo = () => false, isPage = () => false, creditOf = () => undefined }) {
  if (!shot.kind) return shot; // written by hand
  if (!KINDS[shot.kind]) throw new Error(`shots.json: there's no "${shot.kind}" shot. There's ${Object.keys(KINDS).join(", ")}.`);
  const captions = shot.captions !== false;
  // A hair inside the box, so no line of the page's white is left at an edge.
  const areaOfPhoto = (file) => (isPage(file) ? find(file, { what: PHOTO_ITSELF }).map((v, n) => v + (n < 2 ? 0.006 : -0.006)) : [0, 0, 1, 1]);
  const boxOf = (o) => o.box ?? (o.of ? find(o.picture, { what: o.of }) : areaOfPhoto(o.picture));
  let pops = i;
  const pop = (o) => (o.cue && o.sfx === undefined ? sound(POPS[pops++ % POPS.length]) : {});
  const timing = (o) => ({ ...(o.cue && { cue: o.cue }), ...(o.until && { until: o.until }) });
  const words = (o, defaults) => {
    const t = { ...defaults, ...asText(o) };
    return { type: "text", text: t.text, accent: t.accent, y: t.y, size: t.size ?? fit(t.text, t.most ?? 150, t.style === "block" ? 880 : 940), style: t.style, rotate: t.rotate, ...timing(t), ...pop(t) };
  };
  // A picture in a circle or on a card, its middle at [x, y].
  const piece = (o, [x, y, width], { circle = true, tall = 760, ...more } = {}) => {
    const size = sizeOf(o.picture);
    const crop = o.of || o.box || isPage(o.picture) ? cropRound(boxOf(o), size, { square: circle, air: o.of || o.box ? (circle ? 1.12 : 1.06) : 1 }) : circle ? cropRound([0, 0, 1, 1], size, { square: true, air: isLogo(o.picture) ? 1.1 : 1 }) : [0, 0, 1, 1];
    const aspect = boxedAspect({ file: o.picture, crop }, sizeOf);
    return { type: "image", file: o.picture, crop, box: [x, y, circle ? width : boxed(aspect, width, tall)], ...(circle && { circle: true }), ...timing(o), ...pop(o), ...more };
  };
  const blurred = (file, box, dim = 0.4) => {
    const area = areaOfPhoto(file);
    const { from } = viewsOf(box ?? area, sizeOf(file), { move: "hold", fill: 0.9, area });
    return { file, from, blur: 40, dim: shot.dim ?? dim };
  };
  const stamps = (x, y, most = 200) => list(shot.stamp).map(asText).map((s) => ({ type: "stamp", text: s.text, box: s.at ?? [x, y], size: s.size ?? fit(s.text, most, 600), rotate: s.rotate, ...timing(s), ...sound("stamp") }));
  const title = () => list(shot.title).map((t) => words(t, { y: TITLE_Y, most: 150 }));
  const label = (y = captions ? LABEL_Y : 1230) => list(shot.label).map((t) => words(t, { y, style: "block" }));

  const make = {
    full() {
      const { from, to } = viewsOf(boxOf(shot), sizeOf(shot.picture), { fill: shot.fill ?? (shot.of || shot.box ? 0.62 : 1), move: shot.move, y: shot.y, area: areaOfPhoto(shot.picture) });
      return { file: shot.picture, from, to, dim: shot.dim ?? 0, parts: [...title(), ...label(), ...stamps(MIDDLE, 820)] };
    },
    card() {
      const logo = isLogo(shot.picture) && !shot.of;
      const part = logo ? piece(shot, [MIDDLE, PICTURE_Y, 760], { circle: false, tall: 800, card: false }) : piece(shot, [MIDDLE, PICTURE_Y + 10, 880], { circle: false, tall: 780, rotate: shot.rotate ?? (i % 2 ? 2 : -2) });
      delete part.cue; // the card comes with the cut
      return { ...blurred(shot.behind ?? shot.picture, shot.behind ? undefined : boxOf(shot), 0.25), parts: [{ ...part, sfx: undefined }, ...title(), ...label(), ...stamps(MIDDLE, 900)] };
    },
    badge() {
      const part = { ...piece({ ...shot, cue: undefined }, [MIDDLE, PICTURE_Y, 760]), ...(shot.loses && { out: shot.loses, fall: 16 }) };
      return { ...blurred(shot.behind ?? shot.picture, shot.behind ? undefined : boxOf(shot)), parts: [part, ...title(), ...label(), ...stamps(MIDDLE, 700, 210)] };
    },
    pair() {
      const circle = shot.shape !== "card";
      const y = shot.title ? 640 : PICTURE_Y;
      const sides = { left: [circle ? 285 : 278, y, circle ? 440 : 500], right: [circle ? 795 : 802, y, circle ? 440 : 500] };
      const made = ["left", "right"].map((side) => piece(shot[side], sides[side], { circle, tall: 660, enter: side }));
      // Two wide ones go one above the other, where they can be big.
      const wide = !circle && made.every((m) => boxedAspect(m, sizeOf) > 1.25);
      if (wide) for (const [n, m] of made.entries()) m.box = [MIDDLE, y - 195 + n * 400, boxed(boxedAspect(m, sizeOf), 940, 380)];
      const parts = ["left", "right"].map((side, n) => ({ ...made[n], ...(shot.loser === side && { out: shot.loses, fall: side === "left" ? -9 : 9 }) }));
      const winner = shot.loser === "left" ? "right" : "left";
      const between = list(shot.between).map((b) => words(b, { y, accent: asText(b).text, size: 220 }));
      return { ...blurred(shot.behind ?? shot.left.picture, shot.behind ? undefined : boxOf(shot.left)), parts: [...parts, ...between, ...title(), ...label(), ...(wide && !shot.loser ? stamps(MIDDLE, y, 170) : stamps(wide ? MIDDLE : sides[winner][0], wide ? made[winner === "left" ? 0 : 1].box[1] : y + 190, 170))] };
    },
    board() {
      const at = placesFor(shot.places.length);
      const filled = shot.places.find(Boolean);
      const behind = shot.behind ?? filled?.picture;
      const parts = shot.places.map((p, n) => (p ? piece(p, at[n]) : { type: "slot", box: at[n], pulse: true }));
      return { ...(behind && blurred(behind, undefined, 0.5)), parts: [...title(), ...parts, ...label()] };
    },
    steps() {
      const part = piece({ ...shot, cue: undefined }, [MIDDLE, PICTURE_Y, 760]);
      const { w, h } = sizeOf(shot.picture);
      const [x0, y0, x1] = part.crop;
      const scale = 760 / ((x1 - x0) * w);
      const inFrame = ([a, b, c, d]) => [MIDDLE - 380 + ((a + c) / 2 - x0) * w * scale, PICTURE_Y - 380 + ((b + d) / 2 - y0) * h * scale, Math.max(60, ((c - a) * w * scale) / 2 + 24), Math.max(50, ((d - b) * h * scale) / 2 + 24)].map(Math.round);
      const steps = shot.steps.flatMap((s, n) => [
        ...(s.ring ? [{ type: "ring", box: s.ring === "all" ? [MIDDLE, PICTURE_Y, 400, 400] : inFrame(find(shot.picture, { what: s.ring })), cue: s.cue, until: shot.steps[n + 1]?.cue, ...sound(n % 2 ? "pen-2" : "pen") }] : []),
        words({ text: `${n + 1}. ${s.text}`, accent: `${n + 1}.`, cue: s.cue, ...(s.ring && { sfx: null }) }, { y: CAPTION_Y + n * 120, most: 100 }),
      ]);
      return { ...blurred(shot.behind ?? shot.picture, shot.behind ? undefined : boxOf(shot)), captionsUntil: shot.captionsUntil ?? shot.steps[0].cue, parts: [part, ...title(), ...label(), ...steps] };
    },
    quote() {
      const { w, h } = sizeOf(shot.picture);
      const lines = shot.lines.map(asText).map((l) => ({ ...l, at: l.box ?? find(shot.picture, { text: l.text }) }));
      const tall = Math.max(...lines.map((l) => (l.at[3] - l.at[1]) * h));
      const [padX, padY] = [(tall * 0.06) / w, (tall * 0.03) / h];
      const crops = lines.map(({ at: [a, b, c, d] }) => [a - padX, b - padY, c + padX, d + padY]);
      // One size for every line, so they read as one quote; big enough to read.
      const pad = 24; // white round each line, so no letters of its neighbours show
      const scale = Math.min(...crops.map((c) => (980 - pad * 2) / ((c[2] - c[0]) * w)), 130 / tall);
      const height = tall * 1.06 * scale + pad;
      const gap = Math.max(34, height * 0.4);
      const top = (shot.title ? 680 : PICTURE_Y) - ((lines.length - 1) * (height + gap)) / 2;
      const strips = crops.map((crop, n) => ({ type: "image", file: shot.picture, crop, pad, box: [MIDDLE, Math.round(top + n * (height + gap)), Math.round((crop[2] - crop[0]) * w * scale) + pad * 2], ...timing(lines[n]), ...pop(lines[n]) }));
      const rings = list(shot.ring).map((r) => {
        const [a, b, c, d] = find(shot.picture, { text: r.text });
        const n = lines.findIndex((l) => b < l.at[3] && d > l.at[1] && a >= l.at[0] - padX && c <= l.at[2] + padX);
        if (n < 0) throw new Error(`shots.json: the ring's words "${r.text}" aren't in the quote's lines.`);
        const strip = strips[n];
        const left = strip.box[0] - strip.box[2] / 2 + pad;
        return { type: "ring", box: [left + ((a + c) / 2 - crops[n][0]) * w * scale, strip.box[1], ((c - a) * w * scale) / 2 + 26, height / 2 + 22].map(Math.round), ...timing(r), ...sound("pen-2") };
      });
      const page = [0, Math.max(0, lines[0].at[1] - 0.04), 1, Math.min(1, lines.at(-1).at[3] + 0.04)];
      const { from, to } = viewsOf(page, { w, h }, { fill: 1.3 });
      return { from, to, file: shot.picture, blur: 3, dim: shot.dim ?? 0.62, parts: [...title().map((t) => ({ ...t, style: "block", accent: undefined })), ...strips, ...rings, ...label()] };
    },
    share() {
      const grid = { type: "grid", lit: shot.lit, y: shot.title ? 690 : PICTURE_Y, size: shot.title ? 620 : 740, ...(shot.counts && { litCue: shot.counts }), ...sound("tick") };
      return { ...blurred(shot.behind ?? shot.picture, undefined, 0.6), parts: [...title(), grid, ...label(), ...stamps(MIDDLE, 690)] };
    },
    number() {
      const { from, to } = viewsOf(boxOf(shot), sizeOf(shot.picture), { fill: shot.fill ?? 1, move: shot.move, area: areaOfPhoto(shot.picture) });
      const text = `${shot.prefix ?? ""}${Number(shot.value).toLocaleString("en-US")}${shot.suffix ?? ""}`;
      return {
        file: shot.picture, from, to, dim: shot.dim ?? 0.45,
        parts: [{ type: "count", value: shot.value, prefix: shot.prefix ?? "", suffix: shot.suffix ?? "", y: 560, size: fit(text, 280, 960), cue: shot.counts, lead: 0.4, seconds: 0.6, ...sound("tick") }, ...title(), ...label(790).map((l) => ({ ...l, ...(l.cue && sound("stamp")) }))],
      };
    },
  }[shot.kind]();

  const cut = i === 0 ? {} : sound(CUTS[(i - 1) % CUTS.length]);
  const { cue, captionsUntil, sfx, sfxVolume } = shot;
  return {
    ...make,
    ...cut,
    ...(cue && { cue }),
    ...(i === 0 && { still: true }),
    ...(sfx !== undefined && { sfx, sfxVolume: sfxVolume ?? (sfx ? levelOf(sfx) : 0) }),
    ...(!captions && { captions: false }),
    ...(captionsUntil && { captionsUntil }),
    credit: shot.credit ?? creditOf(shot),
    parts: [...make.parts, ...(shot.parts ?? [])],
  };
}

/**
 * The written-out shots with every cue turned into a time, and what goes with them:
 * { duration, shots, captions, sfx }.
 */
export function timeShots(built, { words, duration }) {
  let after = 0;
  const shots = built.map((s, i) => {
    // A cut lands just ahead of its word.
    const at = i === 0 ? 0 : round(cueAt(words, s.cue, after) - 0.07);
    if (i && at < after + 0.05) throw new Error(`shots.json: shot ${i + 1} ("${s.cue}") starts before the one ahead of it.`);
    after = at;
    // `lead`: so much ahead of its word, for a figure to count up and land as it's said.
    const parts = (s.parts ?? []).map((p) => ({ ...p, at: p.cue ? Math.max(at, round(cueAt(words, p.cue, at) - (p.lead ?? 0))) : at, outAt: p.out ? cueAt(words, p.out, at) : null, untilAt: p.until ? cueAt(words, p.until, at) : null, ...(p.litCue && { litAt: cueAt(words, p.litCue, at) }) }));
    return { ...s, at, parts };
  });
  for (const [i, s] of shots.entries()) s.end = shots[i + 1]?.at ?? duration;
  for (const [i, s] of shots.entries())
    for (const p of s.parts) if (p.at >= s.end) throw new Error(`shots.json: in shot ${i + 1}, "${p.cue}" is said after the shot has ended (${s.end.toFixed(1)} s). Is the cue right?`);
  // Captions stand aside where the picture already spells out the words: a whole shot
  // (captions: false) or from a word on (captionsUntil: "smiling").
  const hidden = shots.filter((s) => s.captions === false || s.captionsUntil).map((s) => [s.captionsUntil ? cueAt(words, s.captionsUntil, s.at) - 0.001 : s.at, s.end]);
  const sfx = [];
  for (const s of shots) {
    if (s.sfx) sfx.push({ sound: s.sfx, at: Math.max(0, s.at - 0.05), volume: s.sfxVolume ?? levelOf(s.sfx) });
    for (const p of s.parts) if (p.sfx) sfx.push({ sound: p.sfx, at: Math.max(0, (p.litAt ?? p.at) - 0.03), volume: p.sfxVolume ?? levelOf(p.sfx) });
  }
  const captions = captionsOf(words.filter((w) => !hidden.some(([a, b]) => w.start >= a && w.start < b)), shots.map((s) => s.at));
  // One still up as captions stand aside goes with them.
  for (const c of captions) for (const [a] of hidden) if (c.start < a && c.end > a) c.end = round(a);
  return { duration, shots, captions, sfx };
}

// ---- Checks before rendering ----

const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

// Roughly where a part sits: { x0, y0, x1, y1 }, or null for what may lie over others.
function areaOf(p) {
  const round = (cx, cy, w, h) => ({ x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 });
  if (p.type === "text") return round(MIDDLE, p.y, widest(p.text) * LETTER * p.size + (p.style === "block" ? 68 : 0), p.text.split("\n").length * 0.96 * p.size + (p.style === "block" ? 28 : 0));
  if (p.type === "count") return round(MIDDLE, p.y, `${p.prefix ?? "$"}${Number(p.value).toLocaleString("en-US")}${p.suffix ?? ""}`.length * LETTER * (p.size ?? 270), (p.size ?? 270) * 0.96);
  if (p.type === "stamp") return round(p.box[0], p.box[1], p.text.length * LETTER * (p.size ?? 170) + 100, (p.size ?? 170) + 44);
  if (p.type === "grid") return round(MIDDLE, p.y, p.size, p.size);
  if (p.type === "slot" || p.circle) return round(p.box[0], p.box[1], p.box[2], p.box[2]);
  if (p.type === "image") return round(p.box[0], p.box[1], p.box[2], p.w ? (((p.crop?.[3] ?? 1) - (p.crop?.[1] ?? 0)) * p.h * p.box[2]) / (((p.crop?.[2] ?? 1) - (p.crop?.[0] ?? 0)) * p.w) : 0);
  return null;
}
const meet = (a, b, slack = 6) => a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.y0 < b.y1 - slack && b.y0 < a.y1 - slack;
const nameOf = (p) => (p.text ? `"${p.text.replace(/\n/g, " ")}"` : p.type === "count" ? `${p.prefix ?? "$"}${p.value}${p.suffix ?? ""}` : "a picture");
const LONG_STILL = 4; // seconds with nothing new
const SOFT = 3; // times a picture can be blown up before it shows

/** What looks wrong before a frame is drawn: ["0:21.5 …"]. Guidance, not a gate. */
export function problemsOf({ duration, shots, captions }) {
  const found = [];
  const say = (at, what) => found.push(`${clock(at)} ${what}`);
  const first = captions[0]?.start ?? 0;
  if (duration > 180) say(duration, "It's over three minutes, so YouTube won't treat it as a Short.");
  else if (duration > 60) say(duration, `It runs ${Math.round(duration)} s. Most that did well ran under 60.`);
  if (shots[0].captions !== false && first > 0.3) say(0, `Nobody speaks for the first ${first.toFixed(1)} s.`);
  for (const s of shots) {
    const here = s.parts.map((p) => ({ p, from: p.at, to: p.untilAt ?? s.end, area: areaOf(p) }));
    const texts = here.filter((x) => ["text", "count"].includes(x.p.type));
    for (const { p, from, to, area } of here) {
      if (!area) continue;
      if (p.type !== "image" && (area.x0 < 20 || area.x1 > W - 20)) say(from, `${nameOf(p)} is too wide for the frame. Fewer words, or a smaller size.`);
      if (area.y1 > LOWEST) say(from, `${nameOf(p)} reaches down into the credit and YouTube's own text.`);
      const caption = captions.find((c) => c.start < to && c.end > from && area.y1 > CAPTION_Y - CAPTION_HALF + 8 && area.y0 < CAPTION_Y + CAPTION_HALF - 8);
      if (caption) say(Math.max(from, caption.start), `${nameOf(p)} sits on the caption "${caption.words.map((w) => w.text).join(" ")}".`);
    }
    for (const [i, a] of texts.entries()) for (const b of texts.slice(i + 1)) if (a.from < b.to && b.from < a.to && meet(a.area, b.area)) say(Math.max(a.from, b.from), `${nameOf(a.p)} and ${nameOf(b.p)} overlap.`);
    // The same words twice at once, spoken word by word and written out.
    for (const { p, from } of texts.filter((x) => x.p.type === "text")) {
      const said = captions.find((c) => c.start <= from + 0.8 && c.end > from);
      const caption = said && said.words.map((w) => plain(w.text)).filter(Boolean).join(" ");
      if (caption?.includes(" ") && plain(p.text.replace(/\s+/g, "")).includes(caption.replace(/ /g, ""))) say(from, `${nameOf(p)} repeats the caption under it. Leave one out (captions: false, or captionsUntil).`);
    }
    for (const p of s.parts.filter((x) => x.type === "image" && x.w)) {
      const blown = p.box[2] / (((p.crop?.[2] ?? 1) - (p.crop?.[0] ?? 0)) * p.w);
      if (blown > SOFT) say(p.at, `A picture is blown up ${blown.toFixed(1)} times, so it'll look soft (${p.file}).`);
    }
    if (s.file && s.w && !s.blur) {
      const blown = Math.max(...[s.from, s.to].filter(Boolean).map((v) => W / (v[2] * s.w)), H / s.h);
      if (blown > SOFT) say(s.at, `The picture is blown up ${blown.toFixed(1)} times, so it'll look soft (${s.file}).`);
    }
    const events = [s.at, ...s.parts.flatMap((p) => [p.at, p.outAt, p.untilAt, p.litAt]).filter((t) => t != null && t > s.at && t < s.end), s.end].sort((a, b) => a - b);
    for (const [i, t] of events.entries()) if (i && t - events[i - 1] > LONG_STILL) say(events[i - 1], `Nothing new for ${(t - events[i - 1]).toFixed(1)} s.`);
  }
  return found;
}

/**
 * The plan to read before rendering: what's said, what's shown and every word written
 * on screen, shot by shot, as markdown. The truth check reads the on-screen words here.
 */
export function planSheet({ duration, shots }, words, problems) {
  const rows = shots.map((s, i) => {
    const said = words.filter((w) => w.start >= s.at - 0.02 && w.start < s.end - 0.02).map((w) => w.text).join(" ");
    const written = s.parts.filter((p) => ["text", "stamp", "count"].includes(p.type)).map((p) => `${nameOf(p).replace(/^"|"$/g, "")} (${clock(p.at)})`).join("; ");
    return `| ${i + 1} | ${clock(s.at)} | ${said} | ${[s.file, ...s.parts.map((p) => p.file)].filter(Boolean).filter((f, n, all) => all.indexOf(f) === n).join("<br>")} | ${written || "-"} | ${s.credit ?? "-"} |`;
  });
  return `# The plan, ${duration.toFixed(1)} s\n\n${shots.length} shots, a new one every ${(duration / shots.length).toFixed(1)} s.\n\n${problems.length ? `## To look at\n\n${problems.map((p) => `- ${p}`).join("\n")}\n\n` : ""}| Shot | At | Said | Shown | Written on screen | Credit |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n`;
}

// The description's hashtags, from upload.json. YouTube shows up to three by the title,
// allows no spaces, and ignores every one of them past 60.
export function hashtagLine(tags = []) {
  const words = tags.map((t) => t.replace(/^#/, ""));
  if (!words.length) throw new Error("upload.json has no hashtags: list three to five things the Short is about, the subject's name first.");
  const bad = words.filter((w) => !/^[\p{L}\p{N}_]+$/u.test(w));
  if (bad.length) throw new Error(`upload.json: a hashtag is letters and numbers only, with no spaces: ${bad.join(", ")}`);
  if (words.length > 60) throw new Error(`upload.json has ${words.length} hashtags, and YouTube ignores them all past 60.`);
  return words.map((w) => `#${w}`).join(" ");
}
