// Aerial zooms: for each aerial scene, the camera flies down onto the real place,
// using the US government's aerial imagery (USDA's NAIP photos, served by USGS The
// National Map; public domain). Claude names the town and, when the scene is about
// one spot in it, the site (a mall, a road, a plant); both are looked up on
// OpenStreetMap. If the site can't be found, the zoom ends on the whole town, so it
// never circles the wrong building.
//
// The render needs sharp imagery from 50 km across down to about 1 km, so each zoom
// is a few images of the same spot at halving scales, each twice the frame in both
// directions. The render swaps to the next one as the camera passes it.
//
// A place the video comes back to gets a different move each time: the first visit
// flies down onto it, the second starts close and pulls back out, and later ones
// drift in slowly from close up.
//
// The site's real footprint is outlined when the map has one (src/osm.mjs), and a
// town gets its city limits drawn as the camera passes them. A company's site the
// map doesn't know by the planner's words ("Amazon fulfillment center") is looked
// for by the company's name in the town, where the map lists its buildings
// ("Amazon LGB3"); the largest is the site, and its neighbours are outlined too.
//
// A scene whose site was built, torn down or emptied (scenes.json's `change`)
// shows the site from above the year before and the year after instead, wiping
// from one to the other (src/naip.mjs); if the site isn't on the map or wasn't
// photographed in those years, it gets the zoom.
import { createHash } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, prompt } from "./claude.mjs";
import { USER_AGENT } from "./commons.mjs";
import { geocode } from "./geocode.mjs";
import { beforeAfter } from "./naip.mjs";
import { buildingsNamed, footprintAt, siteOutline, townOutline } from "./osm.mjs";
import { workingTitle } from "./paths.mjs";

const EXPORT = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export";
const FRAME_W = 1920;
const IMAGE = [3840, 2160];
// How wide the last view is, in meters on the ground: a site fills about a third
// of it, a town most of it.
const SITE_VIEW = [1200, 4000];
const TOWN_VIEW = [3000, 12000];
// How wide the first view is.
const START_VIEW = [15000, 50000];
// A site further than this from its town is a different place with the same name.
const NEAR_KM = 25;
const EARTH_RADIUS = 6378137;
// Deep water's colour, for a sea too small to take its colour from (paintSea).
const SEA_RGB = [27, 52, 70];
// Other buildings of the same company this close to the site are outlined too.
const NEIGHBOURS_KM = 3;

const Plan = z.object({
  aerials: z.array(
    z.object({
      scene: z.number().int(),
      place: z.object({ label: z.string(), query: z.string() }),
      site: z.object({ label: z.string(), query: z.string() }).nullable(),
    }),
  ),
});

const clamp = (x, [lo, hi]) => Math.min(hi, Math.max(lo, x));
const radians = (deg) => (deg * Math.PI) / 180;
// Web Mercator, the projection the imagery is served in.
export const mercator = (lon, lat) => [radians(lon) * EARTH_RADIUS, Math.log(Math.tan(Math.PI / 4 + radians(lat) / 2)) * EARTH_RADIUS];
/**
 * What a before-and-after calls its site in each year: `label` is the new
 * building ("Amazon Fulfillment Center"), and `change` is the scene's (was,
 * gone, opened, hidden). The old place's name until its buildings are gone,
 * then "Former … site"; the new name only from the year it stood, and only once
 * the narration has said it (`hidden` keeps a reveal for later). Without the
 * years, the before side keeps `was` and the after side the new name, as before.
 * Returns { was, label }: the name until the wipe (null when it's the same) and after it.
 */
export function changeNames(label, change, before, after) {
  const { was = null, gone = null, opened = null, hidden = false } = change ?? {};
  const former = was ? `Former ${was} site` : null;
  const nameIn = (year, side) => {
    const built = opened != null ? year >= opened : side === "after";
    if (built) return hidden ? (former ?? "The site") : label;
    if (!was) return hidden ? "The site" : opened != null ? `Future ${label} site` : label;
    return gone != null && year >= gone ? former : was;
  };
  const then = nameIn(before, "before");
  const now = nameIn(after, "after");
  return { was: then === now ? null : then, label: now };
}

// Whether [lon, lat] is inside a ring of [lon, lat] points (ray casting), and the
// ring's area in square degrees (only for comparing rings).
function ringHas([x, y], ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
const ringArea = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0)) / 2;

function kmBetween(a, b) {
  const h = Math.sin(radians(b.lat - a.lat) / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// The camera: where it looks, and how many Mercator units each screen pixel covers
// at the start and the end of the zoom.
function cameraFor(hit, isSite) {
  const [south, north, west, east] = hit.box;
  const groundW = radians(east - west) * EARTH_RADIUS * Math.cos(radians(hit.lat));
  const groundH = radians(north - south) * EARTH_RADIUS;
  const fit = Math.max(groundW, (groundH * 16) / 9);
  const endM = isSite ? clamp(fit * 3, SITE_VIEW) : clamp(fit * 1.15, TOWN_VIEW);
  const startM = clamp(endM * 10, START_VIEW);
  // Mercator stretches distances by 1/cos(latitude).
  const stretch = 1 / Math.cos(radians(hit.lat));
  const center = mercator(hit.lon, hit.lat);
  const [x0, y0] = mercator(west, south);
  const [x1, y1] = mercator(east, north);
  return {
    center,
    startMpp: (startM * stretch) / FRAME_W,
    endMpp: (endM * stretch) / FRAME_W,
    // The site's outline relative to the center, for the circle drawn around it.
    box: isSite ? [x0 - center[0], y0 - center[1], x1 - center[0], y1 - center[1]] : null,
  };
}

// The camera for a later visit to the same place: "out" starts close and pulls
// back to a wider view, "close" drifts in slowly from just above the last view.
function revisit(camera, visit) {
  if (visit === 0) return { ...camera, move: "in" };
  if (visit === 1) return { ...camera, move: "out", startMpp: camera.endMpp * 0.8, endMpp: camera.endMpp * 4 };
  return { ...camera, move: "close", startMpp: camera.endMpp * 1.6, endMpp: camera.endMpp * 0.8 };
}

// Images of the same spot at halving scales, from one that fills the widest view
// to one sharp at the closest. Returns [{ file, mpp, width, height }].
export async function fetchLevels(dir, sceneId, camera) {
  const tag = createHash("sha256").update(JSON.stringify({ center: camera.center, startMpp: camera.startMpp, endMpp: camera.endMpp, box: camera.box ?? null, move: camera.move })).digest("hex").slice(0, 8);
  const [widest, closest] = [Math.max(camera.startMpp, camera.endMpp), Math.min(camera.startMpp, camera.endMpp)];
  const levels = [];
  // The sea's colour for every level, taken from the widest one's own water.
  let sea = null;
  for (let i = 0; ; i++) {
    const mpp = widest / 2 ** (i + 1);
    const file = `footage/${sceneId}-usgs-${tag}-${i}.jpg`;
    if (!existsSync(join(dir, file))) {
      const [cx, cy] = camera.center;
      const [hw, hh] = [(IMAGE[0] / 2) * mpp, (IMAGE[1] / 2) * mpp];
      const params = new URLSearchParams({
        bbox: [cx - hw, cy - hh, cx + hw, cy + hh].join(","),
        bboxSR: "3857",
        imageSR: "3857",
        size: IMAGE.join(","),
        format: "png32",
        transparent: "true",
        f: "image",
      });
      const res = await fetch(`${EXPORT}?${params}`, { headers: { "User-Agent": USER_AGENT } });
      const type = res.headers.get("content-type") ?? "";
      if (!res.ok || !type.startsWith("image/")) throw new Error(`USGS imagery for scene ${sceneId}: HTTP ${res.status} ${type}`);
      // The open sea has no imagery, and the tiles along the coast show the water
      // in different shades, so all of it is painted one even colour (src below).
      const png = join(dir, `${file}.png`);
      writeFileSync(png, Buffer.from(await res.arrayBuffer()));
      sea = await paintSea(png, join(dir, file), sea);
      rmSync(png);
    }
    levels.push({ file, mpp, width: IMAGE[0], height: IMAGE[1] });
    if (mpp <= closest) return levels;
  }
}

// Paints the sea one even colour and saves the picture as a JPEG. Where the
// imagery has no data (the open sea) there's nothing to show, and the tiles along
// the coast show the water in different shades, so it would look like a stack of
// blue blocks. The sea is the gap plus every bluish pixel joined to it (the
// coastal tiles), found by filling outward from the gap; lakes inland aren't
// joined to it and stay as they are. In a closer view with no gap, the sea is
// found from where it touches the frame's edge instead. The colour is the water's own average, taken
// once from the widest picture (`sea`, as [r, g, b]) so every level matches.
// Returns the colour, or `sea` unchanged when the picture has no gap.
async function paintSea(png, out, sea) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  const mask = new Uint8Array(n);
  const queue = new Int32Array(n);
  let [head, tail] = [0, 0];
  for (let p = 0; p < n; p++) {
    if (data[p * 4 + 3] < 128) {
      mask[p] = 255;
      queue[tail++] = p;
    }
  }
  const bluish = (p) => data[p * 4 + 3] >= 128 && data[p * 4 + 2] > data[p * 4] + 8;
  // A closer view of a coast (a wider one had a gap) may have no gap of its own,
  // but its sea still reaches the edge of the frame: start from there.
  if (!tail && sea) {
    for (let x = 0; x < w; x++) for (const p of [x, (h - 1) * w + x]) if (!mask[p] && bluish(p)) (mask[p] = 255), (queue[tail++] = p);
    for (let y = 0; y < h; y++) for (const p of [y * w, y * w + w - 1]) if (!mask[p] && bluish(p)) (mask[p] = 255), (queue[tail++] = p);
  }
  if (!tail) {
    await sharp(png).flatten({ background: SEA_RGB }).jpeg({ quality: 90 }).toFile(out);
    return sea;
  }
  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q >= 0 && q < n && !mask[q] && bluish(q)) {
        mask[q] = 255;
        queue[tail++] = q;
      }
    }
  }
  if (!sea) {
    const sum = [0, 0, 0];
    let count = 0;
    for (let p = 0; p < n; p += 5) {
      if (!mask[p] || data[p * 4 + 3] < 128) continue;
      for (let c = 0; c < 3; c++) sum[c] += data[p * 4 + c];
      count++;
    }
    sea = count > 100 ? sum.map((v) => Math.round(v / count)) : SEA_RGB;
  }
  // A soft edge, so the coast blends into the painted sea.
  // (sharp hands a one-channel picture back as three.)
  const { data: soft, info: softInfo } = await sharp(Buffer.from(mask), { raw: { width: w, height: h, channels: 1 } }).blur(6).raw().toBuffer({ resolveWithObject: true });
  const step = softInfo.channels;
  const rgb = Buffer.alloc(n * 3);
  for (let p = 0; p < n; p++) {
    const a = data[p * 4 + 3] < 128 ? 1 : soft[p * step] / 255;
    for (let c = 0; c < 3; c++) rgb[p * 3 + c] = Math.round(data[p * 4 + c] * (1 - a) + sea[c] * a);
  }
  await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 }).toFile(out);
  return sea;
}

// A town's limits often run out to sea (or across a big lake), which drawn over
// the water look like stray lines. Keeps only the stretches over land, judged from
// the widest picture: water is dark, blue and even. Returns { lines, open }:
// the rings unchanged with open false when none of it is over water, or open lines
// along the land.
export async function overLand(dir, level, rings) {
  if (!rings?.length) return { lines: rings, open: false };
  const S = 4;
  const { data, info } = await sharp(join(dir, level.file)).resize(level.width / S, level.height / S, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const lum = (x, y) => {
    const i = (y * width + x) * 3;
    return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
  };
  const water = (px, py) => {
    const [x, y] = [Math.round(px), Math.round(py)];
    if (x < 1 || y < 1 || x >= width - 1 || y >= height - 1) return false;
    const i = (y * width + x) * 3;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const around = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) around.push(lum(x + dx, y + dy));
    const mean = around.reduce((a, v) => a + v, 0) / around.length;
    const spread = Math.sqrt(around.reduce((a, v) => a + (v - mean) ** 2, 0) / around.length);
    // Clearly blue, not just dark: dark green fields and shade are dark and even too.
    return spread < 6 && mean < 90 && b > g + 5 && b > r + 10;
  };
  const toPixel = ([x, y]) => [width / 2 + x / (level.mpp * S), height / 2 - y / (level.mpp * S)];
  // Points every 150 m along each ring, so a long edge across a bay is checked too.
  const STEP = 150;
  let wet = false;
  const lines = [];
  for (const ring of rings) {
    let run = [];
    for (let k = 0; k < ring.length; k++) {
      const [a, b] = [ring[k], ring[(k + 1) % ring.length]];
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
      for (let s = 0; s < (k === ring.length - 1 ? 1 : steps); s++) {
        const p = [Math.round(a[0] + ((b[0] - a[0]) * s) / steps), Math.round(a[1] + ((b[1] - a[1]) * s) / steps)];
        if (water(...toPixel(p))) {
          wet = true;
          if (run.length > 2) lines.push(run);
          run = [];
        } else run.push(p);
      }
    }
    if (run.length > 2) lines.push(run);
  }
  return wet ? { lines, open: true } : { lines: rings, open: false };
}

// Rings of [lon, lat] as meters from the camera's center, in its Mercator units.
function relativeTo(center, rings) {
  return rings?.map((ring) => ring.map(([lon, lat]) => mercator(lon, lat)).map(([x, y]) => [Math.round(x - center[0]), Math.round(y - center[1])])) ?? null;
}

// Returns scene ID → an aerial pick for footage.json, or null where the place
// couldn't be found (that scene then looks for a photo instead).
// `prior`: aerials already picked in earlier runs, as [{ id, key }] with key
// "label|place", so a scene redone later still counts as a return visit.
export async function prepareAerials(video, dir, scenes, prior = []) {
  const result = new Map();
  if (!scenes.length) return result;
  console.log(`Planning aerial zooms for ${scenes.length} scenes...`);
  const listing = scenes
    .map((s) =>
      [
        `## Scene ${s.id}`,
        `Place: ${s.place ?? "not given"}`,
        `On screen: ${s.visual}`,
        ...(s.change ? [`Shows the site before and after: ${s.change.before} and ${s.change.after ?? "today"}`] : []),
        `Narration: ${s.narration}`,
      ].join("\n"),
    )
    .join("\n\n");
  const reply = await ask({
    label: "aerial zooms",
    effort: "medium",
    maxTokens: 8000,
    system: "You plan aerial shots for a faceless YouTube channel of case studies on how the world really works.",
    user: prompt("aerial", { title: workingTitle(video), scenes: listing }),
    format: betaZodOutputFormat(Plan),
  });
  const plans = new Map(Plan.parse(JSON.parse(reply)).aerials.map((a) => [a.scene, a]));

  console.log("Fetching aerial imagery from USGS...");
  const visits = new Map();
  for (const scene of scenes) {
    const plan = plans.get(scene.id);
    const town = plan && (await geocode(plan.place.query));
    if (!town) {
      console.log(`  Scene ${scene.id}: couldn't find "${plan?.place.query ?? scene.place}"; it will look for a photo instead.`);
      result.set(scene.id, null);
      continue;
    }
    // A site the map doesn't have yet (a campus still being built) can be pinned
    // in scenes.json by its coordinates: `site: { label, lat, lon }`. It gets a
    // circle about two blocks across (`size`, in meters, makes it tighter: 160 for
    // one store). One the map has but its name doesn't find
    // (a park closed since, a name a hotel shares) takes `site: { label, query }`,
    // its street address, and keeps its outline.
    const pinned = scene.site?.lat != null ? scene.site : null;
    if (pinned) plan.site = { label: pinned.label, query: `${pinned.lat}, ${pinned.lon}` };
    else if (scene.site?.query) plan.site = { label: scene.site.label, query: scene.site.query };
    const d = pinned?.size ? pinned.size / 2 / 111_320 : 0.003;
    const spot = pinned ? { lat: pinned.lat, lon: pinned.lon, box: [pinned.lat - d, pinned.lat + d, pinned.lon - d / Math.cos((pinned.lat * Math.PI) / 180), pinned.lon + d / Math.cos((pinned.lat * Math.PI) / 180)], kind: "pinned", name: pinned.label } : plan.site && (await geocode(plan.site.query));
    let site = spot && !/^boundary\//.test(spot.kind) && kmBetween(spot, town) <= NEAR_KM ? spot : null;
    let outlines = site && !pinned && !/^highway\//.test(site.kind) ? await siteOutline(plan.site.query) : null;
    if (plan.site && !site) {
      // A company's buildings, found by its name: the first word of the site's label.
      const company = plan.site.label.split(/\s+/)[0];
      const found = /^[A-Z][\w'&.-]{3,}$/.test(company) ? await buildingsNamed(company, plan.place.query, town, NEAR_KM) : [];
      if (found.length) {
        const [main] = found;
        // One the map has only as a point takes the outline of the building it sits
        // on; with none, a round circle about a block across.
        const footprint = main.rings.length ? null : await footprintAt(main.lat, main.lon).catch(() => null);
        const d = 0.0015;
        const box = main.rings.length ? main.box : (footprint?.box ?? [main.lat - d, main.lat + d, main.lon - d / Math.cos((main.lat * Math.PI) / 180), main.lon + d / Math.cos((main.lat * Math.PI) / 180)]);
        site = { lat: main.lat, lon: main.lon, box, kind: main.kind, name: main.name };
        outlines = [...(footprint?.rings ?? []), ...found.filter((b) => b.rings.length && kmBetween(b, main) <= NEIGHBOURS_KM).slice(0, 4).flatMap((b) => b.rings)];
        if (footprint) console.log(`  Scene ${scene.id}: the map has "${main.name}" only as a point; using the outline of the building it's on (${Math.round(footprint.area).toLocaleString("en-US")} m²).`);
        if (!outlines.length) outlines = null;
        console.log(`  Scene ${scene.id}: "${plan.site.label}" is ${found.length > 1 ? `${main.name}, the largest of ${found.length} ${company} buildings there` : main.name} on the map.`);
      }
    }
    if (plan.site && !site) console.log(`  Scene ${scene.id}: couldn't find "${plan.site.label}" on the map, so the zoom ends on ${plan.place.label}.`);
    const label = site ? plan.site.label : plan.place.label;
    const place = `${label}|${plan.place.label}`;
    const visit = (visits.get(place) ?? 0) + prior.filter((p) => p.key === place && p.id < scene.id).length;
    visits.set(place, (visits.get(place) ?? 0) + 1);
    const about = `${label}${site ? `, ${plan.place.label}` : ""}`;
    if (scene.change && site) {
      // The building's own outline, for a change shown in 3D (remotion/scenes/Build.jsx):
      // the biggest mapped ring around the site's point, else the biggest.
      // A building torn down is usually gone from today's map, so for one that sinks,
      // the map as it stood in the before year. Without an outline a sink would cut
      // a box out of the photo, so it gets the plain wipe instead.
      const build = scene.change.build ?? null;
      let rings = outlines ?? [];
      if (build === "sink" && !rings.some((r) => ringHas([site.lon, site.lat], r))) {
        const then = await footprintAt(site.lat, site.lon, 150, `${scene.change.before}-06-01T00:00:00Z`).catch(() => null);
        rings = then?.rings ?? [];
      }
      const around = rings.filter((r) => ringHas([site.lon, site.lat], r));
      const ring = build ? ([...(around.length ? around : rings)].sort((a, b) => ringArea(b) - ringArea(a))[0] ?? null) : null;
      if (build === "sink" && !ring) console.log(`  Scene ${scene.id}: no outline of what stood at ${label} in ${scene.change.before}, so it wipes instead of sinking.`);
      const shots = await beforeAfter(dir, scene.id, site, scene.change, ring).catch((err) => ({ error: err.message }));
      if (!shots.error) {
        console.log(`  Scene ${scene.id}: ${label} in ${shots.before.year} and ${shots.after.year}`);
        result.set(scene.id, {
          id: `naip-${scene.id}`,
          source: "Microsoft Planetary Computer",
          kind: "change",
          about: `Aerial photos of ${about} in ${shots.before.year} and ${shots.after.year}`,
          title: "NAIP aerial imagery",
          author: "USDA NAIP, via Microsoft Planetary Computer",
          license: "Public domain",
          pageURL: "https://planetarycomputer.microsoft.com/dataset/naip",
          // What stood there in each year: the label until the wipe (`was`) and after it.
          ...changeNames(label, scene.change, shots.before.year, shots.after.year),
          sublabel: plan.place.label,
          circle: !/^highway\//.test(site.kind),
          // Shown in 3D (remotion/scenes/Build.jsx), and where it is, for a look that prints coordinates.
          build: build === "sink" && !shots.outline ? null : build,
          latLon: [site.lat, site.lon],
          ...shots,
        });
        continue;
      }
      console.log(`  Scene ${scene.id}: no before and after of ${label}: ${shots.error}. It gets the zoom instead.`);
    } else if (scene.change) {
      console.log(`  Scene ${scene.id}: no before and after without the site on the map; it gets the zoom instead.`);
    }
    const camera = revisit(cameraFor(site ?? town, Boolean(site)), visit);
    const levels = await fetchLevels(dir, scene.id, camera);
    // A town's city limits, drawn as the camera comes down through them.
    const townLimits = site ? null : await townOutline(plan.place.query).catch(() => null);
    const limits = await overLand(dir, levels[0], relativeTo(camera.center, townLimits));
    if (limits.open) console.log(`  Scene ${scene.id}: ${plan.place.label}'s limits run over water there, so only the stretches over land are drawn.`);
    result.set(scene.id, {
      id: `usgs-${scene.id}`,
      source: "USGS The National Map",
      kind: "aerial",
      about: `Aerial imagery zooming onto ${about}`,
      title: "Aerial imagery",
      author: "USDA NAIP, via USGS The National Map",
      license: "Public domain",
      pageURL: "https://www.usgs.gov/programs/national-geospatial-program/national-map",
      label,
      sublabel: site ? plan.place.label : null,
      // Roads are long and thin: no circle around them. A site with a footprint
      // gets that outlined instead.
      circle: Boolean(site) && !/^highway\//.test(site.kind),
      outline: relativeTo(camera.center, outlines),
      limits: limits.lines,
      limitsOpen: limits.open,
      ...camera,
      levels,
    });
  }
  return result;
}
