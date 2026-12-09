// A relief map (Relief.jsx): the ground around a place in 3D, raised from its real
// heights, for a story where the lay of the land matters (a valley, a river's
// floodplain, a ridge, a lake shore). The heights come from the USGS 3D Elevation
// Program (3DEP) and the photo from USGS The National Map's orthoimagery, both
// public domain and needing no key.
//
// The land is cut into stacked layers, like a model made of card: each layer is
// the same photo, shaded by the terrain, masked to the ground above that layer's
// height. Raised a little apart in CSS 3D, they read as the shape of the land.
// Heights are exaggerated (at most EXAGGERATION times), since true scale is
// nearly flat across a town; the credit line says so.
//
// Writes media/<slug>/relief/scene-<id>/: ground.jpg, layer-<n>.png (masks) and
// relief.json, fetched once per view.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mercator } from "./aerial.mjs";
import { geocode } from "./geocode.mjs";

const DEM = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage";
const IMAGERY = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export";
// The view: at least this much ground across, in meters, and this shape.
const MIN_SPAN = 12000;
const ASPECT = 0.72;
// The photo's width and the height grid's, in pixels; the masks are the grid's size
// (the browser smooths them as it scales them up).
const PHOTO_W = 1600;
const GRID_W = 320;
const LAYERS = 28;
// The tallest the land may be drawn, as a multiple of its true height, and in
// pixels on a plane PHOTO_W wide.
const EXAGGERATION = 8;
const MAX_RISE = 170;
const R = 6378137;

const toLonLat = ([x, y]) => [(x / R) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI)];

async function fetchBytes(url, what) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(90000) }).catch((err) => ({ ok: false, status: err.message }));
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (attempt >= 3) throw new Error(`The USGS ${what} service answered ${res.status}.`);
    await new Promise((r) => setTimeout(r, 4000 * attempt));
  }
}

// The heights in meters, row by row from the top, as a Float32Array of w × h.
// The service's raw "bsq" format is the floats followed by a validity mask.
async function heights(box, w, h) {
  const params = new URLSearchParams({ bbox: box.join(","), bboxSR: "3857", imageSR: "3857", size: `${w},${h}`, format: "bsq", pixelType: "F32", interpolation: "RSP_BilinearInterpolation", f: "image" });
  const bytes = await fetchBytes(`${DEM}?${params}`, "elevation");
  if (bytes.length < w * h * 4) throw new Error(`The USGS elevation service sent ${bytes.length} bytes for a ${w}×${h} grid.`);
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = bytes.readFloatLE(i * 4);
  return out;
}

// The photo, decoded to RGB bytes.
async function photo(box, w, h, file) {
  const params = new URLSearchParams({ bbox: box.join(","), bboxSR: "3857", imageSR: "3857", size: `${w},${h}`, format: "jpg", f: "image" });
  writeFileSync(file, await fetchBytes(`${IMAGERY}?${params}`, "imagery"));
  return execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
}

// Raw pixels → an image file (through a temporary file: piped in, ffmpeg splits a
// big frame into packets and warns).
function encode(raw, pixFmt, w, h, out, extra = []) {
  const tmp = join(tmpdir(), `relief-${process.pid}.raw`);
  writeFileSync(tmp, raw);
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", pixFmt, "-s", `${w}x${h}`, "-i", tmp, ...extra, out]);
  rmSync(tmp, { force: true });
}

/**
 * The relief map for a map scene with `style: "relief"`: its `points` (the place
 * and what the narration names around it) are looked up, and the land around them
 * fetched and cut into layers. Returns the map for Relief.jsx, or null.
 */
export async function reliefMap(spec, dir) {
  const found = [];
  for (const p of spec.points ?? []) {
    const at = p.lat != null && p.lon != null ? p : await geocode(p.query ?? `${p.label}, ${spec.state ?? ""}`);
    if (at) found.push({ label: p.label, tone: p.tone ?? "plain", m: mercator(at.lon, at.lat) });
    else console.log(`  Relief map: couldn't find ${p.label}; it's left off.`);
  }
  if (!found.length) return null;
  // Centered on the points, wide enough for all of them with room around.
  const cx = found.reduce((s, p) => s + p.m[0], 0) / found.length;
  const cy = found.reduce((s, p) => s + p.m[1], 0) / found.length;
  const lat = toLonLat([cx, cy])[1];
  const stretch = 1 / Math.cos((lat * Math.PI) / 180);
  const reach = Math.max(...found.map((p) => Math.max(Math.abs(p.m[0] - cx), Math.abs(p.m[1] - cy) / ASPECT)));
  const spanM = Math.max(MIN_SPAN * stretch, reach * 3.4);
  const box = [cx - spanM / 2, cy - (spanM * ASPECT) / 2, cx + spanM / 2, cy + (spanM * ASPECT) / 2].map(Math.round);

  const rel = `relief/scene-${spec.scene}`;
  const out = join(dir, rel);
  const saved = existsSync(join(out, "relief.json")) ? JSON.parse(readFileSync(join(out, "relief.json"), "utf8")) : null;
  const key = `${box.join(",")}|${LAYERS}`;
  let terrain = saved?.key === key ? saved : null;
  if (!terrain) {
    mkdirSync(out, { recursive: true });
    const [pw, ph] = [PHOTO_W, Math.round(PHOTO_W * ASPECT)];
    const [gw, gh] = [GRID_W, Math.round(GRID_W * ASPECT)];
    console.log(`  Relief map for scene ${spec.scene}: fetching USGS heights and imagery...`);
    const grid = await heights(box, gw, gh);
    const valid = [...grid].filter((v) => Number.isFinite(v) && v > -500);
    if (!valid.length) return null;
    const lo = Math.min(...valid);
    const hi = Math.max(...valid);
    for (let i = 0; i < grid.length; i++) if (!Number.isFinite(grid[i]) || grid[i] <= -500) grid[i] = lo;
    const at = (x, y) => grid[Math.min(gh - 1, Math.max(0, y)) * gw + Math.min(gw - 1, Math.max(0, x))];
    // Sun from the upper left, on the terrain as it will be drawn (exaggerated).
    const metersPerCell = (spanM / stretch) / gw;
    const exaggeration = Math.min(EXAGGERATION, (MAX_RISE * (spanM / stretch)) / PHOTO_W / Math.max(1, hi - lo));
    const shade = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const dx = ((at(x + 1, y) - at(x - 1, y)) * exaggeration) / (2 * metersPerCell);
        const dy = ((at(x, y + 1) - at(x, y - 1)) * exaggeration) / (2 * metersPerCell);
        // Lambert with the light from the northwest, 45° up.
        const [nx, ny, nz] = [-dx, -dy, 1];
        const len = Math.hypot(nx, ny, nz);
        shade[y * gw + x] = Math.max(0, (nx * -0.5 + ny * -0.5 + nz * 0.7071) / len);
      }
    }
    // The photo, shaded by the land (bilinear from the grid).
    const rgb = await photo(box, pw, ph, join(out, "photo.jpg"));
    const sample = (field, fx, fy) => {
      const [x, y] = [fx * (gw - 1), fy * (gh - 1)];
      const [x0, y0] = [Math.floor(x), Math.floor(y)];
      const [x1, y1] = [Math.min(gw - 1, x0 + 1), Math.min(gh - 1, y0 + 1)];
      const [tx, ty] = [x - x0, y - y0];
      const top = field[y0 * gw + x0] * (1 - tx) + field[y0 * gw + x1] * tx;
      const bottom = field[y1 * gw + x0] * (1 - tx) + field[y1 * gw + x1] * tx;
      return top * (1 - ty) + bottom * ty;
    };
    const ground = Buffer.alloc(pw * ph * 3);
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        // Flat ground (shade about 0.71) keeps about its own brightness.
        const k = 0.45 + 0.8 * sample(shade, x / (pw - 1), y / (ph - 1));
        for (let c = 0; c < 3; c++) ground[(y * pw + x) * 3 + c] = Math.max(0, Math.min(255, Math.round(rgb[(y * pw + x) * 3 + c] * k)));
      }
    }
    encode(ground, "rgb24", pw, ph, join(out, "ground.jpg"), ["-q:v", "3"]);
    // A mask for each layer above the first: white where the land is at least that high.
    const layers = [];
    for (let n = 1; n < LAYERS; n++) {
      const level = lo + ((hi - lo) * n) / LAYERS;
      const mask = Buffer.alloc(gw * gh * 2);
      for (let i = 0; i < gw * gh; i++) {
        mask[i * 2] = 255;
        // A soft edge a little under a layer deep, so the steps don't alias.
        const t = (grid[i] - level) / ((hi - lo) / LAYERS / 3) + 0.5;
        mask[i * 2 + 1] = Math.round(255 * Math.max(0, Math.min(1, t)));
      }
      encode(mask, "ya8", gw, gh, join(out, `layer-${n}.png`));
      layers.push(`${rel}/layer-${n}.png`);
    }
    const riseM = (hi - lo) * exaggeration;
    terrain = {
      key,
      ground: `${rel}/ground.jpg`,
      layers,
      aspect: ASPECT,
      low: Math.round(lo),
      high: Math.round(hi),
      exaggeration: Math.round(exaggeration * 10) / 10,
      // The top layer's height on a plane PHOTO_W wide.
      rise: Math.round((riseM / (spanM / stretch)) * PHOTO_W),
      heights: { w: gw, h: gh },
    };
    writeFileSync(join(out, "relief.json"), JSON.stringify(terrain, null, 2) + "\n");
    // The heights at the points, for their pins (kept beside the masks).
    writeFileSync(join(out, "grid.bin"), Buffer.from(grid.buffer));
    if (terrain.rise < 25) console.log(`  Relief map for scene ${spec.scene}: the land here varies only ${Math.round(hi - lo)} m, so it will look nearly flat.`);
  }
  // Each point as a share of the view across and down, and how high its ground is (0 to 1).
  const grid = new Float32Array(new Uint8Array(readFileSync(join(out, "grid.bin"))).buffer);
  const { w: gw, h: gh } = terrain.heights;
  const points = found.map((p) => {
    const fx = (p.m[0] - box[0]) / (box[2] - box[0]);
    const fy = (box[3] - p.m[1]) / (box[3] - box[1]);
    const e = grid[Math.round(fy * (gh - 1)) * gw + Math.round(fx * (gw - 1))] ?? terrain.low;
    return { label: p.label, tone: p.tone, fx: Math.round(fx * 1e4) / 1e4, fy: Math.round(fy * 1e4) / 1e4, level: terrain.high > terrain.low ? Math.round(((e - terrain.low) / (terrain.high - terrain.low)) * 100) / 100 : 0 };
  });
  return {
    style: "relief",
    title: spec.title ?? null,
    ground: terrain.ground,
    layers: terrain.layers,
    aspect: terrain.aspect,
    rise: terrain.rise,
    points,
    credit: `Heights: USGS 3DEP, raised ${terrain.exaggeration}× · Imagery: USDA, USGS The National Map`,
  };
}
