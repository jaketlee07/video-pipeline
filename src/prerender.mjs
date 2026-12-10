// Scenes slow to draw, rendered once and then played as a clip. The 3D relief map
// (Relief.jsx) stacks about thirty masked layers in CSS 3D and takes about 2 s a
// frame, so every render of a video with one spent several minutes redrawing the
// same seconds. Each is rendered alone (the "Scene" composition in Root.jsx) to
// media/<slug>/render/prerendered/<key>.mp4, and the video plays that file in its
// place (MapScene.jsx, `map.prerendered`); transitions, tags and sounds still go on
// top as before.
//
// The key covers everything that changes the picture: the scene's props, its
// length, the look, the files it draws from (by size and time) and the remotion/
// code, so any change renders it again and nothing stale is ever shown.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { shownFor } from "../remotion/transitions.js";
import { filesIn } from "./public-dir.mjs";

const REMOTION = fileURLToPath(new URL("../remotion/", import.meta.url));

export const isSlow = (scene) => scene.kind === "map" && scene.map?.style === "relief";

let codeHash = null;
function hashOfCode() {
  if (codeHash) return codeHash;
  const hash = createHash("sha1");
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(jsx?|json|css)$/.test(entry.name)) hash.update(relative(REMOTION, path)).update(readFileSync(path));
    }
  };
  walk(REMOTION);
  codeHash = hash.digest("hex");
  return codeHash;
}

function keyOf(scene, frames, props, dir) {
  const files = [...filesIn(scene.map)].sort().map((f) => {
    const s = existsSync(join(dir, f)) ? statSync(join(dir, f)) : null;
    return [f, s?.size ?? 0, s?.mtimeMs ?? 0];
  });
  const what = { map: scene.map, frames, fps: props.fps, look: props.look ?? null, files, code: hashOfCode() };
  return createHash("sha1").update(JSON.stringify(what)).digest("hex").slice(0, 16);
}

/**
 * The cached clip for each slow scene in `scenes` (all of the video's, in order:
 * a scene's length on screen depends on the transition after it) that `wanted`
 * keeps, as id → path in the video's folder ("render/prerendered/<key>.mp4"),
 * and the ones still to render.
 */
export function prerendered(scenes, props, dir, wanted = () => true) {
  const ready = new Map();
  const missing = [];
  for (const [i, scene] of scenes.entries()) {
    if (!isSlow(scene) || !wanted(scene)) continue;
    // Exactly as long as LongForm shows it, since the scene's camera moves over its whole length.
    const frames = shownFor(scenes, i);
    const file = `render/prerendered/${keyOf(scene, frames, props, dir)}.mp4`;
    if (existsSync(join(dir, file))) ready.set(scene.id, file);
    else missing.push({ scene, frames, file });
  }
  return { ready, missing };
}

/** Renders each of `missing` (from prerendered()) with the bundle at `serveUrl`. */
export async function renderSlowScenes(missing, props, dir, serveUrl) {
  mkdirSync(join(dir, "render", "prerendered"), { recursive: true });
  for (const { scene, frames, file } of missing) {
    const inputProps = { scene: { ...scene, from: 0 }, frames, look: props.look, fps: props.fps };
    const composition = await selectComposition({ serveUrl, id: "Scene", inputProps });
    const started = Date.now();
    console.log(`  Rendering scene ${scene.id}'s ${scene.map.style} map once (${(frames / props.fps).toFixed(1)} s; later renders reuse it)...`);
    // Written beside its final name and moved there when whole, so a stopped render never leaves half a clip.
    const part = join(dir, `${file}.part.mp4`);
    await renderMedia({ composition, serveUrl, codec: "h264", crf: 12, muted: true, outputLocation: part, inputProps, timeoutInMilliseconds: 180000 });
    renameSync(part, join(dir, file));
    console.log(`  Scene ${scene.id}: done in ${Math.round((Date.now() - started) / 1000)} s.`);
  }
}
