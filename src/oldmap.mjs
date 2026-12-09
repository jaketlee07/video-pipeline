// A then-and-now map (ThenNow.jsx): the place on an old USGS topographic map from
// the year the story looks back to, wiping across to today's aerial photo of the
// same ground. For a story about what a place used to be: farmland under a mall,
// a town before the highway, a valley before the reservoir.
//
// The maps come from the USGS Historical Topographic Map Collection (about
// 180,000 maps, every edition since 1884; public domain), through Esri's image
// service of it, which needs no key and asks for a credit. The photo is USGS The
// National Map's orthoimagery, as in the aerials and the relief map.
//
// Writes media/<slug>/oldmap/scene-<id>/: then-1.jpg (and then-2, then-3 for more
// years), now.jpg and oldmap.json, fetched once per view and edition.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mercator } from "./aerial.mjs";
import { geocode } from "./geocode.mjs";

const TOPO = "https://historical1.arcgis.com/arcgis/rest/services/USA_Historical_Topographic_Maps/ImageServer";
const IMAGERY = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export";
const [W, H] = [1920, 1080];
// The ground across the frame at least, in meters, by the map's scale: a
// 1:24,000 sheet reads well across 6 km; coarser ones need more ground.
const MIN_SPAN = { 24000: 6000, 31680: 7000, 62500: 12000, 125000: 22000 };
const SCALES = Object.keys(MIN_SPAN).map(Number);

async function getJSON(url, params) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${url}?${new URLSearchParams({ ...params, f: "json" })}`, { signal: AbortSignal.timeout(60000) }).catch((err) => ({ ok: false, status: err.message }));
    if (res.ok) {
      const json = await res.json();
      if (!json.error) return json;
      if (attempt >= 3) throw new Error(`The historical map service said: ${json.error.message}`);
    } else if (attempt >= 3) throw new Error(`The historical map service answered ${res.status}.`);
    await new Promise((r) => setTimeout(r, 4000 * attempt));
  }
}

async function saveImage(url, params, file, what) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${url}?${new URLSearchParams({ ...params, f: "image" })}`, { signal: AbortSignal.timeout(120000) }).catch((err) => ({ ok: false, status: err.message }));
    if (res.ok && /^image\//.test(res.headers.get("content-type") ?? "")) {
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      return;
    }
    if (attempt >= 3) throw new Error(`The ${what} service answered ${res.status}${res.headers ? ` (${res.headers.get("content-type")})` : ""}.`);
    await new Promise((r) => setTimeout(r, 4000 * attempt));
  }
}

// The map sheets over a box (web mercator meters): name, scale and the year its
// content is current to.
async function sheets(box) {
  const json = await getJSON(`${TOPO}/query`, {
    geometry: box.join(","),
    geometryType: "esriGeometryEnvelope",
    inSR: "3857",
    spatialRel: "esriSpatialRelIntersects",
    where: `Map_Scale IN (${SCALES.join(",")})`,
    outFields: "Map_Name,Map_Scale,DateCurrent,Imprint_Year",
    returnGeometry: "false",
  });
  return (json.features ?? [])
    .map(({ attributes: a }) => ({ name: a.Map_Name, scale: a.Map_Scale, year: Number(a.DateCurrent) || Number(a.Imprint_Year) || null }))
    .filter((s) => s.year);
}

// The scale and year to show: the edition nearest `year`, the finer scale on a
// tie, since it names streets and buildings; with no year, the oldest of the
// finest scale there is.
function choose(found, year) {
  const score = (s) => (year == null ? s.scale * 1e4 + s.year : Math.abs(s.year - year) * 1e6 + s.scale);
  return [...found].sort((a, b) => score(a) - score(b))[0] ?? null;
}

const boxAround = (cx, cy, span) => [cx - span / 2, cy - (span * H) / W / 2, cx + span / 2, cy + (span * H) / W / 2].map(Math.round);

/**
 * The then-and-now map for a map scene with `style: "then"`: its `points` are
 * looked up, and for each of its `years` (oldest first; none means the oldest
 * detailed map) the old map edition nearest it, then today's photo of the same
 * ground. Two years that find the same edition show it once. Returns the map for
 * ThenNow.jsx, or null.
 */
export async function thenMap(spec, dir) {
  const found = [];
  for (const p of spec.points ?? []) {
    const at = p.lat != null && p.lon != null ? p : await geocode(p.query ?? `${p.label}, ${spec.state ?? ""}`);
    if (at) found.push({ label: p.label, tone: p.tone ?? "plain", m: mercator(at.lon, at.lat) });
    else console.log(`  Then-and-now map: couldn't find ${p.label}; it's left off.`);
  }
  if (!found.length) return null;
  const cx = found.reduce((s, p) => s + p.m[0], 0) / found.length;
  const cy = found.reduce((s, p) => s + p.m[1], 0) / found.length;
  // Mercator meters stretch away from the equator; spans are in true meters.
  const lat = (2 * Math.atan(Math.exp(cy / 6378137)) - Math.PI / 2) * (180 / Math.PI);
  const stretch = 1 / Math.cos((lat * Math.PI) / 180);
  const reach = Math.max(...found.map((p) => Math.max(Math.abs(p.m[0] - cx), (Math.abs(p.m[1] - cy) * W) / H)));
  // Which editions, from the sheets over the middle of the view.
  const middle = await sheets(boxAround(cx, cy, 2000 * stretch));
  const wanted = [...new Set((spec.years?.length ? spec.years : [spec.year ?? null]).slice(0, 3))].sort((a, b) => (a ?? 0) - (b ?? 0));
  const picks = [];
  for (const year of wanted) {
    // After the first, the same scale when it has an edition near enough, so the maps line up in style.
    const same = picks.length ? choose(middle.filter((m) => m.scale === picks[0].scale), year) : null;
    const pick = same && year != null && Math.abs(same.year - year) <= 6 ? same : choose(middle, year);
    if (pick && !picks.some((p) => p.year === pick.year && p.scale === pick.scale)) picks.push(pick);
  }
  if (!picks.length) {
    console.log(`  Then-and-now map for scene ${spec.scene}: no old USGS map covers ${found[0].label}.`);
    return null;
  }
  picks.sort((a, b) => a.year - b.year);
  const span = Math.max(...picks.map((p) => MIN_SPAN[p.scale] * stretch), reach * 3);
  const box = boxAround(cx, cy, span);
  const inView = await sheets(box);
  const rel = `oldmap/scene-${spec.scene}`;
  const out = join(dir, rel);
  const saved = existsSync(join(out, "oldmap.json")) ? JSON.parse(readFileSync(join(out, "oldmap.json"), "utf8")) : null;
  const common = { bbox: box.join(","), bboxSR: "3857", imageSR: "3857", size: `${W},${H}`, format: "jpg" };
  mkdirSync(out, { recursive: true });
  const steps = [];
  for (const [i, pick] of picks.entries()) {
    // Every sheet in the view shows its edition nearest this one's year, so the
    // label gives the range of years actually on screen.
    const shown = new Map();
    for (const s of inView.filter((s) => s.scale === pick.scale)) {
      const best = shown.get(s.name);
      if (best == null || Math.abs(s.year - pick.year) < Math.abs(best - pick.year)) shown.set(s.name, s.year);
    }
    const years = [...shown.values(), pick.year];
    const [first, last] = [Math.min(...years), Math.max(...years)];
    const label = first === last ? String(first) : `${first}–${String(last).slice(-2)}`;
    const file = `then-${i + 1}.jpg`;
    const key = `${box.join(",")}|${pick.scale}|${pick.year}`;
    if (saved?.steps?.[i]?.key !== key || !existsSync(join(out, file))) {
      console.log(`  Then-and-now map for scene ${spec.scene}: the ${label} USGS map (1:${pick.scale.toLocaleString("en-US")})...`);
      const mosaicRule = JSON.stringify({ mosaicMethod: "esriMosaicAttribute", sortField: "DateCurrent", sortValue: String(pick.year), ascending: true, where: `Map_Scale = ${pick.scale}` });
      await saveImage(`${TOPO}/exportImage`, { ...common, mosaicRule }, join(out, file), "historical map");
    }
    steps.push({ key, year: label, src: `${rel}/${file}`, credit: `Map: USGS Historical Topographic Map Collection (${label}), via Esri` });
  }
  if (saved?.nowKey !== box.join(",") || !existsSync(join(out, "now.jpg"))) {
    console.log(`  Then-and-now map for scene ${spec.scene}: today's imagery...`);
    await saveImage(IMAGERY, common, join(out, "now.jpg"), "USGS imagery");
  }
  writeFileSync(join(out, "oldmap.json"), JSON.stringify({ steps: steps.map(({ key, year }) => ({ key, year })), nowKey: box.join(",") }, null, 2) + "\n");
  return {
    style: "then",
    title: spec.title ?? null,
    steps: steps.map(({ year, src, credit }) => ({ year, src, credit })),
    now: `${rel}/now.jpg`,
    nowCredit: "Imagery: USDA, USGS The National Map",
    points: found.map((p) => ({
      label: p.label,
      tone: p.tone,
      fx: Math.round(((p.m[0] - box[0]) / (box[2] - box[0])) * 1e4) / 1e4,
      fy: Math.round(((box[3] - p.m[1]) / (box[3] - box[1])) * 1e4) / 1e4,
    })),
  };
}
