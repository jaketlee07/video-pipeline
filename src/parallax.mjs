// 3D photos: a still photo becomes a short clip in which the camera pushes in (or
// pulls back) and drifts a little, and near things slide and grow more than far
// ones, so the photo reads as a place rather than a flat print. A small depth
// model (Depth Anything V2, run on this machine through transformers.js) guesses
// how far away each part of the photo is. It downloads about 100 MB into
// media/.cache/models the first time.
//
// Each pixel of the clip looks along its line of sight from near to far and takes
// the first surface it meets, so near things cover what's behind them. Where the
// move uncovers something the photo never showed, the background beside the near
// thing stretches to fill the gap. To keep that stretch gentle, the depth is first
// widened a few pixels past near things (the model's edges are soft and slightly
// off), then given a slope running outward from them, longest in the direction
// the camera drifts. A near thing's edge stays sharp, and the stretch is spread
// thin instead of showing as a tear or a streak.
//
// The move stays subtle, near and far drifting apart by about 2.5% of the frame's
// width over the clip, because the stretch grows with it. The scene id picks push
// in or pull back, and the drift direction, the way the flat photo move in
// remotion/scenes/Footage.jsx does, so neighbouring photos move differently.
//
// Frames are drawn on the CPU across worker threads (src/parallax-worker.mjs) and
// piped to ffmpeg. Clips and depth maps are kept in footage/parallax, so re-runs
// are free.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { availableParallelism } from "node:os";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

// Bump when the look changes, so cached clips are made again.
const VERSION = 1;
const MODEL = "onnx-community/depth-anything-v2-small";
const MODELS = fileURLToPath(new URL("../media/.cache/models/", import.meta.url));
const FRAME = { width: 1920, height: 1080 };
const FPS = 30;
// The photo is prepared at 1.2 times the frame, so the push-in never enlarges it.
const OVERSIZE = 1.2;
const W = Math.round(FRAME.width * OVERSIZE);
const H = Math.round(FRAME.height * OVERSIZE);

// The flat photo move's drift directions, picked by scene id.
const DRIFTS = [
  [1, 0],
  [-1, 0.4],
  [0, 1],
  [-0.6, -1],
];
// Zoom at the wide end and the close end.
const ZOOM = [1.06, 1.14];
// Over the clip, in frame pixels: the farthest things drift 2 * FAR_DRIFT, and the
// nearest drift PARALLAX more than that.
const FAR_DRIFT = 10;
const PARALLAX = 50;
// How much more the nearest things grow than the farthest over the clip.
const NEAR_GROWTH = 0.025;
// Depth is widened this far past near things, in pixels of the prepared photo.
const WIDEN = 5;
// The outward slope runs this many pixels per unit of depth, plus more in the
// direction of the drift, where things uncover the most.
const SLOPE = 16;
const SLOPE_PER_DRIFT = 1.6 * OVERSIZE;
const SMOOTH = 3;
const STEP = 0.75;

// Returns the clip's path relative to dir, or null if it couldn't be made.
export async function parallaxClip(dir, photoFile, frames, seed) {
  const file = clipName(photoFile, frames, seed);
  if (current(join(dir, file), join(dir, photoFile))) return file;
  try {
    await makeClip(dir, photoFile, frames, seed, file);
    return file;
  } catch (err) {
    console.log(`  Scene ${seed}: no 3D photo: ${err.message}`);
    return null;
  }
}

// Makes clips one after another (each already uses every core). Returns a Map
// from `${photoFile}|${frames}|${seed}` to the clip's path, or null.
export async function parallaxClips(dir, jobs) {
  const clips = new Map();
  for (const { photoFile, frames, seed } of jobs) {
    const key = `${photoFile}|${frames}|${seed}`;
    if (clips.has(key)) continue;
    const fresh = !current(join(dir, clipName(photoFile, frames, seed)), join(dir, photoFile));
    const file = await parallaxClip(dir, photoFile, frames, seed);
    if (file && fresh) console.log(`  Scene ${seed}: 3D photo (${Math.round(frames / FPS)} s)`);
    clips.set(key, file);
  }
  return clips;
}

// A file made from a photo is kept while it's newer than the photo. Cached files are
// named after the photo's file, so a photo cropped in place keeps its name: without
// this its old clip and depth map came back (Six Flags opening, 2026-12-14).
const current = (made, photo) => existsSync(made) && statSync(made).mtimeMs >= statSync(photo).mtimeMs;

function clipName(photoFile, frames, seed) {
  const hash = createHash("sha256").update(JSON.stringify({ photoFile, frames, seed, version: VERSION })).digest("hex").slice(0, 8);
  return `footage/parallax/${seed}-${hash}.mp4`;
}

async function makeClip(dir, photoFile, frames, seed, file) {
  if (!(frames >= 1)) throw new Error(`a clip needs at least one frame, not ${frames}`);
  mkdirSync(join(dir, "footage/parallax"), { recursive: true });
  const move = camera(seed);
  const source = opaque(dir, photoFile);
  const color = loadColor(join(dir, source));
  const depth = prepareDepth(await loadDepth(dir, photoFile, source), move);
  const part = join(dir, file.replace(/\.mp4$/, ".part.mp4"));
  try {
    await encode(part, frames, color, depth, (f) => frameMove(move, f / frames));
    renameSync(part, join(dir, file));
  } finally {
    rmSync(part, { force: true });
  }
}

// ---------- the camera ----------

function camera(seed) {
  const id = Math.abs(seed);
  const [dx, dy] = DRIFTS[id % DRIFTS.length];
  const len = Math.hypot(dx, dy);
  // The frame has less room up and down than across, so vertical drift is scaled by its shape.
  let vx = dx / len;
  let vy = (dy / len) * (FRAME.height / FRAME.width);
  // The drift can never uncover the photo's edge: at the wide end, the nearest
  // things (shrunk slightly) must still overfill the frame.
  const tightest = ZOOM[0] * (1 - NEAR_GROWTH / 2);
  const reach = FAR_DRIFT + PARALLAX / 2;
  const room = (half, v) => (0.97 * half * (tightest - 1)) / (reach * Math.abs(v) || 1);
  const fit = Math.min(1, room(FRAME.width / 2, vx), room(FRAME.height / 2, vy));
  vx *= fit;
  vy *= fit;
  return {
    pushIn: id % 2 === 0,
    vx,
    vy,
    // Depth units per photo pixel for the outward slope, across and down.
    slopeX: 1 / (SLOPE + SLOPE_PER_DRIFT * Math.abs(vx) * (PARALLAX / 2)),
    slopeY: 1 / (SLOPE + SLOPE_PER_DRIFT * Math.abs(vy) * (PARALLAX / 2)),
  };
}

// t runs 0 to 1 over the clip.
function frameMove({ pushIn, vx, vy }, t) {
  const u = t - 0.5;
  const scale = pushIn ? ZOOM[0] + (ZOOM[1] - ZOOM[0]) * t : ZOOM[1] - (ZOOM[1] - ZOOM[0]) * t;
  // Pushing in, near things grow faster than far ones; pulling back, they shrink faster.
  const grow = pushIn ? u : -u;
  return {
    sA: scale,
    sB: scale * NEAR_GROWTH * grow,
    hAx: vx * 2 * u * FAR_DRIFT,
    hBx: vx * u * PARALLAX,
    hAy: vy * 2 * u * FAR_DRIFT,
    hBy: vy * u * PARALLAX,
    step: STEP,
  };
}

// ---------- the photo and its depth ----------

// A photo with transparency (a PNG cut-out) is flattened onto black first: read
// as plain RGB, its transparent pixels show whatever colours they still hold, as
// streaks across the frame. Returns the file to read, relative to `dir`.
const ALPHA = /^(rgba|bgra|argb|abgr|ya|yuva|gbrap|pal8)/;
function opaque(dir, photoFile) {
  const format = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=pix_fmt", "-of", "csv=p=0", join(dir, photoFile)], { encoding: "utf8" }).trim();
  if (!ALPHA.test(format)) return photoFile;
  const flat = `footage/parallax/${basename(photoFile, extname(photoFile))}.flat.png`;
  if (!current(join(dir, flat), join(dir, photoFile))) {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(dir, photoFile), "-vf", "format=rgba,premultiply=inplace=1,format=rgb24", "-frames:v", "1", join(dir, flat)]);
  }
  return flat;
}

function loadColor(path) {
  const filter = `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}`;
  let raw;
  try {
    raw = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-vf", filter, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  } catch {}
  if (raw?.length !== W * H * 3) throw new Error(`couldn't read ${basename(path)}`);
  const shared = new Uint8Array(new SharedArrayBuffer(raw.length));
  shared.set(raw);
  return shared;
}

let estimator;

// The model's depth for the whole photo, 0 to 1 with 1 nearest, kept as a 16-bit PNG.
async function loadDepth(dir, photoFile, source = photoFile) {
  const cached = join(dir, "footage/parallax", `${basename(photoFile, extname(photoFile))}.depth.png`);
  if (!current(cached, join(dir, photoFile))) {
    estimator ??= (async () => {
      const { env, pipeline } = await import("@huggingface/transformers");
      env.cacheDir = MODELS;
      return pipeline("depth-estimation", MODEL, { dtype: "fp32", session_options: { logSeverityLevel: 3 } });
    })().catch((err) => {
      estimator = undefined;
      throw err;
    });
    const result = await (await estimator)(join(dir, source));
    const { dims, data } = (Array.isArray(result) ? result[0] : result).predicted_depth;
    const [height, width] = dims.slice(-2);
    let lo = Infinity, hi = -Infinity;
    for (const v of data) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const pixels = new Uint16Array(width * height);
    for (let i = 0; i < pixels.length; i++) pixels[i] = Math.round(((data[i] - lo) / (hi - lo || 1)) * 65535);
    const part = cached.replace(/\.png$/, ".part.png");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray16le", "-s", `${width}x${height}`, "-i", "-", "-frames:v", "1", "-f", "image2", "-c:v", "png", part], { input: Buffer.from(pixels.buffer), stdio: ["pipe", "ignore", "pipe"] });
    renameSync(part, cached);
  }
  const [width, height] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", cached], { encoding: "utf8" }).trim().split(",").map(Number);
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", cached, "-f", "rawvideo", "-pix_fmt", "gray16le", "-"], { maxBuffer: 1 << 28 });
  const pixels = new Uint16Array(raw.length / 2);
  Buffer.from(pixels.buffer).set(raw);
  return { width, height, pixels };
}

// Crops the depth the way the photo is cropped to fill the frame, spreads it from
// 0 to 1 over what's in view, then widens and slopes it outward from near things.
function prepareDepth({ width: iw, height: ih, pixels }, { slopeX, slopeY }) {
  const k = Math.max(W / iw, H / ih);
  let depth = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(Math.max((y + 0.5 - H / 2) / k + ih / 2 - 0.5, 0), ih - 1);
    const y0 = sy | 0, y1 = Math.min(y0 + 1, ih - 1), fy = sy - y0;
    for (let x = 0; x < W; x++) {
      const sx = Math.min(Math.max((x + 0.5 - W / 2) / k + iw / 2 - 0.5, 0), iw - 1);
      const x0 = sx | 0, x1 = Math.min(x0 + 1, iw - 1), fx = sx - x0;
      const a = pixels[y0 * iw + x0] + (pixels[y0 * iw + x1] - pixels[y0 * iw + x0]) * fx;
      const b = pixels[y1 * iw + x0] + (pixels[y1 * iw + x1] - pixels[y1 * iw + x0]) * fx;
      depth[y * W + x] = a + (b - a) * fy;
    }
  }
  // A stray speck at either end (a close leaf, a bit of sky) shouldn't set the range.
  const sorted = Float32Array.from(depth).sort();
  const lo = sorted[Math.floor(sorted.length * 0.005)];
  const hi = sorted[Math.floor(sorted.length * 0.995)];
  for (let i = 0; i < depth.length; i++) depth[i] = Math.min(1, Math.max(0, (depth[i] - lo) / (hi - lo || 1)));
  depth = blur(slope(widen(depth, WIDEN), slopeX, slopeY), SMOOTH);
  const shared = new Float32Array(new SharedArrayBuffer(depth.length * 4));
  shared.set(depth);
  return shared;
}

// Each pixel takes the nearest depth within r pixels.
function widen(src, r) {
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let m = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r); k++) m = Math.max(m, src[y * W + k]);
      tmp[y * W + x] = m;
    }
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      let m = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k++) m = Math.max(m, tmp[k * W + x]);
      out[y * W + x] = m;
    }
  }
  return out;
}

// Each pixel takes the largest of (a pixel's depth) minus (slope times the distance
// to it), so depth falls off gradually outward from near things. Two passes, one
// from each corner, find that for every pixel at once.
function slope(src, fx, fy) {
  const out = Float32Array.from(src);
  const fd = Math.hypot(fx, fy);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = out[i];
      if (x > 0) v = Math.max(v, out[i - 1] - fx);
      if (y > 0) {
        v = Math.max(v, out[i - W] - fy);
        if (x > 0) v = Math.max(v, out[i - W - 1] - fd);
        if (x < W - 1) v = Math.max(v, out[i - W + 1] - fd);
      }
      out[i] = v;
    }
  }
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let v = out[i];
      if (x < W - 1) v = Math.max(v, out[i + 1] - fx);
      if (y < H - 1) {
        v = Math.max(v, out[i + W] - fy);
        if (x < W - 1) v = Math.max(v, out[i + W + 1] - fd);
        if (x > 0) v = Math.max(v, out[i + W - 1] - fd);
      }
      out[i] = v;
    }
  }
  return out;
}

// Three box blurs of radius r, close to a Gaussian.
function blur(src, r) {
  const a = Float32Array.from(src), b = new Float32Array(W * H);
  const n = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) {
      const row = y * W;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += a[row + Math.min(W - 1, Math.max(0, k))];
      for (let x = 0; x < W; x++) {
        b[row + x] = sum / n;
        sum += a[row + Math.min(W - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += b[Math.min(H - 1, Math.max(0, k)) * W + x];
      for (let y = 0; y < H; y++) {
        a[y * W + x] = sum / n;
        sum += b[Math.min(H - 1, y + r + 1) * W + x] - b[Math.max(0, y - r) * W + x];
      }
    }
  }
  return a;
}

// ---------- drawing and encoding ----------

async function encode(file, frames, color, depth, moveAt) {
  const ffmpeg = spawn("ffmpeg", [
    "-v", "error", "-y",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${FRAME.width}x${FRAME.height}`, "-r", String(FPS), "-i", "-",
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
    "-an", "-movflags", "+faststart", file,
  ], { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  ffmpeg.stderr.on("data", (d) => (stderr += d));
  const finished = new Promise((resolve, reject) => {
    ffmpeg.on("error", reject);
    ffmpeg.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed: ${stderr.trim().split("\n").pop()}`))));
  });
  const workers = Array.from({ length: Math.max(1, availableParallelism() - 2) }, () => new Worker(new URL("./parallax-worker.mjs", import.meta.url), {
    workerData: { frame: FRAME, W, H, oversize: OVERSIZE, color: color.buffer, depth: depth.buffer },
  }));
  try {
    await new Promise((resolve, reject) => {
      const done = new Map();
      const idle = [...workers];
      let next = 0, written = 0, writing = false;
      ffmpeg.stdin.on("error", reject);
      finished.catch(reject);
      const write = (buf) => new Promise((res) => (ffmpeg.stdin.write(buf) ? res() : ffmpeg.stdin.once("drain", res)));
      // Frames finish out of order; they're written in order, a few ahead at most.
      const flush = async () => {
        if (writing) return;
        writing = true;
        while (done.has(written)) {
          const buf = done.get(written);
          done.delete(written);
          await write(buf);
          written++;
        }
        writing = false;
        if (written === frames) resolve();
        else dispatch();
      };
      const dispatch = () => {
        while (idle.length && next < frames && next - written < workers.length * 2) {
          const index = next++;
          idle.pop().postMessage({ index, move: moveAt(index) });
        }
      };
      for (const w of workers) {
        w.on("error", reject);
        w.on("message", ({ index, buf }) => {
          done.set(index, Buffer.from(buf));
          idle.push(w);
          dispatch();
          flush().catch(reject);
        });
      }
      dispatch();
    });
    ffmpeg.stdin.end();
    await finished;
  } catch (err) {
    ffmpeg.kill();
    throw err;
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
}
