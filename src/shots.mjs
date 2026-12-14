// Wikimedia Commons and Internet Archive videos are often long and edited: a news
// piece cuts between the store, an interview and a reporter; an old industrial film
// runs a quarter of an hour. So the picker sees each candidate video as a sheet of
// numbered stills, one from each uninterrupted stretch long enough for the scene,
// and only the stretch it picks is downloaded, from the best encoding up to 1080p,
// with any black borders cropped off.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { agentFor } from "./commons.mjs";

const CACHE_DIR = fileURLToPath(new URL("../media/.cache/commons-video/", import.meta.url));
// Larger than this, a preview copy isn't worth downloading (20 minutes of the
// Internet Archive's smallest copy is about 90 MB).
const MAX_PREVIEW_BYTES = 100e6;
const SCENE_CHANGE = 0.3;
// Kept clear of each cut, so a stretch never starts or ends on a blend of two shots.
const EDGE = 0.3;
export const MAX_STILLS = 6;
const MAX_PER_SHOT = 4;
// A stretch can be slowed to fill a slightly longer scene (as in footage.mjs).
const MIN_LENGTH_SHARE = 0.75;

const ffmpeg = (args, options = {}) => execFileSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", ...args], { timeout: 180_000, ...options });

// The smallest encoding, downloaded once, and where its cuts are.
async function preview(video) {
  if (!video.pageid) throw new Error(`Video "${video.title}" has no page ID.`);
  mkdirSync(CACHE_DIR, { recursive: true });
  const small = video.encodings.find((e) => e.width >= 320) ?? video.encodings[0];
  const file = join(CACHE_DIR, `${video.pageid}-${small.width}.video`);
  const cutsFile = join(CACHE_DIR, `${video.pageid}-cuts.json`);
  if (!existsSync(file)) {
    const res = await fetch(small.url, { headers: { "User-Agent": agentFor(small.url) } }).catch(() => null);
    if (!res?.ok || Number(res.headers.get("content-length") ?? 0) > MAX_PREVIEW_BYTES) return null;
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  if (!existsSync(cutsFile)) {
    let out;
    try {
      out = ffmpeg(["-i", file, "-an", "-vf", `select='gt(scene,${SCENE_CHANGE})',metadata=print:file=-`, "-f", "null", "-"]).toString();
    } catch {
      return null;
    }
    const cuts = [...out.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1]));
    writeFileSync(cutsFile, JSON.stringify(cuts));
  }
  return { file, cuts: JSON.parse(readFileSync(cutsFile, "utf8")) };
}

// Stretches without a cut, at least long enough for the scene (or its share when
// slowed), each up to a second longer than the scene. A long single shot (a drive
// around a mall) gives several stretches. At most `most`, spread over the video.
function stretches(duration, cuts, seconds, most) {
  const want = seconds + 1;
  const bounds = [0, ...cuts, duration];
  const found = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const [a, b] = [bounds[i] + EDGE, bounds[i + 1] - EDGE];
    const length = b - a;
    if (length < seconds * MIN_LENGTH_SHARE) continue;
    const count = Math.min(MAX_PER_SHOT, Math.max(1, Math.floor(length / want)));
    const each = Math.min(length, want);
    const gap = count > 1 ? (length - each) / (count - 1) : 0;
    for (let k = 0; k < count; k++) found.push({ start: a + k * gap, end: a + k * gap + each });
  }
  if (found.length <= most) return found;
  return Array.from({ length: most }, (_, i) => found[Math.round((i * (found.length - 1)) / (most - 1))]);
}

// A still's number in its top-left corner, white on a dark box, drawn as
// seven-segment digits with drawbox: Homebrew's ffmpeg 9 is built without
// FreeType, so drawtext isn't there.
const SEGMENTS = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];
export function stillNumber(n, [x, y] = [12, 10], [w, h, t] = [15, 26, 4]) {
  const half = h / 2;
  const at = { a: [0, 0, w, t], b: [w - t, 0, t, half], c: [w - t, half, t, half], d: [0, h - t, w, t], e: [0, half, t, half], f: [0, 0, t, half], g: [0, half - t / 2, w, t] };
  const [pad, gap] = [6, 5];
  const digits = [...String(n)].map(Number);
  const width = digits.length * w + (digits.length - 1) * gap;
  const boxes = [`drawbox=x=${x - pad}:y=${y - pad}:w=${width + 2 * pad}:h=${h + 2 * pad}:color=black@0.65:t=fill`];
  for (const [i, digit] of digits.entries()) {
    for (const segment of SEGMENTS[digit]) {
      const [sx, sy, sw, sh] = at[segment];
      boxes.push(`drawbox=x=${x + i * (w + gap) + sx}:y=${y + sy}:w=${sw}:h=${sh}:color=white:t=fill`);
    }
  }
  return boxes.join(",");
}

let sheets = 0;
// { image: base64 JPEG, windows: [{ start, end }] } with still N from window N, or
// null if the video can't be read or has no stretch long enough. A long film gets
// more stills (`most`), so the sheet still samples all of it.
export async function shotSheet(video, seconds, most = MAX_STILLS) {
  const p = await preview(video);
  if (!p) return null;
  const windows = stretches(video.videoLength, p.cuts, seconds, most);
  if (!windows.length) return null;
  const dir = join(tmpdir(), `video-pipeline-sheet-${process.pid}-${sheets++}`);
  mkdirSync(dir, { recursive: true });
  try {
    for (const [i, w] of windows.entries()) {
      const label = stillNumber(i + 1);
      const fit = "scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2";
      ffmpeg(["-ss", ((w.start + w.end) / 2).toFixed(2), "-i", p.file, "-frames:v", "1", "-vf", `${fit},${label}`, "-q:v", "4", join(dir, `${String(i + 1).padStart(2, "0")}.jpg`)]);
    }
    const cols = Math.min(windows.length > 6 ? 4 : 3, windows.length);
    const rows = Math.ceil(windows.length / cols);
    const image = ffmpeg(
      ["-framerate", "1", "-i", join(dir, "%02d.jpg"), "-vf", `tile=${cols}x${rows}:padding=6:color=black`, "-frames:v", "1", "-f", "image2", "-c:v", "mjpeg", "-q:v", "4", "-"],
      { stdio: ["ignore", "pipe", "ignore"] },
    ).toString("base64");
    return { image, windows };
  } catch {
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const H264 = ["-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart"];

// The part of the frame inside any black border, as [width, height, x, y] shares
// of it, or null when there's no border. Measured over the whole preview copy: a
// real border is there in every frame, while a dark shot's edges only look like
// one for a while. A box under half the frame isn't a border.
function border(file) {
  const saved = `${file}.border.json`;
  if (!existsSync(saved)) {
    const [width, height] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" })
      .trim()
      .split(",")
      .map(Number);
    // cropdetect reports on stderr.
    const { stderr } = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-i", file, "-an", "-vf", "cropdetect=limit=24:round=2:reset=0", "-f", "null", "-"], { encoding: "utf8", timeout: 180_000 });
    const [w, h, x, y] = stderr?.match(/crop=\d+:\d+:\d+:\d+/g)?.at(-1)?.slice(5).split(":").map(Number) ?? [width, height, 0, 0];
    writeFileSync(saved, JSON.stringify([w / width, h / height, x / width, y / height]));
  }
  const box = JSON.parse(readFileSync(saved, "utf8"));
  return (box[0] < 1 || box[1] < 1) && box[0] * box[1] > 0.5 ? box : null;
}

// Downloads just the chosen stretch, without sound, as H.264 at up to 1080p. Black
// borders (an old film transfer's edges, a 4:3 news clip boxed into 16:9) are
// cropped off, since the render fills the frame and would show them as bars, and
// stretched pixels (DVD-style 720×480) are made square.
export async function downloadStretch(pick, outPath) {
  const best = [...pick.encodings].reverse().find((e) => e.width <= 1920) ?? pick.encodings[0];
  const p = await preview(pick).catch(() => null);
  const box = p && border(p.file);
  const crop = box ? `crop=${box.map((share, i) => `${i % 2 ? "ih" : "iw"}*${share.toFixed(4)}`).join(":")},` : "";
  const cut = (input, agent) => ffmpeg([
    ...(agent ? ["-user_agent", agent] : []),
    "-ss", pick.start.toFixed(2),
    "-i", input,
    "-t", pick.duration.toFixed(2),
    "-vf", `${crop}scale='trunc(iw*sar/2)*2':'trunc(ih/2)*2',setsar=1`,
    ...H264,
    "-y", outPath,
  ]);
  cut(best.url, agentFor(best.url));
  if (hasFrames(outPath)) return;
  // Seeking into a WebM over the network can end early ("File ended prematurely")
  // and leave an MP4 with no frames, though ffmpeg exits fine (2026-12-14, a
  // Commons 1080p VP9). The whole encoding, fetched once, cuts cleanly.
  const res = await fetch(best.url, { headers: { "User-Agent": agentFor(best.url) } }).catch(() => null);
  if (!res?.ok) throw new Error(`Couldn't download "${pick.title}": the stretch came out empty and the whole file answered ${res?.status ?? "nothing"}`);
  const whole = join(tmpdir(), `stretch-${pick.pageid ?? Date.now()}-${best.width}.video`);
  writeFileSync(whole, Buffer.from(await res.arrayBuffer()));
  try {
    cut(whole);
  } finally {
    rmSync(whole, { force: true });
  }
  if (!hasFrames(outPath)) {
    rmSync(outPath, { force: true });
    throw new Error(`Couldn't cut "${pick.title}" from ${pick.start.toFixed(1)} s: no frames came out`);
  }
}

// Whether a cut file has any video in it (a failed cut leaves a few hundred bytes of header).
function hasFrames(file) {
  if (!existsSync(file)) return false;
  const out = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number(out.stdout.trim()) > 0;
}
