// The Library of Congress, through the loc.gov JSON API (no key):
//
// - Photos from its Prints & Photographs collections: the Historic American
//   Buildings Survey, the Farm Security Administration, John Margolies' roadside
//   America, the Detroit Publishing Company and more. Only those the Library marks
//   "No known restrictions" are used. The largest JPEG it serves is about 1,024
//   pixels, fine for an old photo under a slow pan.
// - Old newspaper pages from Chronicling America (1770s to 1963), which the
//   Library believes are in the public domain or have no known restrictions. Each
//   page is cropped, at full resolution, around the words searched for, so the
//   picture is the story on the page rather than the whole sheet.
//
// loc.gov allows about 20 searches a minute, so they go one at a time, 3.2 s apart.
import { execFileSync } from "node:child_process";
import { renameSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { AGENT, cached } from "./commons.mjs";

const CACHE_DIR = fileURLToPath(new URL("../media/.cache/loc/", import.meta.url));
const GAP_MS = 3200;
const PER_SEARCH = 8;
// A newspaper crop, in the page's own pixels (a full page is about 5,600 wide): at
// least this, wider for a big headline, and never wider than MAX_CROP.
const CROP = [1920, 1080];
const MAX_CROP = 3600;
// Searched words this close (in page pixels) belong to one headline or story.
const NEAR = { x: 320, y: 240 };
let queue = Promise.resolve();
let last = 0;

// One request at a time, spaced out, retrying a 429 or 503, a timeout or a
// connection dropped partway through (loc.gov does that now and then) after a wait.
function get(url) {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      const wait = last + GAP_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
      // The newspaper search can take a minute or more.
      const reply = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(150000) })
        .then(async (res) => (res.ok ? { ok: true, json: await res.json() } : { ok: false, status: res.status }))
        .catch((err) => ({ ok: false, status: err.name === "TimeoutError" ? "timeout" : "dropped", why: err.message }));
      if (reply.ok) return reply.json;
      const tries = { 429: 3, 503: 3, timeout: 1, dropped: 2 }[reply.status] ?? 0;
      if (attempt >= tries) throw new Error(`loc.gov ${reply.status}${reply.why ? ` (${reply.why})` : ""}`);
      await new Promise((r) => setTimeout(r, 15000 * (attempt + 1)));
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next;
}

const words = (q) => q.replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
// The size a loc.gov image URL carries ("...#h=1024&w=708").
const sizeOf = (url) => {
  const m = url.match(/#h=(\d+)&w=(\d+)/);
  return m ? { height: Number(m[1]), width: Number(m[2]) } : null;
};
const STATE_NAME = (s) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/**
 * Landscape photos matching `query` that the Library marks "No known
 * restrictions", most relevant first: { id, title, date, pageURL, url,
 * thumbnail, width, height, collection, rights, states }.
 */
export async function searchLocPhotos(query) {
  const cache = cached(CACHE_DIR, "photos", query);
  if (cache.results) return cache.results;
  const q = words(query);
  if (!q) return cache.save([]);
  const params = new URLSearchParams({ q, fo: "json", c: "40", fa: "online-format:image|access-restricted:false" });
  const json = await get(`https://www.loc.gov/photos/?${params}`);
  const photos = [];
  for (const r of json.results ?? []) {
    const rights = [r.rights_advisory ?? r.item?.rights_advisory ?? ""].flat().join(" ");
    if (!/^\s*no known restrictions/i.test(rights)) continue;
    // A photocopy of an older picture can carry someone else's rights.
    if (/\b(photocopy|photo copy|copy of)\b/i.test(r.title ?? "")) continue;
    const jpegs = (r.image_url ?? []).filter((u) => /\.jpe?g(#|$)/i.test(u)).map((u) => ({ u, size: sizeOf(u) })).filter((x) => x.size);
    const best = jpegs.sort((a, b) => b.size.width - a.size.width)[0];
    if (!best || best.size.width < 700 || best.size.width < best.size.height) continue;
    const thumb = jpegs.find((x) => x.size.width >= 300 && x.size.width <= 700) ?? best;
    photos.push({
      id: String(r.id ?? r.url).replace(/^https?:\/\/www\.loc\.gov\/item\//, "").replace(/\/$/, ""),
      title: r.title,
      date: r.date ?? null,
      pageURL: r.url,
      url: best.u.split("#")[0],
      thumbnail: thumb.u.split("#")[0],
      width: best.size.width,
      height: best.size.height,
      collection: (r.partof ?? []).find((p) => !/catalog|division|online catalog/i.test(p)) ?? "Prints and Photographs Division",
      rights: rights.split(/\.\s/)[0],
      states: (r.location_state ?? []).map(STATE_NAME),
    });
    if (photos.length >= PER_SEARCH) break;
  }
  return cache.save(photos);
}

// The crop of a page around the searched words: the group of them that sit close
// together (a headline's words can be far apart), with the most different words,
// as a 16:9 box in the page image wide enough for the whole group.
function cropAround(terms, altoWidth, pageWidth, pageHeight) {
  const k = pageWidth / altoWidth;
  const boxes = Object.entries(terms).flatMap(([term, list]) => list.map(([x, y, w, h]) => ({ term, x0: x * k, y0: y * k, x1: (x + w) * k, y1: (y + h) * k })));
  if (!boxes.length) return null;
  const close = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1) < NEAR.x && Math.max(0, a.y0 - b.y1, b.y0 - a.y1) < NEAR.y;
  // Each word's group: the words reached through close neighbours.
  const groupOf = (seed) => {
    const group = [seed];
    for (let i = 0; i < group.length; i++) for (const b of boxes) if (!group.includes(b) && close(group[i], b)) group.push(b);
    return group;
  };
  const groups = boxes.map(groupOf);
  const distinct = (g) => new Set(g.map((b) => b.term)).size;
  const group = groups.reduce((best, g) => (distinct(g) > distinct(best) ? g : best), groups[0]);
  const [gx0, gy0] = [Math.min(...group.map((b) => b.x0)), Math.min(...group.map((b) => b.y0))];
  const [gx1, gy1] = [Math.max(...group.map((b) => b.x1)), Math.max(...group.map((b) => b.y1))];
  const w = Math.round(Math.min(pageWidth, MAX_CROP, Math.max(CROP[0], gx1 - gx0 + 360)));
  const h = Math.round(Math.min(pageHeight, (w * CROP[1]) / CROP[0]));
  // The words a third of the way down, so the story under them shows.
  const x = Math.round(Math.min(Math.max(0, (gx0 + gx1) / 2 - w / 2), pageWidth - w));
  const y = Math.round(Math.min(Math.max(0, (gy0 + gy1) / 2 - h / 3), pageHeight - h));
  return { x, y, w, h, terms: distinct(group) };
}

/**
 * Newspaper pages matching `query` between the years `from` and `to`, cropped
 * around the words: { id, title, paper, date, pageURL, url, thumbnail, width,
 * height, snippet, states }. Only pages where at least half the search's words
 * sit together are kept.
 */
export async function searchNewspapers(query, { from = 1770, to = 1963 } = {}) {
  const span = `${Math.max(1770, from)}/${Math.min(1963, to)}`;
  const cache = cached(CACHE_DIR, `news ${span}`, query);
  if (cache.results) return cache.results;
  const q = words(query);
  if (!q) return cache.save([]);
  const params = new URLSearchParams({ q, fo: "json", c: "8", dates: span });
  const json = await get(`https://www.loc.gov/collections/chronicling-america/?${params}`);
  const wanted = q.split(" ").filter((w) => w.length > 2).length;
  const pages = [];
  for (const r of json.results ?? []) {
    const iiif = (r.image_url ?? []).find((u) => /image-services\/iiif\/.+\/full\/pct:/.test(u));
    const base = iiif?.match(/^(.+)\/full\/pct:/)?.[1];
    if (!base || !r.word_coordinates_url) continue;
    // The page's exact size from the image server (the size the search lists
    // with a preview can be far off, and a crop past the edge is refused).
    const info = await fetch(`${base}/info.json`, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(30000) })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
    if (!info?.width || !info?.height) continue;
    const [pageWidth, pageHeight] = [info.width, info.height];
    const coords = await get(r.word_coordinates_url).catch(() => null);
    const page = coords && Object.values(coords)[0];
    if (!page?.searchTerms) continue;
    const crop = cropAround(page.searchTerms, Number(page.width), pageWidth, pageHeight);
    if (!crop || crop.terms < Math.max(1, Math.ceil(wanted / 2))) continue;
    const region = `${crop.x},${crop.y},${crop.w},${crop.h}`;
    const paper = String(r.title ?? "").replace(/^Image \d+ of /, "").replace(/,\s*[A-Z][a-z]+ \d{1,2}, \d{4}$/, "");
    pages.push({
      id: String(r.id ?? r.url).replace(/^https?:\/\/www\.loc\.gov\/resource\//, "").replace(/[/?=&]+/g, "-").replace(/-+$/, ""),
      title: String(r.title ?? "").replace(/^Image \d+ of /, ""),
      paper,
      date: r.date ?? null,
      pageURL: String(r.url ?? "").replace(/&q=.*$/, ""),
      url: `${base}/${region}/${CROP[0]},/0/default.jpg`,
      thumbnail: `${base}/${region}/640,/0/default.jpg`,
      width: CROP[0],
      height: Math.round((crop.h * CROP[0]) / crop.w),
      snippet: String(page.relevant_snippet ?? "").replace(/\[\[\/?tag\]\]/g, "").replace(/\s+/g, " ").trim().slice(0, 400),
      states: (r.location_state ?? []).map(STATE_NAME),
    });
    if (pages.length >= 4) break;
  }
  return cache.save(pages);
}

/**
 * Trims a scanned print's mount or a negative's edge from a downloaded photo, in
 * place: the rows and columns at each edge that are almost all near-white or
 * near-black (a frame number or a pencil mark is allowed), at most 30% of the
 * picture a side. With `light: false` only dark edges go, since a newspaper's
 * blank paper is part of the page. Returns its new { width, height } and `box`,
 * where the kept part was in the original ({ x, y, width, height, of: { width,
 * height } }), or null when there was nothing to trim.
 */
export function trimBorders(path, { light: trimLight = true, again = true } = {}) {
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", path])).streams?.[0];
  if (!probe?.width) return null;
  const w = 400;
  const h = Math.max(1, Math.round((probe.height * w) / probe.width));
  const px = execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-i", path, "-vf", `scale=${w}:${h}`, "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 1 << 26 });
  const plain = (values) => {
    let dark = 0;
    let light = 0;
    for (const v of values) {
      if (v < 55) dark++;
      else if (v > 212) light++;
    }
    return Math.max(dark, trimLight ? light : 0) >= values.length * 0.85;
  };
  const row = (y) => px.subarray(y * w, y * w + w);
  const col = (x) => Array.from({ length: h }, (_, y) => px[y * w + x]);
  const most = 0.3;
  const edge = (count, line) => {
    // Past a scanner's thin grey line at the very edge, then the mount itself.
    const slack = Math.max(2, Math.ceil(count * 0.01));
    let n = 0;
    while (n < slack && !plain(line(n))) n++;
    if (n === slack) return 0;
    while (n < count * most && plain(line(n))) n++;
    // A little more, past the soft edge of the print.
    return Math.min(Math.round(count * most), n + Math.ceil(count * 0.01));
  };
  const top = edge(h, row);
  const bottom = edge(h, (n) => row(h - 1 - n));
  const left = edge(w, col);
  const right = edge(w, (n) => col(w - 1 - n));
  if (!top && !bottom && !left && !right) return null;
  const k = probe.width / w;
  const [cx, cy] = [Math.round(left * k), Math.round(top * k)];
  const [cw, ch] = [Math.round((w - left - right) * k), Math.round((h - top - bottom) * k)];
  if (cw < probe.width / 2 || ch < probe.height / 2) return null;
  const tmp = `${path}.trim.jpg`;
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", path, "-vf", `crop=${cw}:${ch}:${cx}:${cy}`, "-q:v", "2", tmp]);
  renameSync(tmp, path);
  // Once more, for a second edge inside the first (a mount's inner line).
  const inner = again ? trimBorders(path, { light: trimLight, again: false }) : null;
  const box = { x: cx + (inner?.box.x ?? 0), y: cy + (inner?.box.y ?? 0), width: inner?.width ?? cw, height: inner?.height ?? ch, of: { width: probe.width, height: probe.height } };
  return { width: box.width, height: box.height, box };
}
