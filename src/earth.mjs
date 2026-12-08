// Earth (between footage and render): 3D flyovers of the real sites from Google
// Earth Studio, for aerial scenes of a building (a warehouse, a mall). Each keeps
// its overhead zoom with the outline (src/aerial.mjs) by default; a flyover takes
// over only where that zoom would be redundant or out of date:
//   - the video already showed the site from overhead (a return visit, or after
//     a before-and-after)
//   - the video zoomed into the site's town less than REPEAT_SECONDS before
//   - the overhead photo predates the building (Claude looks at it)
// and at most two flyovers per site: a later visit keeps its zoom and is listed,
// to get another picture.
// The move suits the moment:
//   - the video's last aerial: the camera rises away from it ("rise")
//   - a site shown before: a slow partial circle around it ("arc")
//   - otherwise: the camera flies in from high overhead, fast and then slowing as
//     it arrives, tipping to an angle at the end ("flyin")
// Every shot goes into one Earth Studio project, back to back, so one import and
// one render cover the whole video:
//
//   npm run earth -- amazon    writes media/<video>/earth-studio/flyovers.esp and
//                              earth.json, and says what to do in Earth Studio
//   (in Earth Studio: File → Import → Earth Studio Project, then Render → Video
//   (.mp4) → Submit; when it's delivered, download it into media/<video>/earth-studio/)
//   npm run earth -- amazon    again: cuts the render into one clip per scene
//   npm run earth -- amazon --flyover=1         a flyover for scene 1 whatever the
//                              checks say (a direction's opener), as a slow circle;
//                              --flyover=1:flyin or 1:rise for another move
//   npm run earth -- amazon --high=1,22         those shots fly high and steep (about
//                              800 m up, 350 m out): for a site among towers, where
//                              the usual 250 m puts the camera inside the skyline
//
// The render then uses each clip in place of that scene's zoom. Earth Studio
// watermarks its attribution ("Google Earth", plus any other imagery providers)
// onto every frame, and its terms require it to stay visible, so the clips are
// never cropped or covered. Ground heights come from the USGS elevation service
// (public domain), cached in media/.cache/elevation.json.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask } from "./claude.mjs";
import { USER_AGENT } from "./commons.mjs";
import { findVideo } from "./notion.mjs";
import { videoDir } from "./paths.mjs";

const args = process.argv.slice(2);
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;
// Shots that fly high and steep, over a downtown's towers.
const high = new Set((args.find((a) => a.startsWith("--high="))?.slice("--high=".length).split(",") ?? []).filter(Boolean).map(Number));
// Scenes the owner or the direction wants flown over, with their move.
const MOVES = ["arc", "flyin", "rise"];
const asked = new Map(
  (args.find((a) => a.startsWith("--flyover="))?.slice("--flyover=".length).split(",") ?? [])
    .filter(Boolean)
    .map((item) => {
      const [id, move = "arc"] = item.split(":");
      if (!Number.isInteger(Number(id)) || !MOVES.includes(move)) throw new Error(`--flyover takes scene numbers, each with an optional move (${MOVES.join(", ")}): got "${item}".`);
      return [Number(id), move];
    }),
);

const FPS = 30;
// Extra seconds on each shot, for a number or a key line that holds it afterwards.
const TAIL_SECONDS = 3;
// Bumped whenever the project is written differently, so a new one is made.
const PROJECT_VERSION = 2;
// A building's zoom would repeat the zoom into its town if that came this
// recently before it (seconds from the end of one to the start of the other).
const REPEAT_SECONDS = 180;
// At most this many flyovers of one site: the Chicago video flew over City Hall
// six times, and review 1 replaced two with other pictures (fixes.md, 2026-12-04).
// A later visit keeps its overhead zoom and is listed, to get another picture.
const MAX_FLYOVERS_PER_SITE = 2;
const PhotoCheck = z.object({ built: z.boolean(), seen: z.string() });
const TEMPLATE = fileURLToPath(new URL("./earth-template.json", import.meta.url));
const ELEVATION_CACHE = fileURLToPath(new URL("../media/.cache/elevation.json", import.meta.url));
const EARTH_RADIUS = 6378137;
// Earth Studio stores positions as fractions of their range.
const ALT_MIN = -500;
const ALT_MAX = 65117481;
const lonValue = (d) => (d + 180) / 360;
const latValue = (d) => (d + 90) / 180;
const altValue = (m) => (m - ALT_MIN) / (ALT_MAX - ALT_MIN);
const radians = (deg) => (deg * Math.PI) / 180;
const smooth = (t) => t * t * (3 - 2 * t);
const fromMercator = ([x, y]) => ({ lon: (x / EARTH_RADIUS) * (180 / Math.PI), lat: (2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) * (180 / Math.PI) });

// The ground's height above sea level at a point, in meters (Earth Studio's
// altitudes are above sea level).
async function groundAt(lat, lon) {
  const cache = existsSync(ELEVATION_CACHE) ? JSON.parse(readFileSync(ELEVATION_CACHE, "utf8")) : {};
  const key = `${lat.toFixed(5)},${lon.toFixed(5)}`;
  if (key in cache) return cache[key];
  const params = new URLSearchParams({ x: String(lon), y: String(lat), units: "Meters", wkid: "4326", includeDate: "false" });
  const res = await fetch(`https://epqs.nationalmap.gov/v1/json?${params}`, { headers: { "User-Agent": USER_AGENT } });
  const value = res.ok ? Number((await res.json()).value) : NaN;
  if (!Number.isFinite(value)) throw new Error(`No ground height from USGS for ${key}`);
  cache[key] = value;
  writeFileSync(ELEVATION_CACHE, `${JSON.stringify(cache, null, 2)}\n`);
  return value;
}

// The camera path for a move around a site `size` meters across: where the camera
// sits as seen from the site (bearing, degrees), how far away and how high above
// it, at the start and the end.
function pathFor(move, size, scene, steep = false) {
  // Among towers the usual camera (250 m up, 500 m out) sits inside the skyline
  // and sees only walls; a steep one looks down past them onto the site.
  const d = steep ? 350 : Math.min(1500, Math.max(500, size * 1.4));
  const h = steep ? 800 : d * 0.5;
  // Each scene comes in from its own side, mostly from the south.
  const b = 165 + ((scene * 47) % 80);
  // Flying in starts straight down from several kilometers up, with the town
  // around in view, and only leans over in the last stretch.
  if (move === "flyin") return { bearing: [b, b + 10], distance: [d * 0.05, d * 0.9], height: [h * 30, h * 1.3], ease: "out" };
  // Rising ends nearly overhead and about four times as far, so the town around shows.
  if (move === "rise") return { bearing: [b, b + 15], distance: [d, d * 0.6], height: [h, h * 8] };
  // A slow circle: about 2.5° a second.
  return { bearing: [b, b + 25], distance: [d * 1.05, d * 1.05], height: [h, h], linear: true };
}

// A keyframe every STEP frames for the camera's longitude, latitude and altitude,
// joined by straight lines, and two holding the point it looks at. Dense straight
// steps make the camera follow the path below in one unbroken move: with a few
// eased keyframes, Earth Studio slowed it almost to a stop at every one.
const STEP = 3;
function keyframes(shot, total) {
  const camera = { lon: [], lat: [], alt: [] };
  const target = { lon: [], lat: [], alt: [] };
  const { bearing, distance, height, linear, ease } = shot.path;
  const last = shot.frames - 1;
  const frames = [...Array(Math.ceil(last / STEP)).keys()].map((i) => i * STEP).concat(last);
  const time = (f) => (shot.start + f) / total;
  const how = { transitionIn: { x: 0, y: 0, type: "linear" }, transitionOut: { x: 0, y: 0, type: "linear" } };
  for (const f of frames) {
    const t = f / last;
    // A circle keeps one speed. A fly-in starts fast and slows as it arrives (to
    // a sixth of its average speed, never a dead stop). The rest ease in and out
    // a little, but start and end already moving (half speed), since the clip is
    // cut into.
    const e = linear ? t : ease === "out" ? 0.85 * (1 - (1 - t) ** 3) + 0.15 * t : (t + smooth(t)) / 2;
    const b = radians(bearing[0] + (bearing[1] - bearing[0]) * e);
    // Distance and height change geometrically, like a camera coming down.
    const d = Math.exp(Math.log(distance[0]) + (Math.log(distance[1]) - Math.log(distance[0])) * e);
    const h = Math.exp(Math.log(height[0]) + (Math.log(height[1]) - Math.log(height[0])) * e);
    const lat = shot.lat + (d * Math.cos(b)) / 111320;
    const lon = shot.lon + (d * Math.sin(b)) / (111320 * Math.cos(radians(shot.lat)));
    camera.lon.push({ time: time(f), value: lonValue(lon), ...how });
    camera.lat.push({ time: time(f), value: latValue(lat), ...how });
    camera.alt.push({ time: time(f), value: altValue(shot.ground + 15 + h), ...how });
  }
  for (const f of [0, last]) {
    target.lon.push({ time: time(f), value: lonValue(shot.lon), ...how });
    target.lat.push({ time: time(f), value: latValue(shot.lat), ...how });
    target.alt.push({ time: time(f), value: altValue(shot.ground + 15), ...how });
  }
  return { camera, target };
}

// The whole project: the template with every shot's keyframes, in order.
function project(shots, total, name) {
  const esp = JSON.parse(readFileSync(TEMPLATE, "utf8"));
  // Named after its key: Earth Studio keeps projects by name, so a second
  // "flyovers" opened the old one and rendered the old camera again.
  esp.settings.name = name;
  esp.settings.duration = total;
  esp.scenes[0].duration = total;
  esp.playbackManager.range = { start: 0, end: total };
  const all = shots.map((s) => keyframes(s, total));
  const join = (part, axis) => all.flatMap((k) => k[part][axis]);
  const [cameraGroup] = esp.scenes[0].attributes;
  const byType = (group, type) => group.attributes.find((a) => a.type === type);
  const position = byType(byType(cameraGroup, "cameraPositionGroup"), "position");
  const poi = byType(byType(cameraGroup, "cameraTargetEffect"), "poi");
  for (const [attr, part, axis] of [
    [byType(position, "longitude"), "camera", "lon"],
    [byType(position, "latitude"), "camera", "lat"],
    [byType(position, "altitude"), "camera", "alt"],
    [byType(poi, "longitudePOI"), "target", "lon"],
    [byType(poi, "latitudePOI"), "target", "lat"],
    [byType(poi, "altitudePOI"), "target", "alt"],
  ]) {
    attr.keyframes = join(part, axis);
    attr.value = { ...attr.value, relative: attr.keyframes[0].value };
  }
  return esp;
}

// Whether a site's overhead photo shows it built: the closest imagery level,
// cropped around the site's footprint (boxed in orange), goes to Claude. Answers
// are kept in media/<video>/photo-checks.json, keyed by the imagery file.
class PhotoChecks {
  constructor(dir) {
    this.dir = dir;
    this.path = join(dir, "photo-checks.json");
    this.saved = existsSync(this.path) ? JSON.parse(readFileSync(this.path, "utf8")) : {};
  }

  async isCurrent(sceneId, pick) {
    const level = pick.levels?.at(-1);
    if (!level) return true;
    const id = `${level.file}|${pick.label}`;
    if (!(id in this.saved)) {
      // Footprint in the level's pixels (the image is centered on pick.center, north up).
      const points = pick.outline?.flat() ?? [[pick.box[0], pick.box[1]], [pick.box[2], pick.box[3]]];
      const xs = points.map(([x]) => level.width / 2 + x / level.mpp);
      const ys = points.map(([, y]) => level.height / 2 - y / level.mpp);
      const [bx, by] = [Math.min(...xs), Math.min(...ys)];
      const [bw, bh] = [Math.max(...xs) - bx, Math.max(...ys) - by];
      const margin = Math.max(bw, bh) * 0.4;
      const cx = Math.max(0, Math.round(bx - margin));
      const cy = Math.max(0, Math.round(by - margin));
      const cw = Math.min(level.width - cx, Math.round(bw + 2 * margin));
      const ch = Math.min(level.height - cy, Math.round(bh + 2 * margin));
      const crop = join(tmpdir(), `photo-check-${sceneId}-${process.pid}.jpg`);
      const box = `drawbox=x=${Math.round(bx - cx)}:y=${Math.round(by - cy)}:w=${Math.round(bw)}:h=${Math.round(bh)}:color=orange@0.9:t=4`;
      execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(this.dir, level.file), "-vf", `crop=${cw}:${ch}:${cx}:${cy},${box},scale='min(1024,iw)':-2`, "-frames:v", "1", "-q:v", "3", crop]);
      const image = readFileSync(crop).toString("base64");
      rmSync(crop);
      const place = `${pick.label}${pick.sublabel ? ` in ${pick.sublabel}` : ""}`;
      const reply = await ask({
        label: `earth, photo check for scene ${sceneId}`,
        effort: "low",
        maxTokens: 2000,
        system: "You check overhead photos for a documentary video. Answer from what the photo shows.",
        user: [
          {
            type: "text",
            text: `This overhead photo (USDA NAIP, via USGS) is centered on ${place}, which stands today. The orange box marks its footprint from OpenStreetMap${pick.outline?.length ? "" : " (rough: the map has it only as a point)"}. Was the photo taken after it was built? built is true if a finished building fills most of the box, and false if the box shows empty land, construction, demolition, or whatever stood there before. seen is a few words on what the box shows.`,
          },
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
        ],
        format: betaZodOutputFormat(PhotoCheck),
      });
      this.saved[id] = PhotoCheck.parse(JSON.parse(reply));
      writeFileSync(this.path, `${JSON.stringify(this.saved, null, 2)}\n`);
      console.log(`  Photo check, scene ${sceneId} (${place}): ${this.saved[id].built ? "built" : "not built yet"}, ${this.saved[id].seen}`);
    }
    return this.saved[id].built;
  }
}

// Frames in a video file.
function frameCount(path) {
  const out = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", path], { encoding: "utf8" });
  return Number(out.trim());
}

async function main() {
  const video = await findVideo(query, "Approved");
  const dir = videoDir(video.slug);
  const read = (name) => JSON.parse(readFileSync(join(dir, name), "utf8"));
  for (const name of ["scenes.json", "footage.json", "timing.json"]) {
    if (!existsSync(join(dir, name))) throw new Error(`"${video.title}" has no ${name} yet. Run the earlier stages first.`);
  }
  const plan = read("scenes.json");
  const footage = read("footage.json");
  const timing = read("timing.json");
  const picks = new Map(footage.scenes.map((e) => [e.id, e.pick]));
  const times = new Map(timing.scenes.map((s) => [s.id, s]));

  // Aerial scenes of one building, in order. Each keeps its overhead zoom (with
  // the outline) unless the zoom would repeat what the viewer just saw, or its
  // photo is out of date.
  const aerials = plan.scenes.filter((s) => s.type === "aerial" && picks.get(s.id));
  const lastAerial = aerials.at(-1)?.id;
  const seen = new Map();
  const flown = new Map();
  const shots = [];
  const kept = [];
  const tooMany = [];
  const checks = new PhotoChecks(dir);
  for (const s of aerials) {
    const pick = picks.get(s.id);
    const site = pick.kind === "change" ? pick.label : pick.kind === "aerial" && (pick.outline?.length || pick.circle) ? pick.label : null;
    if (!site) continue;
    const key = `${site}|${pick.sublabel ?? ""}`;
    const visit = seen.get(key) ?? 0;
    seen.set(key, visit + 1);
    // A before-and-after has to stay overhead to show the change.
    if (pick.kind === "change") continue;
    const { start, end } = times.get(s.id);
    const townJustShown = aerials.some((x) => picks.get(x.id).label === pick.sublabel && times.get(x.id).end <= start && start - times.get(x.id).end <= REPEAT_SECONDS);
    const why = asked.has(s.id)
      ? "asked for (--flyover)"
      : visit > 0
        ? "shown from overhead before"
        : townJustShown
          ? `${pick.sublabel} was just shown from overhead`
          : !(await checks.isCurrent(s.id, pick))
            ? "the overhead photo predates it"
            : null;
    if (!why) {
      kept.push(s.id);
      continue;
    }
    if (!asked.has(s.id) && (flown.get(key) ?? 0) >= MAX_FLYOVERS_PER_SITE) {
      tooMany.push(`${s.id} (${site})`);
      continue;
    }
    flown.set(key, (flown.get(key) ?? 0) + 1);
    const isLast = s.id === lastAerial;
    const move = asked.get(s.id) ?? (isLast ? "rise" : visit > 0 ? "arc" : "flyin");
    const { lat, lon } = fromMercator(pick.center);
    const [x0, y0, x1, y1] = pick.box ?? [-200, -200, 200, 200];
    const size = Math.max(x1 - x0, y1 - y0) * Math.cos(radians(lat));
    const frames = Math.round(end * FPS) - Math.round(start * FPS) + TAIL_SECONDS * FPS;
    shots.push({ scene: s.id, site, sublabel: pick.sublabel ?? null, why, move, lat, lon, ground: await groundAt(lat, lon), frames, path: pathFor(move, size, s.id, high.has(s.id)) });
  }
  const missing = [...asked.keys()].filter((id) => !shots.some((x) => x.scene === id));
  if (missing.length) console.log(`No flyover for scene${missing.length > 1 ? "s" : ""} ${missing.join(", ")}: --flyover needs an aerial scene of one building, outlined or circled.`);
  if (kept.length) console.log(`Keeping the overhead zoom (current photo, nothing repeated) for scene${kept.length > 1 ? "s" : ""} ${kept.join(", ")}.`);
  if (tooMany.length) console.log(`No flyover for scene${tooMany.length > 1 ? "s" : ""} ${tooMany.join(", ")}: the site has ${MAX_FLYOVERS_PER_SITE} already, so the overhead zoom repeats there. Give each another picture of the story (a street-level photo, a document, a person), or merge it into the scene before (fix-video), or ask for it with --flyover.`);
  if (!shots.length) {
    console.log(`"${video.title}" has no aerial scenes of a building to fly over.`);
    return;
  }
  let at = 0;
  for (const s of shots) {
    s.start = at;
    at += s.frames;
  }
  const total = at;
  const outDir = join(dir, "earth-studio");
  mkdirSync(outDir, { recursive: true });
  // The version changes the key when the keyframes are written differently.
  const key = createHash("sha256").update(JSON.stringify({ version: PROJECT_VERSION, shots })).digest("hex").slice(0, 12);
  const manifestPath = join(dir, "earth.json");
  const before = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : null;
  const espPath = join(outDir, "flyovers.esp");
  if (before?.key !== key || !existsSync(espPath)) {
    writeFileSync(espPath, JSON.stringify(project(shots, total, `flyovers-${key.slice(0, 8)}`)));
    writeFileSync(manifestPath, `${JSON.stringify({ key, frames: total, shots, clips: {} }, null, 2)}\n`);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

  // A render of exactly this project, downloaded into earth-studio/, gets cut up.
  const espTime = statSync(espPath).mtimeMs;
  const render = readdirSync(outDir)
    .filter((f) => f.endsWith(".mp4") && statSync(join(outDir, f)).mtimeMs > espTime)
    .find((f) => Math.abs(frameCount(join(outDir, f)) - total) <= 2);
  if (!render) {
    const list = shots.map((s) => `    Scene ${s.scene}: ${s.move} over ${s.site}${s.sublabel ? `, ${s.sublabel}` : ""} (${(s.frames / FPS).toFixed(1)} s; ${s.why})`).join("\n");
    console.log(`Flyovers for "${video.title}": ${shots.length} shots, ${(total / FPS).toFixed(1)} s in all.
${list}
  Project: media/${video.slug}/earth-studio/flyovers.esp
  In Google Earth Studio (earth.google.com/studio): File → Import → Earth Studio Project → flyovers.esp,
  then Render → Video (.mp4) → Submit. When it's delivered, download it into
  media/${video.slug}/earth-studio/ and run npm run earth again to cut it into clips.`);
    return;
  }
  mkdirSync(join(dir, "footage"), { recursive: true });
  const clips = {};
  for (const s of shots) {
    const file = `footage/earth-${s.scene}-${key.slice(0, 8)}.mp4`;
    if (!existsSync(join(dir, file))) {
      execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(outDir, render), "-vf", `select='between(n,${s.start},${s.start + s.frames - 1})',setpts=N/${FPS}/TB`, "-an", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-r", String(FPS), join(dir, file)]);
    }
    clips[s.scene] = { file, frames: s.frames, label: s.site, sublabel: s.sublabel, move: s.move };
  }
  manifest.clips = clips;
  manifest.render = `earth-studio/${render}`;
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Flyovers for "${video.title}": cut ${render} into ${shots.length} clips (${shots.map((s) => `scene ${s.scene} ${s.move}`).join(", ")}). The render uses them in place of those zooms.`);
}

main().catch((err) => {
  console.error(`\n${err.stack ?? err.message}`);
  process.exit(1);
});
