// Structured data for a video's number, title and map scenes. Claude splits each
// number into a headline and label, picks a style for each title card, and turns
// each map's place description into places to look up. Places are geocoded with
// OpenStreetMap's Nominatim and projected onto the same US map the render draws.
// The result is cached in media/<slug>/graphics.json.
//
// Places close enough together get a satellite map instead (`sat`): a wide,
// tilted view of their region from USGS imagery, each place's boundary outlined
// and pinned, a nearby city or two named for orientation, and the state in a
// corner with the spot marked.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import { z } from "zod";
import { fetchLevels, mercator } from "./aerial.mjs";
import { ask, prompt } from "./claude.mjs";
import { geocode } from "./geocode.mjs";
import { townOutline } from "./osm.mjs";

const us = createRequire(import.meta.url)("us-atlas/counties-albers-10m.json");
// The projection us-atlas's albers files were made with: the US on a 975×610 plane.
const project = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const planar = geoPath();
const STATES = feature(us, us.objects.states).features;
const COUNTIES = feature(us, us.objects.counties).features;
// Smallest area a map zooms to, in map units (one is about 4.5 km): enough to show
// the counties around a town.
const MIN_BOX = 28;
// A satellite map shows at least this much ground across, in meters, so a single
// town is seen in its region; places further apart than SAT_MAX get the US map.
const SAT_MIN = 40000;
const SAT_MAX = 400000;
// Nearby cities further than this from the places, across or up and down the
// frame, are left off the satellite map.
const CONTEXT_KM = 110;

const Graphics = z.object({
  numbers: z.array(
    z.object({
      scene: z.number().int(),
      headline: z.string(),
      label: z.string(),
      count: z.object({ to: z.number(), decimals: z.number().int(), prefix: z.string(), suffix: z.string() }).nullable(),
    }),
  ),
  titles: z.array(
    z.object({
      scene: z.number().int(),
      style: z.enum(["section", "statement", "quote", "question"]),
      text: z.string(),
      attribution: z.string().nullable(),
    }),
  ),
  maps: z.array(
    z.object({
      scene: z.number().int(),
      style: z.enum(["pins", "route", "region"]),
      places: z.array(z.object({ label: z.string(), query: z.string(), state: z.string(), county: z.string().nullable() })),
      context: z.array(z.object({ label: z.string(), query: z.string() })),
    }),
  ),
});

function findRegion(place) {
  const state = STATES.find((s) => s.properties.name.toLowerCase() === place.state.toLowerCase());
  const name = place.county?.replace(/\s+(county|parish|borough|census area)$/i, "").toLowerCase();
  const county = state && name ? COUNTIES.find((c) => c.id.startsWith(state.id) && c.properties.name.toLowerCase() === name) : null;
  return { state, county };
}

// The satellite map for places within SAT_MAX of each other: [{ label, query, lat,
// lon, state }] plus the plan's nearby cities. Null when they're too far apart.
async function satellite(spec, found, dir) {
  const context = [];
  for (const c of spec.context ?? []) {
    const at = await geocode(c.query);
    if (at) context.push({ label: c.label, lat: at.lat, lon: at.lon });
  }
  const lat = found.reduce((sum, p) => sum + p.lat, 0) / found.length;
  const stretch = 1 / Math.cos((lat * Math.PI) / 180);
  // Centered on the places themselves, with the nearby cities around them; a city
  // too far off to share the view is left out.
  const placed = found.map((p) => ({ ...p, m: mercator(p.lon, p.lat) }));
  const center = [placed.reduce((sum, p) => sum + p.m[0], 0) / placed.length, placed.reduce((sum, p) => sum + p.m[1], 0) / placed.length];
  // How far the frame must reach for a point, in km across: the tilted view sees
  // about 1.7 times further toward the top (north) than toward the bottom.
  const reach = (p) => {
    const north = p.m[1] - center[1];
    return Math.max(Math.abs(p.m[0] - center[0]), (Math.abs(north) * 16) / 9 / (north > 0 ? 1.7 : 1)) / stretch;
  };
  const nearby = context.map((p) => ({ ...p, m: mercator(p.lon, p.lat) })).filter((p) => reach(p) <= CONTEXT_KM * 1000);
  const all = [...placed, ...nearby];
  const span = 2 * Math.max(...all.map(reach)) * stretch;
  if (span / stretch > SAT_MAX) return null;
  const startMpp = Math.max(span * 1.25, SAT_MIN * stretch) / 1920;
  // A view made wide by its nearby cities closes in on the places as it goes.
  const endMpp = startMpp * (span * 1.25 > SAT_MIN * stretch * 1.5 ? 0.5 : 0.78);
  // Wider than the frame, so the view can tilt without showing an edge.
  const levels = await fetchLevels(dir, `map${spec.scene}`, { center, startMpp: startMpp * 2.6, endMpp });
  const rel = ([x, y]) => ({ x: Math.round(x - center[0]), y: Math.round(y - center[1]) });
  const outline = [];
  for (const place of found) {
    const rings = await townOutline(place.query).catch(() => null);
    for (const ring of rings ?? []) outline.push(ring.map(([lon, la]) => Object.values(rel(mercator(lon, la)))));
  }
  const pins = all.slice(0, found.length).map((p) => ({ label: p.label, ...rel(p.m) }));
  // Labels go on the left of a pin when another pin is close on its right.
  for (const pin of pins) pin.labelLeft = pins.some((q) => q !== pin && q.x > pin.x && q.x - pin.x < startMpp * 700 && Math.abs(q.y - pin.y) < startMpp * 160);
  const state = found[0].state;
  const [ix, iy] = project([found[0].lon, found[0].lat]) ?? [null, null];
  return {
    kind: "aerial",
    move: "map",
    label: null,
    credit: "Imagery: USGS The National Map",
    center,
    startMpp,
    endMpp,
    levels: levels.map((l) => ({ src: l.file, mpp: l.mpp, width: l.width, height: l.height })),
    outline,
    pins,
    context: all.slice(found.length).map((p) => ({ label: p.label, ...rel(p.m) })),
    // In the top corner without a city name in it: the right, unless one lies up there.
    inset: state && ix !== null ? { state: state.id, name: state.properties.name, x: ix, y: iy, box: planar.bounds(state), side: all.some((p) => p.m[0] - center[0] > startMpp * 350 && p.m[1] - center[1] > startMpp * 120) ? "left" : "right" } : null,
  };
}

// Pins, highlighted states and counties, and the box the camera zooms to.
async function mapData(spec, dir) {
  const points = [];
  const found = [];
  const labels = [];
  const states = new Set();
  const counties = new Set();
  const boxes = [];
  for (const place of spec.places) {
    const { state, county } = findRegion(place);
    if (spec.style === "region") {
      const region = county ?? state;
      if (!region) continue;
      (county ? counties : states).add(region.id);
      boxes.push(planar.bounds(region));
      const [x, y] = planar.centroid(region);
      labels.push({ label: place.label, x, y });
      continue;
    }
    // A street address or business name can be too specific: drop the leading parts
    // until the place is found ("…, US 52, Kimball, …" → "Kimball, …").
    const parts = place.query.split(",").map((p) => p.trim());
    let at = null;
    for (let i = 0; !at && parts.length - i >= 2; i++) at = await geocode(parts.slice(i).join(", "));
    const xy = at && project([at.lon, at.lat]);
    if (!xy) continue;
    points.push({ label: place.label, x: xy[0], y: xy[1] });
    found.push({ label: place.label, query: place.query, lat: at.lat, lon: at.lon, state });
    boxes.push([xy, xy]);
    if (state) states.add(state.id);
    if (county) counties.add(county.id);
  }
  if (!boxes.length) return null;
  let [x0, y0, x1, y1] = [
    Math.min(...boxes.map((b) => b[0][0])),
    Math.min(...boxes.map((b) => b[0][1])),
    Math.max(...boxes.map((b) => b[1][0])),
    Math.max(...boxes.map((b) => b[1][1])),
  ];
  // Pad around the places, and never zoom in further than MIN_BOX.
  const pad = Math.max(MIN_BOX - (x1 - x0), MIN_BOX - (y1 - y0), 0) / 2 + Math.max(x1 - x0, y1 - y0) * 0.25;
  [x0, y0, x1, y1] = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  // Labels go on the left of a pin when another pin is close on its right.
  for (const p of points) p.labelLeft = points.some((q) => q !== p && q.x > p.x && q.x - p.x < (x1 - x0) * 0.3 && Math.abs(q.y - p.y) < (y1 - y0) * 0.08);
  const sat = spec.style === "pins" && found.length ? await satellite(spec, found, dir) : null;
  return { style: spec.style, points, labels, states: [...states], counties: [...counties], box: [x0, y0, x1, y1], sat };
}

// Returns scene ID → { number } | { title } | { map } for the scenes passed in.
export async function prepareGraphics(video, dir, numberScenes, titleScenes, mapScenes) {
  // Scenes are labelled by the graphic they need: aerial scenes without a photo become maps.
  // Title scenes marked standIn are footage scenes where nothing fit.
  const describe = (s, kind) =>
    [
      `## Scene ${s.id} (${s.standIn ? "title, standing in for footage" : kind})`,
      s.text && `Text: ${s.text}`,
      s.place && `Place: ${s.place}`,
      !s.standIn && `On screen: ${s.visual}`,
      `Narration: ${s.narration}`,
    ]
      .filter(Boolean)
      .join("\n");
  const listing = [
    ...numberScenes.map((s) => describe(s, "number")),
    ...titleScenes.map((s) => describe(s, "title")),
    ...mapScenes.map((s) => describe(s, "map")),
  ].join("\n\n");
  const key = createHash("sha256").update(listing).digest("hex");
  const cachePath = join(dir, "graphics.json");
  let plan = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, "utf8")) : null;
  if (plan?.key !== key) {
    console.log(`Preparing ${numberScenes.length} numbers, ${titleScenes.length} title cards and ${mapScenes.length} maps...`);
    const reply = await ask({
      label: "graphics",
      effort: "medium",
      maxTokens: 16000,
      system: prompt("channel"),
      user: prompt("graphics", { title: video.title, scenes: listing }),
      format: betaZodOutputFormat(Graphics),
    });
    plan = { key, ...Graphics.parse(JSON.parse(reply)) };
    writeFileSync(cachePath, `${JSON.stringify(plan, null, 2)}\n`);
  }
  const result = new Map();
  for (const n of plan.numbers) result.set(n.scene, { number: n });
  for (const t of plan.titles) result.set(t.scene, { title: t });
  // Map data is rebuilt each time (lookups are cached), so it follows code changes.
  for (const spec of plan.maps) {
    const map = await mapData(spec, dir);
    if (map) result.set(spec.scene, { map });
    else console.log(`  Couldn't find the places for map scene ${spec.scene}; it will continue the previous shot.`);
  }
  return result;
}
