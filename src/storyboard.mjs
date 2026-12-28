// The storyboard: the video's key frames on one page, before the full render.
// Each is rendered as a still exactly as the video will draw it (the same plan,
// shots, tags, labels and maps, through remotion/LongForm.jsx), with its time,
// why it was picked and the words said over it. It takes a minute or two instead
// of the render's 20 to 30, so the owner can see the plan and change it first.
//
//   npm run storyboard -- "<title words>"     (src/render.mjs --storyboard)
//   npm run storyboard -- "<title words>" --scenes=15,42
//                                           those scenes instead, early and late in each,
//                                           to check a fix without a render (storyboard/check/)
//
// Picked: the first frame, the hook's shots, the first shot of each part, each
// meeting clip, each kind of graphic the first time it appears, the tags with a
// number, and the ending; at most MOST, none closer than GAP seconds. Writes
// media/<slug>/render/storyboard/ (index.html and the frames); the one before
// moves to storyboard/earlier/. No API calls of its own; the render's beat plan
// may ask Claude, as a render would, when the shots or narration changed.
import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderStill, selectComposition } from "@remotion/renderer";
import { drawnLines, drawnReport } from "./drawn.mjs";

const MOST = 24;
const GAP = 3;
// What most of a video is: a graphic of any other kind is shown the first time it comes.
const ORDINARY = new Set(["photos", "footage", "end", "title"]);
const HOOK_SECONDS = 30;

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/**
 * The key frames: [{ n, frame, seconds, why, scene, kind }], in time order.
 * `scenes` are the render's (frames from the start, `kind`, `beats` in frames from
 * the scene's start), `plan` the scene plan (each scene's `part`), `clips` the
 * meeting clips ({ from, frames, speaker }).
 */
export function keyFrames({ scenes, plan, clips = [], fps = 30, most = MOST, gap = GAP }) {
  const shown = scenes.filter((s) => s.kind !== "end" && s.frames > 0);
  const partOf = new Map(plan.scenes.map((s) => [s.id, s.part]));
  const inside = (s, share) => s.from + Math.round(s.frames * share);
  const wanted = [];
  const want = (frame, why, rank, s) => wanted.push({ frame, why, rank, scene: s?.id ?? null, kind: s?.kind ?? "clip" });
  if (shown[0]) want(Math.min(15, shown[0].frames - 1), "The first frame", 10, shown[0]);
  for (const s of shown.filter((x) => x.from < HOOK_SECONDS * fps).slice(1)) want(inside(s, 0.45), "The hook", 7, s);
  let part = null;
  for (const s of shown) {
    const name = partOf.get(s.id);
    if (name && name !== part) want(inside(s, 0.45), `New part: ${name}`, 9, s);
    if (name) part = name;
  }
  for (const c of clips) want(c.from + Math.min(Math.round(fps * 1.5), Math.floor(c.frames / 2)), `Meeting clip${c.speaker ? `: ${c.speaker}` : ""}`, 9, null);
  const seenKinds = new Set();
  for (const s of shown) {
    if (ORDINARY.has(s.kind) || seenKinds.has(s.kind)) continue;
    seenKinds.add(s.kind);
    want(inside(s, 0.6), `First ${s.kind} graphic`, 7, s);
  }
  for (const s of shown) {
    for (const b of s.beats ?? []) {
      // A graphic once its move has played.
      if (b.kind === "graphic") {
        want(Math.min(s.from + b.until - 1, s.from + b.at + Math.round(fps * 2.4)), `Graphic: ${b.graphic}${b.g?.value ? ` ${b.g.value}` : ""}`, 8, s);
        continue;
      }
      if (!/\d/.test(b.text ?? "")) continue;
      // Once it's on screen and settled.
      want(Math.min(s.from + s.frames - 1, s.from + b.at + Math.round(fps * 0.7)), `Tag: ${[b.text, b.note].filter(Boolean).join(" ")}`, 6, s);
    }
  }
  const last = shown.at(-1);
  if (last) want(inside(last, 0.5), "The ending", 9, last);

  const kept = [];
  for (const w of wanted.sort((a, b) => b.rank - a.rank || a.frame - b.frame)) {
    if (kept.length >= most) break;
    if (kept.some((k) => Math.abs(k.frame - w.frame) < gap * fps)) continue;
    kept.push(w);
  }
  return kept.sort((a, b) => a.frame - b.frame).map(({ rank, ...k }, i) => ({ n: i + 1, ...k, seconds: k.frame / fps }));
}

// Two moments of each scene in `only` (ids): a third of the way in, and just before
// it ends, when its graphic, tag or mark is up.
export const sceneFrames = (scenes, only, fps = 30) =>
  scenes
    .filter((s) => only.includes(s.id) && s.frames > 0)
    .flatMap((s) => [0.35, 0.88].map((share) => ({ frame: s.from + Math.round(s.frames * share), why: `Scene ${s.id}`, scene: s.id, kind: s.kind })))
    .map((f, i) => ({ n: i + 1, ...f, seconds: f.frame / fps }));

// The sentence being said at `seconds` (or the last one before it), from the
// plan's sentences and their voiced times.
export function saidAt(plan, timing, seconds) {
  const times = new Map((timing.sentences ?? []).map((s) => [s.id, s]));
  let said = null;
  for (const s of plan.sentences ?? []) {
    const t = times.get(s.id);
    if (!t || t.start > seconds + 0.25) continue;
    said = s.text;
    if (t.end >= seconds) break;
  }
  return said;
}

const page = (title, frames) => `<!doctype html><html><head><meta charset="utf-8"><title>Storyboard: ${esc(title)}</title><style>
  body { margin: 0; background: #0e1420; color: #f3efe6; font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; }
  header { padding: 22px 28px 6px; }
  h1 { margin: 0 0 6px; font-size: 22px; }
  header p { margin: 0; color: #97a3b6; font-size: 14px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 22px; padding: 22px 28px 40px; }
  .frame { background: #18223a; border-radius: 10px; overflow: hidden; }
  .frame img { width: 100%; display: block; aspect-ratio: 16 / 9; object-fit: cover; }
  .meta { display: flex; gap: 10px; align-items: baseline; padding: 10px 12px 2px; }
  .n { background: #ffb547; color: #1b2233; font-weight: 700; border-radius: 4px; padding: 1px 7px; font-size: 14px; }
  .time { font-variant-numeric: tabular-nums; font-weight: 600; }
  .why { color: #97a3b6; font-size: 13px; }
  .said { padding: 4px 12px 12px; font-size: 14px; line-height: 1.4; color: #dfe3ea; }
</style></head><body>
<header><h1>Storyboard: ${esc(title)}</h1><p>${frames.length} key frames, rendered as the video will show them. Say which to change by number ("frame 7: a closer photo").</p></header>
<div class="grid">${frames
  .map(
    (f) => `
  <div class="frame"><img src="${String(f.n).padStart(2, "0")}.jpg" alt="">
    <div class="meta"><span class="n">${f.n}</span><span class="time">${clock(f.seconds)}</span><span class="why">${esc(f.why)}</span></div>
    <div class="said">${f.said ? `“${esc(f.said)}”` : ""}</div></div>`,
  )
  .join("")}
</div></body></html>
`;

/**
 * Renders the key frames of `props` (the LongForm composition's, as src/render.mjs
 * builds them) from a bundle at `serveUrl`, and writes the page. Returns its path.
 */
export async function makeStoryboard({ title, dir, plan, timing, props, serveUrl, fps, only = null }) {
  const out = only ? join(dir, "render", "storyboard", "check") : join(dir, "render", "storyboard");
  // The storyboard before moves to earlier/, whole.
  if (existsSync(join(out, "index.html"))) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const earlier = join(out, "earlier", stamp);
    mkdirSync(earlier, { recursive: true });
    for (const f of readdirSync(out)) if (["index.html", "frames.json"].includes(f) || /^\d+\.jpg$/.test(f)) renameSync(join(out, f), join(earlier, f));
  }
  mkdirSync(out, { recursive: true });
  const frames = only ? sceneFrames(props.scenes, only, fps) : keyFrames({ scenes: props.scenes, plan, clips: props.clips, fps });
  const composition = await selectComposition({ serveUrl, id: "LongForm", inputProps: props });
  for (const f of frames) {
    await renderStill({ serveUrl, composition, inputProps: props, frame: f.frame, output: join(out, `${String(f.n).padStart(2, "0")}.jpg`), imageFormat: "jpeg", jpegQuality: 82, scale: 0.5, timeoutInMilliseconds: 180000 });
    f.said = props.clips.find((c) => f.frame >= c.from && f.frame < c.from + c.frames)?.words.map((w) => w.text).join(" ") ?? saidAt(plan, timing, f.seconds);
    console.log(`  ${f.n}. ${clock(f.seconds)} ${f.why}`);
  }
  if (!only) for (const line of drawnLines(drawnReport(props.scenes, { fps }))) console.log(`  ${line}`);
  writeFileSync(join(out, "index.html"), page(title, frames));
  writeFileSync(join(out, "frames.json"), `${JSON.stringify(frames, null, 2)}\n`);
  return join(out, "index.html");
}
