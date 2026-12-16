// The Shorts under media/<slug>/shorts/, each with where it is and what's next. Read-only.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const mtime = (path) => (existsSync(path) ? statSync(path).mtimeMs : 0);

// What a Short's files say comes next: { done, who, what }, with who null once it's up.
export function nextFor(dir, slug, name) {
  const at = (f) => mtime(join(dir, f));
  const run = (f = "") => `npm run short -- ${slug} ${name}${f && ` --${f}`}`;
  if (at("youtube.json")) return { done: "on YouTube", who: null, what: null };
  if (!at("timing.json")) return { done: "script written", who: "You", what: `Read shorts/${name}/script.txt; with your OK on the script and the credits, Claude runs ${run("voice")}` };
  if (at("script.txt") > at("timing.json") + 1000) return { done: "script changed since it was voiced", who: "Claude, with your OK on credits", what: run("voice") };
  if (!at("shots.json")) return { done: "voiced", who: "Claude", what: `Write shorts/${name}/shots.json (the new-short skill), then ${run("plan")}` };
  if (!at("short.mp4")) return { done: "pictures planned", who: "Claude", what: `${run("stills")}, then ${run()}` };
  if (Math.max(at("shots.json"), at("narration.wav")) > at("short.mp4")) return { done: "changed since the render", who: "Claude", what: run() };
  if (at("package/upload.txt") < at("short.mp4")) return { done: "rendered", who: "Claude", what: `${run("check")}, then ${run("package")}` };
  return { done: "ready to upload", who: "You", what: `Watch it, upload from shorts/${name}/package/, then send Claude the link` };
}

/** Every Short of one video: [{ slug, name, dir, id, next }]. */
export function shortsOf(slug, media = MEDIA) {
  const folder = join(media, slug, "shorts");
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(folder, e.name, "script.txt")))
    .map((e) => {
      const dir = join(folder, e.name);
      const up = join(dir, "youtube.json");
      return { slug, name: e.name, dir, id: existsSync(up) ? JSON.parse(readFileSync(up, "utf8")).id : null, next: nextFor(dir, slug, e.name) };
    });
}

/** Every video's Shorts. */
export const allShorts = (media = MEDIA) => readdirSync(media, { withFileTypes: true }).filter((e) => e.isDirectory()).flatMap((e) => shortsOf(e.name, media));
