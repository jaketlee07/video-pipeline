// A public folder for Remotion holding only what a render's saved props
// (render/props.json) use, as hard links: for re-rendering part of a finished
// video without planning anything again (src/reference-render.mjs, src/look-check.mjs).
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SFX_DIR } from "./sfx.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const FILE = /\.(mp4|mov|webm|wav|mp3|m4a|png|jpe?g|webp|gif|svg)$/i;

// Every file path the props mention.
export function filesIn(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => filesIn(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => filesIn(v, out));
  else if (typeof value === "string" && FILE.test(value)) out.add(value);
  return out;
}

// `dir` is the video's media folder; `name` names the folder under media/.cache/.
export function publicFor(dir, props, name) {
  const pub = join(MEDIA, ".cache", name);
  rmSync(pub, { recursive: true, force: true });
  mkdirSync(pub, { recursive: true });
  const link = (from, to) => {
    if (!existsSync(from)) throw new Error(`${from} is missing, so the video can't be rendered from its saved props.`);
    mkdirSync(dirname(join(pub, to)), { recursive: true });
    if (!existsSync(join(pub, to))) linkSync(from, join(pub, to));
  };
  const timing = JSON.parse(readFileSync(join(dir, "render", "timing.json"), "utf8"));
  link(join(dir, timing.audio ?? "narration.wav"), "narration.wav");
  if (props.music) link(join(dir, "music.wav"), "music.wav");
  for (const e of props.sfx ?? []) link(join(SFX_DIR, `${e.sound}.mp3`), `sfx/${e.sound}.mp3`);
  for (const file of filesIn(props.scenes)) link(join(dir, file), file);
  for (const file of filesIn(props.clips)) link(join(dir, file), file);
  return pub;
}
