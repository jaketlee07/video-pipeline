// The reference render: 20 seconds of a finished video rendered from its saved
// props (render/props.json), compared frame by frame with the same 20 seconds
// rendered before, to catch a change to remotion/ that quietly alters what's
// drawn. No Claude, nothing re-planned, and the video's own files untouched: the
// inputs are linked from what the last full render used.
//
//   npm run test:render                         compare with the saved reference
//   npm run test:render -- --update             save this render as the new reference
//                                               (after a change you meant to make)
//   npm run test:render -- "<title words>" --at=72
//                                               pick the video and the second it starts at
//                                               (the default: 3 s before its first clip)
//
// Then a Short that uses every ready-made shot (media/channel/reference/short/): the
// last moment of each, as a still. --only=video or --only=short does just the one.
//
// The reference lives in media/channel/reference/ (out of git). A frame whose
// similarity to the reference falls below 0.98 (SSIM) is a difference, listed
// by time; the command fails if there's any.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { publicFor } from "./public-dir.mjs";
import { planOf, stage } from "./short-build.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const ENTRY = fileURLToPath(new URL("../remotion/index.jsx", import.meta.url));
const OUT = join(MEDIA, "channel", "reference");
const SECONDS = 20;
const LEAD = 3; // seconds before the first clip
const SIMILAR = 0.98;

const args = process.argv.slice(2);
const update = args.includes("--update");
const atArg = args.find((a) => a.startsWith("--at="))?.slice(5);
const words = args.filter((a) => !a.startsWith("--")).join(" ").toLowerCase();

function pickVideo() {
  const meta = join(OUT, "reference.json");
  const saved = existsSync(meta) ? JSON.parse(readFileSync(meta, "utf8")) : null;
  const slugs = readdirSync(MEDIA).filter((d) => existsSync(join(MEDIA, d, "render", "props.json")));
  if (words) {
    const match = slugs.filter((s) => words.split(/\s+/).every((w) => s.includes(w)));
    if (match.length !== 1) throw new Error(match.length ? `${match.length} videos match "${words}".` : `No rendered video matches "${words}".`);
    return { slug: match[0], at: atArg ? Number(atArg) : null };
  }
  if (saved && !update) return { slug: saved.slug, at: saved.at };
  // The newest render with a meeting clip, else the newest render.
  const props = (s) => JSON.parse(readFileSync(join(MEDIA, s, "render", "props.json"), "utf8"));
  const withClip = slugs.filter((s) => props(s).clips?.length);
  const slug = (withClip.length ? withClip : slugs).sort((a, b) => mtime(b) - mtime(a))[0];
  if (!slug) throw new Error("No rendered video yet.");
  return { slug, at: atArg ? Number(atArg) : saved?.slug === slug ? saved.at : null };
}
const mtime = (slug) => Number(execFileSync("stat", ["-f", "%m", join(MEDIA, slug, "render", "props.json")]).toString());

// Per-frame similarity of two videos: [{ frame, ssim }].
function compare(a, b) {
  const out = execFileSync("ffmpeg", ["-hide_banner", "-nostdin", "-i", a, "-i", b, "-lavfi", "ssim=stats_file=-", "-f", "null", "-"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64e6 });
  return out
    .split("\n")
    .map((line) => line.match(/^n:(\d+).*All:([\d.]+)/))
    .filter(Boolean)
    .map((m) => ({ frame: Number(m[1]), ssim: Number(m[2]) }));
}

async function shortReference() {
  const dir = join(OUT, "short");
  const from = join(dir, "from.json");
  if (!existsSync(from)) return console.log("No reference Short (media/channel/reference/short/), so the vertical layout wasn't checked.");
  const { pub, props } = stage(dir, join(MEDIA, JSON.parse(readFileSync(from, "utf8")).video), await planOf(dir, join(MEDIA, JSON.parse(readFileSync(from, "utf8")).video)));
  const frames = { current: join(dir, "current"), reference: join(dir, "frames") };
  rmSync(frames.current, { recursive: true, force: true });
  mkdirSync(frames.current, { recursive: true });
  console.log(`Rendering the reference Short: ${props.shots.length} shots, a still of each...`);
  try {
    const serveUrl = await bundle({ entryPoint: ENTRY, publicDir: pub });
    const composition = await selectComposition({ serveUrl, id: "VerticalShort", inputProps: props });
    for (const [i, s] of props.shots.entries()) {
      await renderStill({ composition, serveUrl, frame: Math.round((s.end - 0.1) * composition.fps), output: join(frames.current, `${String(i + 1).padStart(2, "0")}.png`), inputProps: props, scale: 0.5 });
    }
  } finally {
    rmSync(pub, { recursive: true, force: true });
  }
  const names = readdirSync(frames.current);
  if (update || !existsSync(frames.reference)) {
    rmSync(frames.reference, { recursive: true, force: true });
    mkdirSync(frames.reference, { recursive: true });
    for (const f of names) copyFileSync(join(frames.current, f), join(frames.reference, f));
    return console.log("Saved as the Short's reference.");
  }
  const off = names.map((f) => ({ f, ssim: existsSync(join(frames.reference, f)) ? compare(join(frames.current, f), join(frames.reference, f))[0].ssim : 0 })).filter((x) => x.ssim < SIMILAR);
  if (!off.length) return console.log(`Same as the Short's reference: all ${names.length} shots.`);
  for (const { f, ssim } of off) console.log(`  Shot ${Number.parseInt(f, 10)} (${props.shots[Number.parseInt(f, 10) - 1].at.toFixed(1)} s) differs (similarity ${ssim.toFixed(3)})`);
  console.log("Compare: media/channel/reference/short/current/ against frames/. If the change was meant, run npm run test:render -- --update.");
  process.exitCode = 1;
}

async function videoReference() {
  const { slug, at: chosen } = pickVideo();
  const dir = join(MEDIA, slug);
  const props = JSON.parse(readFileSync(join(dir, "render", "props.json"), "utf8"));
  const fps = props.fps;
  const at = chosen ?? Math.max(0, (props.clips?.[0]?.from ?? 0) / fps - LEAD);
  const first = Math.round(at * fps);
  const range = [first, Math.min(Math.floor(props.duration * fps), first + SECONDS * fps) - 1];
  mkdirSync(OUT, { recursive: true });
  const current = join(OUT, "current.mp4");
  const reference = join(OUT, "reference.mp4");

  console.log(`Rendering ${SECONDS} s of ${slug} from ${at.toFixed(1)} s (frames ${range[0]}–${range[1]}), at half size...`);
  const publicDir = publicFor(dir, props, "reference-public");
  try {
    const serveUrl = await bundle({ entryPoint: ENTRY, publicDir });
    const composition = await selectComposition({ serveUrl, id: "LongForm", inputProps: props });
    await renderMedia({ composition, serveUrl, codec: "h264", crf: 16, scale: 0.5, muted: true, frameRange: range, outputLocation: current, inputProps: props });
  } finally {
    rmSync(publicDir, { recursive: true, force: true });
  }

  const meta = { slug, at, frames: range, savedAt: null };
  const saved = existsSync(join(OUT, "reference.json")) ? JSON.parse(readFileSync(join(OUT, "reference.json"), "utf8")) : null;
  if (update || !existsSync(reference) || saved?.slug !== slug || saved?.at !== at) {
    copyFileSync(current, reference);
    writeFileSync(join(OUT, "reference.json"), `${JSON.stringify({ ...meta, savedAt: new Date().toISOString() }, null, 2)}\n`);
    console.log(`Saved as the reference (media/channel/reference/). Run npm run test:render after the next change to remotion/ to compare.`);
    return;
  }

  const frames = compare(current, reference);
  const off = frames.filter((f) => f.ssim < SIMILAR);
  const clock = (frame) => {
    const s = (first + frame - 1) / fps;
    return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;
  };
  if (!off.length) {
    console.log(`Same as the reference: all ${frames.length} frames at ${SIMILAR}+ similarity (lowest ${Math.min(...frames.map((f) => f.ssim)).toFixed(4)}).`);
    return;
  }
  // Runs of differing frames, as times in the video.
  const runs = [];
  for (const f of off) {
    const last = runs.at(-1);
    if (last && f.frame === last.to + 1) Object.assign(last, { to: f.frame, low: Math.min(last.low, f.ssim) });
    else runs.push({ from: f.frame, to: f.frame, low: f.ssim });
  }
  console.log(`${off.length} of ${frames.length} frames differ from the reference:`);
  for (const r of runs) console.log(`  ${clock(r.from)}–${clock(r.to)} (lowest similarity ${r.low.toFixed(3)})`);
  console.log(`Compare: media/channel/reference/current.mp4 against reference.mp4. If the change was meant, run npm run test:render -- --update.`);
  process.exitCode = 1;
}

async function main() {
  const only = args.find((a) => a.startsWith("--only="))?.slice(7);
  if (only !== "short") await videoReference();
  if (only !== "video") await shortReference();
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
