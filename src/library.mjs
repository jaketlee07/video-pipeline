// A video's own library of real photos, for photo sets and image scenes
// (src/footage.mjs offers them alongside Wikimedia Commons): the photos of real
// people and events that free stock libraries don't have. Reads
// media/<slug>/photos/sources.json, a list written by hand (or by Claude, from
// research the owner has approved), and writes photos/library.json. Three kinds:
//
//   photo     a free-licensed image to download: a Wikimedia Commons file, a
//             public-domain government portrait, a company press-kit headshot.
//             { id, kind, url, shows, person?, source, author, license, pageURL }
//             `front: [[x, y], ...]`, the four corners of a product's front as
//             shares of the photo (top left, top right, bottom right, bottom
//             left), also saves that front straightened, for the `product`
//             graphic (remotion/graphics/product.jsx).
//   clipping  a news article's headline and photo, captured with the outlet's
//             page around it (src/website.mjs), credited to the outlet on screen.
//             { id, kind, url, shows, person?, source }
//   still     a frame from an official meeting recording already in
//             recordings/ (src/clips.mjs cuts the clips with sound).
//             { id, kind, recording, at: "1:23:45", shows, person?, source }
//   logo      a company's or group's own logo or mascot, from its own site, for a
//             video about that company (thumbnails set it beside the story's
//             picture; src/package.mjs). Saved as a PNG; `cutout: true` clears a
//             plain background from the edges in, and `crop` takes just the
//             mascot from a logo with its name beside it.
//             { id, kind, url, shows, brand, source, crop?, cutout? }
//
//   npm run library -- walmart            add what's new in sources.json
//   npm run library -- walmart --redo=a,b   fetch entries a and b again
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { extname, join } from "node:path";
import { agentFor, photoURL, politeFetch } from "./commons.mjs";
import { findVideo } from "./notion.mjs";
import { videoDir } from "./paths.mjs";
import { captureClipping } from "./website.mjs";

const args = process.argv.slice(2);
const redo = new Set((args.find((a) => a.startsWith("--redo="))?.slice(7) ?? "").split(",").filter(Boolean));
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;

const sizeOf = (file) => execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" }).trim().split(",").map(Number);
const seconds = (at) => String(at).split(":").reduce((sum, part) => sum * 60 + Number(part), 0);

// What a viewer sees in the corner: a free license's credit, or where a clipping
// or still comes from.
function creditFor(e) {
  if (e.credit !== undefined) return e.credit;
  if (e.kind === "clipping") return `Source: ${e.source}`;
  if (e.kind === "still") return `Video: ${e.source}`;
  // A company's own mark, shown as itself: no credit line.
  if (e.kind === "logo") return null;
  return e.license && !/^(public domain|cc0)/i.test(e.license) ? `Photo: ${(e.author ?? e.source).slice(0, 60)} · ${e.license}` : null;
}

async function fetchOne(dir, e) {
  if (e.kind === "photo") {
    const ext = (extname(new URL(e.url).pathname) || ".jpg").toLowerCase();
    const file = `photos/${e.id}${ext}`;
    // A Commons photo comes in a size Wikimedia keeps ready, one at a time: it
    // refuses originals in bulk (429, Rite Aid, 2026-12-27).
    const commons = e.url.match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/\w\/\w\w\/([^/?]+)(?:\?.*)?$/);
    const res = await politeFetch(commons ? await photoURL(decodeURIComponent(commons[1])) : e.url);
    if (!res.ok) return { error: `HTTP ${res.status}` };
    writeFileSync(join(dir, file), Buffer.from(await res.arrayBuffer()));
    const [width, height] = sizeOf(join(dir, file));
    return { file, width, height };
  }
  if (e.kind === "clipping") {
    const file = `photos/${e.id}.png`;
    const shot = await captureClipping(e.url, join(dir, file), { person: e.person ?? null, match: e.match ?? null, headline: e.headline ?? true });
    if (shot.error) return shot;
    return { file, width: shot.width, height: shot.height, caption: shot.caption };
  }
  if (e.kind === "still") {
    const recording = join(dir, e.recording);
    if (!existsSync(recording)) return { error: `${e.recording} isn't there yet` };
    const file = `photos/${e.id}.jpg`;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(seconds(e.at)), "-i", recording, "-frames:v", "1", "-q:v", "2", join(dir, file)]);
    const [width, height] = sizeOf(join(dir, file));
    return { file, width, height };
  }
  if (e.kind === "logo") {
    const file = `photos/${e.id}.png`;
    const res = await fetch(e.url, { headers: { "User-Agent": agentFor(e.url) } });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    await sharp(Buffer.from(await res.arrayBuffer())).png().toFile(join(dir, file));
    const [width, height] = sizeOf(join(dir, file));
    return { file, width, height };
  }
  return { error: `unknown kind "${e.kind}"` };
}

/**
 * A flat front (a box, a book) seen at an angle, straightened: `corners` are its
 * corners as shares of the photo, clockwise from the top left. Writes `out` (PNG,
 * `height` tall) and returns its width over its height, read from its sides.
 */
export function straighten(file, corners, out, height = 1240) {
  const [w, h] = sizeOf(file);
  const px = corners.map(([x, y]) => [x * w, y * h]);
  const side = (a, b) => Math.hypot(px[a][0] - px[b][0], px[a][1] - px[b][1]);
  const ratio = (side(0, 1) + side(3, 2)) / (side(0, 3) + side(1, 2));
  // ffmpeg names the corners top left, top right, bottom left, bottom right.
  const [tl, tr, br, bl] = px.map((p) => p.map((n) => n.toFixed(2)).join(":"));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-vf", `perspective=${tl}:${tr}:${bl}:${br}:interpolation=cubic:sense=source,scale=${Math.round(height * ratio)}:${height}:flags=lanczos`, "-frames:v", "1", out]);
  return Number(ratio.toFixed(4));
}

// A logo's plain background (the colour at its corners) made transparent, filled
// in from the edges so the same colour inside the mark (a mascot's white eyes)
// stays, then trimmed to what's left.
export async function cutOut(path, { tolerance = 48 } = {}) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const at = (x, y) => (y * w + x) * 4;
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
  const ground = [0, 1, 2].map((c) => corners.reduce((sum, i) => sum + data[i + c], 0) / 4);
  const plain = (i) => data[i + 3] < 16 || Math.hypot(data[i] - ground[0], data[i + 1] - ground[1], data[i + 2] - ground[2]) <= tolerance;
  const seen = new Uint8Array(w * h);
  const queue = [];
  for (let x = 0; x < w; x++) queue.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) queue.push(y * w, y * w + w - 1);
  while (queue.length) {
    const p = queue.pop();
    if (seen[p] || !plain(p * 4)) continue;
    seen[p] = 1;
    data[p * 4 + 3] = 0;
    const x = p % w;
    if (x > 0) queue.push(p - 1);
    if (x < w - 1) queue.push(p + 1);
    if (p >= w) queue.push(p - w);
    if (p < w * (h - 1)) queue.push(p + w);
  }
  // Trim to the mark, with a little room for the sticker's outline.
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[at(x, y) + 3] > 16) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  if (x1 < 0) throw new Error("cutting out the background left nothing: set cutout to false");
  const pad = 4;
  const box = { left: Math.max(0, x0 - pad), top: Math.max(0, y0 - pad) };
  box.width = Math.min(w, x1 + pad + 1) - box.left;
  box.height = Math.min(h, y1 + pad + 1) - box.top;
  const out = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).extract(box).png().toBuffer();
  writeFileSync(path, out);
  return [box.width, box.height];
}

async function main() {
  const video = await findVideo(query, "Approved");
  const dir = videoDir(video.slug);
  const sourcesPath = join(dir, "photos", "sources.json");
  if (!existsSync(sourcesPath)) throw new Error(`No media/${video.slug}/photos/sources.json yet: list the photos to gather there first.`);
  mkdirSync(join(dir, "photos"), { recursive: true });
  const sources = JSON.parse(readFileSync(sourcesPath, "utf8"));
  const libraryPath = join(dir, "photos", "library.json");
  const before = new Map((existsSync(libraryPath) ? JSON.parse(readFileSync(libraryPath, "utf8")) : []).map((e) => [e.id, e]));
  const library = [];
  const problems = [];
  for (const e of sources) {
    const old = before.get(e.id);
    if (old?.file && existsSync(join(dir, old.file)) && !redo.has(e.id) && JSON.stringify(old.from) === JSON.stringify(e)) {
      library.push(old);
      continue;
    }
    const got = await fetchOne(dir, e).catch((err) => ({ error: err.message.split("\n")[0] }));
    if (got.error) {
      problems.push(`${e.id}: ${got.error}`);
      continue;
    }
    // `crop: [left, top, right, bottom]`, as shares of the picture, for one that
    // needs trimming (a news photo padded with blurred copies of itself).
    if (e.crop) {
      const [l, t, r, b] = e.crop;
      // A clipping is captured at twice its size on the page.
      const k = e.kind === "clipping" ? 2 : 1;
      const x = Math.round(l * got.width * k), y = Math.round(t * got.height * k), w = Math.round((r - l) * got.width * k), h = Math.round((b - t) * got.height * k);
      const full = join(dir, got.file);
      execFileSync("ffmpeg", ["-v", "error", "-y", "-i", full, "-vf", `crop=${w}:${h}:${x}:${y}`, `${full}.crop.png`]);
      execFileSync("mv", [`${full}.crop.png`, full]);
      [got.width, got.height] = sizeOf(full).map((n) => Math.round(n / k));
    }
    if (e.kind === "logo" && e.cutout) [got.width, got.height] = await cutOut(join(dir, got.file));
    if (e.front) {
      got.frontFile = `photos/${e.id}-front.png`;
      got.frontRatio = straighten(join(dir, got.file), e.front, join(dir, got.frontFile));
    }
    const { url, recording, at, ...rest } = e;
    library.push({ ...rest, ...got, pageURL: e.pageURL ?? e.url ?? null, credit: creditFor(e), from: e });
    console.log(`  ${e.id}: ${e.kind}, ${got.width}×${got.height}`);
  }
  writeFileSync(libraryPath, `${JSON.stringify(library, null, 2)}\n`);
  console.log(`
Done: ${library.length} of ${sources.length} photos in the library.${problems.length ? `\n  Not added:\n${problems.map((p) => `    ${p}`).join("\n")}` : ""}
  Saved: media/${video.slug}/photos/library.json
  Next: npm run footage (photo sets and image scenes choose from these too)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
