// Boundaries from the Census Bureau's TIGERweb (public domain): the school
// district or the city a point sits in, with its name and outline. A story about
// who collects a site's taxes turns on these lines, which don't follow the name on
// the welcome sign. Lookups are cached in media/.cache/tiger.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb";
// The current layers, tried in order: a unified district first, then secondary
// and elementary ones; an incorporated city first, then a township or New England
// town (a county subdivision).
const LAYERS = {
  school: { service: "School", ids: [0, 1, 2] },
  city: { service: "Places_CouSub_ConCity_SubMCD", ids: [4, 1] },
};
const CACHE = join(dirname(fileURLToPath(import.meta.url)), "..", "media", ".cache", "tiger.json");

const readCache = () => (existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {});

// Census names spell out what a district is ("Fargo Public School District 1");
// a shorter one reads better on a map ("Fargo Public Schools").
export function shortName(name, layer) {
  if (layer !== "school") return name.replace(/\s+(city|town|village|township)$/i, "");
  return name
    .replace(/\s+Public School District\b.*$/i, " Public Schools")
    .replace(/\s+(Unified |Consolidated |Community |Independent |Central )?School District\b.*$/i, " Schools")
    .replace(/\s+\d+$/, "");
}

/**
 * The `layer` ("school" or "city") area containing the point, as
 * { name, geoid, rings } with rings of [lon, lat]; null if the point is in none.
 */
export async function areaAt(layer, lat, lon) {
  const spec = LAYERS[layer];
  if (!spec) throw new Error(`No boundary layer called ${layer}; there's ${Object.keys(LAYERS).join(" and ")}.`);
  const key = `${layer}|${lat.toFixed(5)},${lon.toFixed(5)}`;
  const cache = readCache();
  if (key in cache) return cache[key];
  let found = null;
  for (const id of spec.ids) {
    const params = new URLSearchParams({
      geometry: `${lon},${lat}`,
      geometryType: "esriGeometryPoint",
      inSR: "4326",
      spatialRel: "esriSpatialRelIntersects",
      outFields: "NAME,GEOID",
      returnGeometry: "true",
      outSR: "4326",
      // About 10 m: plenty for a map, and far smaller.
      maxAllowableOffset: "0.0001",
      f: "geojson",
    });
    const res = await fetch(`${BASE}/${spec.service}/MapServer/${id}/query?${params}`, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`TIGERweb answered ${res.status} for the ${layer} at ${lat}, ${lon}`);
    const feature = (await res.json()).features?.[0];
    if (!feature) continue;
    const g = feature.geometry;
    const polygons = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    found = { name: feature.properties.NAME, geoid: feature.properties.GEOID, rings: polygons.map((p) => p[0]) };
    break;
  }
  mkdirSync(dirname(CACHE), { recursive: true });
  writeFileSync(CACHE, JSON.stringify({ ...readCache(), [key]: found }));
  return found;
}
