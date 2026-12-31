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
import { thenMap } from "./oldmap.mjs";
import { sanbornMap } from "./sanborn.mjs";
import { reliefMap } from "./relief.mjs";
import { areaAt, shortName } from "./tiger.mjs";
import { workingTitle } from "./paths.mjs";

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
// A lines map shows at least this much ground across, in meters.
const LINES_MIN = 7000;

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
      places: z.array(
        z.object({
          label: z.string(),
          query: z.string(),
          state: z.string(),
          county: z.string().nullable(),
          outline: z.boolean().nullable().describe("region only: true for a state or county the narration names around the highlighted one, drawn outlined and named but not filled; otherwise null"),
        }),
      ),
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
  // But never so close that the places themselves leave the frame (Spirit's hook map
  // ended on the desert between its two airports, 2026-12-16).
  const holds = (2 * Math.max(...placed.map(reach)) * stretch * 1.12) / 1920;
  const endMpp = Math.min(startMpp * 0.95, Math.max(holds, startMpp * (span * 1.25 > SAT_MIN * stretch * 1.5 ? 0.5 : 0.78)));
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
  const outlined = new Set();
  const boxes = [];
  for (const place of spec.places) {
    const { state, county } = findRegion(place);
    if (spec.style === "region") {
      const region = county ?? state;
      if (!region) continue;
      (place.outline ? outlined : county ? counties : states).add(region.id);
      const b = planar.bounds(region);
      boxes.push(b);
      const [x, y] = planar.centroid(region);
      labels.push({ label: place.label, x, y, ...(place.outline ? {} : { across: Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1]) }) });
      continue;
    }
    // A street address or business name can be too specific: drop the leading parts
    // until the place is found ("…, US 52, Kimball, …" → "Kimball, …").
    const parts = place.query.split(",").map((p) => p.trim());
    let at = null;
    let tries = 0;
    for (; !at && parts.length - tries >= 2; tries++) at = await geocode(parts.slice(tries).join(", "));
    const xy = at && project([at.lon, at.lat]);
    if (!xy) continue;
    points.push({ label: place.label, x: xy[0], y: xy[1] });
    found.push({ label: place.label, query: place.query, lat: at.lat, lon: at.lon, state, exact: tries === 1 });
    boxes.push([xy, xy]);
    if (state) states.add(state.id);
    if (county) counties.add(county.id);
  }
  if (!boxes.length) return null;
  // A place found only as its town ("Randall Park Mall site, North Randall" as
  // "North Randall") lands right on the town's own pin, and the two labels print
  // over each other: one pin stays, with the more specific label.
  for (const q of found.filter((f) => !f.exact)) {
    const same = found.find((p) => p !== q && p.exact && Math.abs(p.lat - q.lat) < 1e-4 && Math.abs(p.lon - q.lon) < 1e-4);
    if (!same) continue;
    found.splice(found.indexOf(same), 1);
    points.splice(points.findIndex((p) => p.label === same.label), 1);
    console.log(`  Map scene ${spec.scene}: "${q.label}" was only found as ${same.label}, so it takes that pin.`);
  }
  let [x0, y0, x1, y1] = [
    Math.min(...boxes.map((b) => b[0][0])),
    Math.min(...boxes.map((b) => b[0][1])),
    Math.max(...boxes.map((b) => b[1][0])),
    Math.max(...boxes.map((b) => b[1][1])),
  ];
  // Pad around the places, and never zoom in further than MIN_BOX.
  const pad = Math.max(MIN_BOX - (x1 - x0), MIN_BOX - (y1 - y0), 0) / 2 + Math.max(x1 - x0, y1 - y0) * 0.25;
  [x0, y0, x1, y1] = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  // A highlighted place too small to see at this zoom (DC among three states) gets a ring.
  for (const l of labels) {
    if (l.across != null && l.across < (x1 - x0) * 0.025) l.ring = true;
    delete l.across;
  }
  // Labels go on the left of a pin when another pin is close on its right.
  for (const p of points) p.labelLeft = points.some((q) => q !== p && q.x > p.x && q.x - p.x < (x1 - x0) * 0.3 && Math.abs(q.y - p.y) < (y1 - y0) * 0.08);
  // `flat: true`, by hand, for a place at the edge of the US pictures: Buffalo's ended
  // in a white hole over Lake Erie and Canada (Rite Aid, 2026-12-27).
  const sat = spec.style === "pins" && !spec.flat && found.length ? await satellite(spec, found, dir) : null;
  return { style: spec.style, near: spec.near === true, points, labels, states: [...states], counties: [...counties], outlined: [...outlined], box: [x0, y0, x1, y1], sat };
}

// A chain closing (remotion/scenes/ClosingMap.jsx), written into scenes.json by hand:
// { style: "closing", dots: "store-dots.json" (a list of [lon, lat] in the video's
// folder), stay: [{ label, lat, lon, note }], title, source, credit, relight,
// fadeCue, outCue }, and optionally stamp: { text, cue } slammed on the empty middle
// and ask: { lat, lon, cue }, a question mark over the dark dot nearest there. Only from a real list of the stores, with its date in the title.
export async function closingMap(spec, dir) {
  const xy = (lon, lat) => project([lon, lat])?.map((n) => Math.round(n * 10) / 10);
  const dots = JSON.parse(readFileSync(join(dir, spec.dots), "utf8")).map(([lon, lat]) => xy(lon, lat)).filter(Boolean);
  if (!dots.length) return null;
  const stay = (spec.stay ?? []).map((s) => { const [x, y] = xy(s.lon, s.lat); return { label: s.label, note: s.note ?? null, x, y }; });
  const near = spec.ask ? xy(spec.ask.lon, spec.ask.lat) : null;
  const ask = near ? dots.reduce((a, b) => (Math.hypot(b[0] - near[0], b[1] - near[1]) < Math.hypot(a[0] - near[0], a[1] - near[1]) ? b : a)) : null;
  return { style: "closing", dots, stay, title: spec.title, source: spec.source ?? null, relight: Boolean(spec.relight), stamp: spec.stamp?.text ?? null, ask };
}

// A US map with a dot for every place in a set (every local vote on one question,
// say), coloured by how it went: { dots, counts }. Places come from the scene's
// own `map` (planned from the brief), with coordinates or a place to look up.
//
// A ratings map (`kind: "ratings"`) is the same map for a set of places that each
// carry a credit rating (`rating`, like "AA+"): the dots are coloured by rating
// group (AAA, AA, A, BBB…), counted by group, and the odd one out is the place
// marked `odd`. `source` names where the ratings come from, shown under the count.
export async function tallyMap(spec) {
  const ratings = spec.kind === "ratings";
  const dots = [];
  for (const p of spec.places) {
    const at = p.lat != null && p.lon != null ? p : await geocode(p.query ?? `${p.label}, ${p.state}`);
    const xy = at && project([at.lon, at.lat]);
    if (!xy) {
      console.log(`  Tally map: couldn't place ${p.label}, ${p.state}; it's counted but not drawn.`);
      continue;
    }
    const rated = ratings ? { rating: p.rating, group: ratingGroup(p.rating), odd: Boolean(p.odd) } : {};
    dots.push({ label: p.label, state: p.state, result: p.result ?? null, ...rated, x: Math.round(xy[0] * 10) / 10, y: Math.round(xy[1] * 10) / 10 });
  }
  if (ratings) {
    const groups = [...new Set(dots.map((d) => d.group))].sort((a, b) => RATING_GROUPS.indexOf(a) - RATING_GROUPS.indexOf(b));
    const counts = Object.fromEntries(groups.map((g) => [g, dots.filter((d) => d.group === g).length]));
    return { style: "tally", kind: "ratings", dots, counts, total: spec.places.length, title: spec.title ?? null, source: spec.source ?? null, replay: false, countAs: null };
  }
  // Places that share a point (several measures in one town) sit in a small ring
  // around it, so each shows.
  const groups = new Map();
  for (const d of dots) groups.set(`${d.x},${d.y}`, [...(groups.get(`${d.x},${d.y}`) ?? []), d]);
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.forEach((d, i) => {
      const a = (2 * Math.PI * i) / group.length;
      d.x = Math.round((d.x + 4.5 * Math.cos(a)) * 10) / 10;
      d.y = Math.round((d.y + 4.5 * Math.sin(a)) * 10) / 10;
    });
  }
  const counts = { against: 0, for: 0, pending: 0 };
  for (const p of spec.places) counts[p.result] = (counts[p.result] ?? 0) + 1;
  // A tally map that comes back (it has a cue for the others, none for the
  // count) starts with every dot already there.
  const replay = Boolean(spec.replay ?? (spec.restCue && !spec.countCue));
  return { style: "tally", dots, counts, total: spec.places.length, title: spec.title ?? null, replay, countAs: spec.countAs ?? null, legend: spec.legend ?? null };
}

// Credit rating groups, best first: "AA+" and "AA-" are both AA. Moody's style
// ("Aa2", "Baa3") is read the same way.
const RATING_GROUPS = ["AAA", "AA", "A", "BBB", "BB", "B"];
function ratingGroup(rating) {
  const moodys = { Aaa: "AAA", Aa: "AA", A: "A", Baa: "BBB", Ba: "BB", B: "B" };
  const letters = String(rating ?? "").replace(/[^A-Za-z]/g, "");
  return moodys[letters] ?? letters.toUpperCase();
}

// Is a point inside a ring (both in the same units)?
function inside([x, y], ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// A ring cut to a box [x0, y0, x1, y1] (Sutherland–Hodgman). A whole school
// district drawn on the tilted map runs tens of thousands of pixels off screen,
// which is more than the browser will paint, and everything over it goes missing.
function clipRing(ring, [x0, y0, x1, y1]) {
  const edges = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  let out = ring;
  for (const [keep, cross] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const [a, b] = [input[(i + input.length - 1) % input.length], input[i]];
      if (keep(b)) {
        if (!keep(a)) out.push(cross(a, b));
        out.push(b);
      } else if (keep(a)) out.push(cross(a, b));
    }
    if (!out.length) return [];
  }
  return out.map(([x, y]) => [Math.round(x), Math.round(y)]);
}

// The lines that decide who collects a site's taxes: a tilted satellite view
// around a few points (a site, a school), with the school districts or city
// limits they sit in drawn from the Census Bureau's boundaries (src/tiger.mjs),
// each named, the one that matters in the accent colour. Points can carry a note
// ("$0").
async function linesMap(spec, dir) {
  const points = [];
  for (const p of spec.points ?? []) {
    const at = p.lat != null && p.lon != null ? p : await geocode(p.query ?? p.label);
    if (at) points.push({ ...p, lat: at.lat, lon: at.lon, m: mercator(at.lon, at.lat) });
    else console.log(`  Lines map for scene ${spec.scene}: couldn't find ${p.label}.`);
  }
  if (!points.length) return null;
  const center = [points.reduce((s, p) => s + p.m[0], 0) / points.length, points.reduce((s, p) => s + p.m[1], 0) / points.length];
  const lat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const stretch = 1 / Math.cos((lat * Math.PI) / 180);
  // Wide enough for the points with room around them, and never closer than
  // LINES_MIN across, so the lines are seen in their neighbourhood.
  const spread = Math.max(...points.map((p) => Math.max(Math.abs(p.m[0] - center[0]), (Math.abs(p.m[1] - center[1]) * 16) / 9)));
  const across = Math.max(LINES_MIN * stretch, spread * 2 * 2.4);
  const startMpp = across / 1920;
  const endMpp = startMpp * 0.8;
  const levels = await fetchLevels(dir, `map${spec.scene}`, { center, startMpp: startMpp * 2.6, endMpp });
  const rel = ([x, y]) => [Math.round(x - center[0]), Math.round(y - center[1])];
  const areas = [];
  for (const a of spec.areas ?? []) {
    const point = points.find((p) => p.label === a.at) ?? points[0];
    const found = await areaAt(a.layer, point.lat, point.lon).catch((err) => {
      console.log(`  Lines map for scene ${spec.scene}: no ${a.layer} boundary at ${point.label} (${err.message}).`);
      return null;
    });
    if (!found || areas.some((x) => x.geoid === found.geoid)) continue;
    // Cut to the widest picture's ground, which is all the camera ever sees.
    const [bw, bh] = [(levels[0].mpp * levels[0].width) / 2, (levels[0].mpp * levels[0].height) / 2];
    const rings = found.rings.map((ring) => clipRing(ring.map(([lo, la]) => rel(mercator(lo, la))), [-bw, -bh, bw, bh])).filter((r) => r.length >= 3);
    // The name goes inside the area, as near the middle of the view as it can
    // (the camera closes in, so the edges leave the frame), clear of the pins and
    // of the names already placed.
    const [hw, hh] = [startMpp * 560, startMpp * 300];
    const spots = [];
    for (let i = 0; i <= 14; i++) for (let j = 0; j <= 8; j++) spots.push([-hw + (2 * hw * i) / 14, -hh + (2 * hh * j) / 8]);
    const pinsRel = points.map((p) => rel(p.m));
    const clear = (s, gap) =>
      pinsRel.every((q) => Math.hypot(q[0] - s[0], (q[1] - s[1]) * 1.6) > startMpp * gap) &&
      areas.every((o) => !o.labelAt || Math.abs(o.labelAt.x - s[0]) > startMpp * 540 || Math.abs(o.labelAt.y - s[1]) > startMpp * 90);
    const within = spots.filter((s) => rings.some((r) => inside(s, r)));
    const ok = [330, 160].map((gap) => within.filter((s) => clear(s, gap))).find((list) => list.length) ?? [];
    const labelAt = ok.length ? ok.reduce((best, p) => (Math.hypot(...p) < Math.hypot(...best) ? p : best)) : null;
    areas.push({ geoid: found.geoid, label: a.label ?? shortName(found.name, a.layer), tone: a.tone ?? "plain", rings, labelAt: labelAt ? { x: labelAt[0], y: labelAt[1] } : null });
  }
  // A point that only marks which area to draw (one named like its area, such as
  // "Fargo") isn't pinned too: the area's name says it.
  const pins = points.filter((p) => !areas.some((a) => a.label.toLowerCase() === p.label.toLowerCase())).map((p) => {
    const [x, y] = rel(p.m);
    return { label: p.label, note: p.note ?? null, tone: p.tone ?? "accent", x, y };
  });
  for (const pin of pins) pin.labelLeft = pins.some((q) => q !== pin && q.x > pin.x && q.x - pin.x < startMpp * 700 && Math.abs(q.y - pin.y) < startMpp * 200);
  const state = STATES.find((s) => s.properties.name.toLowerCase() === (spec.state ?? "").toLowerCase()) ?? null;
  return {
    style: "lines",
    sat: {
      kind: "aerial",
      move: "map",
      label: null,
      credit: "Imagery: USGS The National Map · Boundaries: US Census Bureau",
      center,
      startMpp,
      endMpp,
      levels: levels.map((l) => ({ src: l.file, mpp: l.mpp, width: l.width, height: l.height })),
      outline: [],
      areas,
      pins,
      context: [],
      inset: state ? { state: state.id, name: state.properties.name, x: project([points[0].lon, points[0].lat])[0], y: project([points[0].lon, points[0].lat])[1], box: planar.bounds(state), side: "right" } : null,
    },
    points: [],
    labels: [],
    states: [],
    counties: [],
  };
}

// A bar map: a tilted map with a bar rising from each place, its height the
// place's number (BarMap.jsx). The places are looked up and projected as on a
// tally map; when they're all in one state, the map closes in on that state.
export async function barsMap(spec) {
  const bars = [];
  for (const p of spec.bars ?? []) {
    const at = p.lat != null && p.lon != null ? p : await geocode(p.query ?? `${p.label}, ${p.state}`);
    const xy = at && project([at.lon, at.lat]);
    if (!xy) {
      console.log(`  Bar map: couldn't place ${p.label}, ${p.state}; it's left off.`);
      continue;
    }
    bars.push({ label: p.label, state: p.state, value: p.value, display: p.display, tone: p.tone ?? "plain", cue: p.cue ?? null, x: Math.round(xy[0] * 10) / 10, y: Math.round(xy[1] * 10) / 10 });
  }
  if (bars.length < 2) return null;
  const states = [...new Set(bars.map((b) => b.state.toLowerCase()))];
  const state = states.length === 1 ? STATES.find((s) => s.properties.name.toLowerCase() === states[0]) : null;
  return { style: "bars", title: spec.title ?? null, region: state?.id ?? null, bars };
}

// Map scenes the scene planner drew up itself from the brief (a tally of places,
// the lines around a site, or bars rising from places), rather than from a place
// description.
export const DETAIL_MAPS = ["tally", "lines", "bars", "relief", "then", "sanborn", "closing"];

// Returns scene ID → { number } | { title } | { map } for the scenes passed in.
export async function prepareGraphics(video, dir, numberScenes, titleScenes, allMapScenes) {
  const detailed = allMapScenes.filter((s) => DETAIL_MAPS.includes(s.map?.style));
  // A pins, route or region map written into scenes.json by hand is drawn as it is,
  // so a fix to a map's places survives the next run (the plan below is redone
  // whenever the scenes it lists change).
  const own = allMapScenes.filter((s) => ["pins", "route", "region"].includes(s.map?.style) && s.map.places?.length);
  const mapScenes = allMapScenes.filter((s) => !detailed.includes(s) && !own.includes(s));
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
  if (!listing) plan = { key, numbers: [], titles: [], maps: [] };
  else if (plan?.key !== key) {
    console.log(`Preparing ${numberScenes.length} numbers, ${titleScenes.length} title cards and ${mapScenes.length} maps...`);
    const reply = await ask({
      label: "graphics",
      effort: "medium",
      maxTokens: 16000,
      system: prompt("channel"),
      user: prompt("graphics", { title: workingTitle(video), scenes: listing }),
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
  for (const s of own) {
    const map = await mapData({ context: [], ...s.map, scene: s.id }, dir);
    if (map) result.set(s.id, { map });
    else console.log(`  Couldn't find the places for map scene ${s.id}; it will continue the previous shot.`);
  }
  for (const s of detailed) {
    const spec = { ...s.map, scene: s.id };
    const build = { tally: () => tallyMap(spec), closing: () => closingMap(spec, dir), bars: () => barsMap(spec), relief: () => reliefMap(spec, dir), then: () => thenMap(spec, dir), sanborn: () => sanbornMap(spec, dir) }[spec.style] ?? (() => linesMap(spec, dir));
    const map = await build().catch((err) => {
      console.log(`  The ${spec.style} map for scene ${s.id} failed: ${err.message}`);
      return null;
    });
    if (map) result.set(s.id, { map });
    else console.log(`  Couldn't build the ${spec.style} map for scene ${s.id}; it will continue the previous shot.`);
  }
  return result;
}
