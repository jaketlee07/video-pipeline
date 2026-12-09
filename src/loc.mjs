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
import { fileURLToPath } from "node:url";
import { AGENT, cached } from "./commons.mjs";

const CACHE_DIR = fileURLToPath(new URL("../media/.cache/loc/", import.meta.url));
const GAP_MS = 3200;
const PER_SEARCH = 8;
// A newspaper crop, in the page's own pixels (a full page is about 5,600 wide).
const CROP = [1920, 1080];
let queue = Promise.resolve();
let last = 0;

// One request at a time, spaced out, retrying a 429 or 503 after a wait.
function get(url) {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      const wait = last + GAP_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
      // The newspaper search can take a minute or more.
      const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(150000) }).catch((err) => ({ ok: false, status: err.name === "TimeoutError" ? "timeout" : err.message }));
      if (res.ok) return res.json();
      if (![429, 503, "timeout"].includes(res.status) || attempt >= (res.status === "timeout" ? 1 : 3)) throw new Error(`loc.gov ${res.status}`);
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

// The crop of a page around the searched words: the spot where most of them sit
// close together, as a box of CROP pixels in the page image.
function cropAround(terms, altoWidth, pageWidth, pageHeight) {
  const k = pageWidth / altoWidth;
  const boxes = Object.entries(terms).flatMap(([term, list]) => list.map(([x, y, w, h]) => ({ term, x: (x + w / 2) * k, y: (y + h / 2) * k })));
  if (!boxes.length) return null;
  const near = (a) => new Set(boxes.filter((b) => Math.abs(b.x - a.x) < CROP[0] / 3 && Math.abs(b.y - a.y) < CROP[1] / 4).map((b) => b.term)).size;
  const at = boxes.reduce((best, b) => (near(b) > near(best) ? b : best), boxes[0]);
  const [w, h] = [Math.min(CROP[0], pageWidth), Math.min(CROP[1], pageHeight)];
  // The words a third of the way down, so the story under them shows.
  const x = Math.round(Math.min(Math.max(0, at.x - w / 2), pageWidth - w));
  const y = Math.round(Math.min(Math.max(0, at.y - h / 3), pageHeight - h));
  return { x, y, w, h, terms: near(at) };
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
    const m = iiif?.match(/^(.+)\/full\/pct:([\d.]+)\/0\/default\.jpg#h=(\d+)&w=(\d+)/);
    if (!m || !r.word_coordinates_url) continue;
    const [base, pct, h, w] = [m[1], Number(m[2]) / 100, Number(m[3]), Number(m[4])];
    const [pageWidth, pageHeight] = [Math.round(w / pct), Math.round(h / pct)];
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
      url: `${base}/${region}/full/0/default.jpg`,
      thumbnail: `${base}/${region}/640,/0/default.jpg`,
      width: crop.w,
      height: crop.h,
      snippet: String(page.relevant_snippet ?? "").replace(/\[\[\/?tag\]\]/g, "").replace(/\s+/g, " ").trim().slice(0, 400),
      states: (r.location_state ?? []).map(STATE_NAME),
    });
    if (pages.length >= 4) break;
  }
  return cache.save(pages);
}
