// The shapes of real places from OpenStreetMap's Nominatim, for drawing on aerial
// imagery: a town's boundary, and the footprints of a company's buildings in it
// (the map lists Amazon's as "Amazon LGB3", "Amazon OAK4" and so on, so a search
// for "Amazon, Eastvale, …" finds them where "Amazon fulfillment center" doesn't).
// Nominatim allows one request a second and asks for results to be cached, so
// every search is kept in media/.cache/shapes.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { USER_AGENT } from "./commons.mjs";

const CACHE = fileURLToPath(new URL("../media/.cache/shapes.json", import.meta.url));
// Smallest footprint worth outlining, in square meters: a big-box store or a
// warehouse, not a kiosk or a locker.
const MIN_AREA = 4000;
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
let lastSearch = 0;

const radians = (deg) => (deg * Math.PI) / 180;
// Outer rings of a GeoJSON shape, each a list of [lon, lat]; none for a point or a line.
function ringsOf(geojson) {
  if (geojson?.type === "Polygon") return [geojson.coordinates[0]];
  if (geojson?.type === "MultiPolygon") return geojson.coordinates.map((p) => p[0]);
  return [];
}

// The area a ring encloses, in square meters (flat-earth, fine at a town's scale).
export function areaOf(ring) {
  const lat = radians(ring[0][1]);
  const k = 6371000 * radians(1);
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = [ring[i][0] * k * Math.cos(lat), ring[i][1] * k];
    const [x1, y1] = [ring[i + 1][0] * k * Math.cos(lat), ring[i + 1][1] * k];
    sum += x0 * y1 - x1 * y0;
  }
  return Math.abs(sum) / 2;
}

// Up to `limit` matches for `query`, each { name, kind, lat, lon, box, rings }.
// `detail` is how far outlines may be simplified, in degrees (about 0.00001 is a meter).
async function search(query, limit, detail) {
  const key = `${limit}|${detail}|${query}`;
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
  if (key in cache) return cache[key];
  const wait = lastSearch + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastSearch = Date.now();
  const params = new URLSearchParams({ q: query, format: "jsonv2", limit: String(limit), countrycodes: "us", polygon_geojson: "1", polygon_threshold: String(detail) });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`Nominatim ${res.status} looking up "${query}"`);
  const hits = (await res.json()).map((h) => ({
    name: h.name,
    kind: `${h.category}/${h.type}`,
    lat: Number(h.lat),
    lon: Number(h.lon),
    box: h.boundingbox.map(Number),
    rings: ringsOf(h.geojson).map((r) => r.map(([x, y]) => [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6])),
  }));
  cache[key] = hits;
  mkdirSync(dirname(CACHE), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(cache));
  return hits;
}

// A town's boundary as rings of [lon, lat], or null when the map has no outline for it.
export async function townOutline(query) {
  const [hit] = await search(query, 1, 0.0002);
  return hit && /^boundary\//.test(hit.kind) && hit.rings.length ? hit.rings : null;
}

// The outline of one named site (a mall, a plant), or null when the map has it as a point.
export async function siteOutline(query) {
  const [hit] = await search(query, 1, 0.00001);
  return hit?.rings.length && !/^boundary\//.test(hit.kind) ? hit.rings : null;
}

// Buildings named `name` (a company, like "Amazon") in or near the town `townQuery`,
// within `km` of `near`: [{ name, kind, lat, lon, box, rings, area }], largest
// first, then any the map has only as a point (no rings, area 0).
export async function buildingsNamed(name, townQuery, near, km) {
  const hits = await search(`${name}, ${townQuery}`, 10, 0.00001);
  const word = name.toLowerCase();
  return hits
    .filter((h) => h.name?.toLowerCase().includes(word) && !/^(boundary|highway|place|public_transport)\//.test(h.kind) && !/bus_stop|locker/.test(h.kind))
    .map((h) => ({ ...h, area: h.rings.length ? Math.max(...h.rings.map(areaOf)) : 0 }))
    .filter((h) => (h.rings.length ? h.area >= MIN_AREA : true) && kmBetween(h, near) <= km)
    .sort((a, b) => b.area - a.area);
}

// Whether [lon, lat] is inside `ring` (ray casting; fine at a building's scale).
function inside([x, y], ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// The footprint of the building at a point, for a site the map names only as a
// point: North Randall's Amazon warehouse is a named point sitting on an unnamed
// building outline. From Overpass, cached with the Nominatim searches. Returns
// { box: [south, north, west, east], rings, area } for the building the point is
// inside (or, failing that, the largest one within `meters`), or null. With `date`
// ("2013-06-01T00:00:00Z"), the map as it stood then: a building since torn down.
export async function footprintAt(lat, lon, meters = 60, date = null) {
  const key = `overpass|building|${lat.toFixed(6)},${lon.toFixed(6)}|${meters}${date ? `|${date}` : ""}`;
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
  if (!(key in cache)) {
    const query = `[out:json][timeout:25]${date ? `[date:"${date}"]` : ""};way(around:${meters},${lat},${lon})[building];out geom;`;
    let ways = null;
    // The main Overpass server is often busy (502, 504); two mirrors back it up.
    for (const server of OVERPASS) {
      const res = await fetch(server, {
        method: "POST",
        headers: { "User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(20000),
      }).catch(() => null);
      // A busy server can answer 200 with an XML error page instead of the JSON.
      const json = res?.ok ? await res.json().catch(() => null) : null;
      if (json) {
        ways = json.elements ?? [];
        break;
      }
    }
    // An address lookup is today's map, no use for an earlier date.
    const found = ways ? ways.map((w) => w.geometry.map((g) => [Math.round(g.lon * 1e6) / 1e6, Math.round(g.lat * 1e6) / 1e6])) : date ? null : await buildingsAtAddress(lat, lon);
    if (!found) return null;
    const fresh = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
    fresh[key] = cache[key] = found;
    mkdirSync(dirname(CACHE), { recursive: true });
    writeFileSync(CACHE, JSON.stringify(fresh));
  }
  const rings = cache[key].filter((r) => r.length > 3 && areaOf(r) >= MIN_AREA);
  const ring = rings.find((r) => inside([lon, lat], r)) ?? rings.sort((a, b) => areaOf(b) - areaOf(a))[0];
  if (!ring) return null;
  const lats = ring.map((p) => p[1]);
  const lons = ring.map((p) => p[0]);
  return { box: [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)], rings: [ring], area: areaOf(ring) };
}

// When Overpass is down: the point's street address from Nominatim, then the
// building outlines found at that address ("21500 Emery Road, North Randall").
// Rings of [lon, lat], none when the point has no house number, or null when
// Nominatim couldn't be reached.
async function buildingsAtAddress(lat, lon) {
  const wait = lastSearch + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastSearch = Date.now();
  const params = new URLSearchParams({ lat: String(lat), lon: String(lon), zoom: "18", addressdetails: "1", format: "jsonv2" });
  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { headers: { "User-Agent": USER_AGENT } }).catch(() => null);
  const place = res?.ok ? await res.json().catch(() => null) : null;
  if (!place) return null;
  const a = place.address ?? {};
  const town = a.city ?? a.town ?? a.village ?? a.hamlet;
  if (!a.house_number || !a.road || !town) return [];
  const hits = await search(`${a.house_number} ${a.road}, ${town}, ${a.state ?? ""}`, 5, 0.00001);
  return hits.filter((h) => /^building\//.test(h.kind)).flatMap((h) => h.rings);
}

export function kmBetween(a, b) {
  const h = Math.sin(radians(b.lat - a.lat) / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
