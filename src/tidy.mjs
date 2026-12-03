// Frees disk space once videos are on YouTube. While a video is being made, every
// version is kept; once it's published (Notion Status Published or Scheduled), the
// old cuts are only history, and their text is enough of it. Plain code, no Claude.
//
//   npm run tidy          lists what would go and how much space it frees
//   npm run tidy -- --go  moves it all to the macOS Trash (empty the Trash to
//                         get the space back; until then it can be put back)
//
// For each published video it takes:
//   - earlier full renders: the video and audio files in any earlier/ folder and
//     in the old version folders (video-N-*/), with those folders' footage/;
//   - preview renders (render/*preview*);
//   - render/public/, the hard-linked copy each render makes for Remotion;
//   - the full meeting recordings in recordings/ (the cut clips in clips/ stay).
// And, shared by every video, the small preview copies of Commons and Internet
// Archive videos in media/.cache/commons-video/ (fetched again if a later video
// needs them).
//
// It keeps the final render (render/<slug>.mp4, which package/video.mp4 links to,
// and which shorts are cut from), the package, footage, photos, narration, music,
// clips, shorts, reviews, checks, and every version's scripts, plans and timing.
// Each video gets a tidied.txt listing what went.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, lstatSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { publishedVideos } from "./notion.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const AV = /\.(mp4|mov|webm|mkv|m4a|wav|mp3|aac|video)$/i;
const gb = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;

// Every file under `path` (or `path` itself when it's a file).
function filesIn(path) {
  if (!existsSync(path)) return [];
  if (!lstatSync(path).isDirectory()) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((e) => filesIn(join(path, e.name)));
}

// Folders named `name` anywhere under `dir`.
function foldersNamed(dir, name) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .flatMap((e) => (e.name === name ? [join(dir, e.name)] : foldersNamed(join(dir, e.name), name)));
}

// What goes for one published video: [{ what, paths }], where a path is a file or
// a whole folder.
function plan(dir, slug) {
  const versions = existsSync(dir) ? readdirSync(dir).filter((d) => /^video-\d+/.test(d)).map((d) => join(dir, d)) : [];
  const avIn = (folder) => (existsSync(folder) ? readdirSync(folder).filter((f) => AV.test(f)).map((f) => join(folder, f)) : []);
  const render = join(dir, "render");
  return [
    { what: "Earlier full renders", paths: [...foldersNamed(dir, "earlier").flatMap((f) => filesIn(f).filter((p) => AV.test(p))), ...versions.flatMap(avIn)] },
    { what: "Footage copies in the old version folders", paths: versions.map((v) => join(v, "footage")).filter(existsSync) },
    { what: "Preview renders", paths: avIn(render).filter((p) => /preview/i.test(p)) },
    { what: "Render staging (render/public, hard links)", paths: [join(render, "public")].filter(existsSync) },
    { what: "Full meeting recordings (the cut clips stay)", paths: avIn(join(dir, "recordings")) },
  ]
    .map((g, _, all) => {
      // A path inside a folder that's already going is listed once, with the folder.
      const folders = all.flatMap((x) => x.paths).filter((p) => lstatSync(p).isDirectory());
      return { ...g, paths: g.paths.filter((p) => p !== join(render, `${slug}.mp4`) && !folders.some((f) => p.startsWith(`${f}/`))) };
    })
    .filter((g) => g.paths.length);
}

// The space moving `paths` frees: a hard-linked file frees nothing until every
// one of its links goes.
function freed(paths) {
  const seen = new Map();
  for (const file of paths.flatMap(filesIn)) {
    const s = lstatSync(file);
    const key = `${s.dev}:${s.ino}`;
    const e = seen.get(key) ?? { size: s.size, links: s.nlink, here: 0 };
    e.here += 1;
    seen.set(key, e);
  }
  return [...seen.values()].reduce((sum, e) => sum + (e.here >= e.links ? e.size : 0), 0);
}

// Removes folders left empty under `dir`, deepest first.
function dropEmpty(dir) {
  if (!existsSync(dir) || !lstatSync(dir).isDirectory()) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) dropEmpty(join(dir, e.name));
  if (!readdirSync(dir).filter((f) => f !== ".DS_Store").length) spawnSync("/usr/bin/trash", [dir]);
}

function toTrash(paths) {
  for (let i = 0; i < paths.length; i += 200) {
    const run = spawnSync("/usr/bin/trash", paths.slice(i, i + 200), { encoding: "utf8" });
    if (run.status !== 0) throw new Error(`Moving to the Trash failed: ${run.stderr || run.error?.message}`);
  }
}

async function main() {
  const go = process.argv.includes("--go");
  if (go && !existsSync("/usr/bin/trash")) throw new Error("This Mac has no /usr/bin/trash (macOS 15 or later), so nothing was moved.");
  const videos = (await publishedVideos()).filter((v) => v.slug && existsSync(join(MEDIA, v.slug)));
  const groups = videos.map((v) => ({ video: v, dir: join(MEDIA, v.slug), items: plan(join(MEDIA, v.slug), v.slug) }));
  const cache = join(MEDIA, ".cache", "commons-video");
  const cached = filesIn(cache).filter((p) => p.endsWith(".video"));

  let total = 0;
  console.log(go ? "Moving to the Trash:\n" : "What npm run tidy -- --go would move to the Trash:\n");
  for (const g of groups) {
    if (!g.items.length) continue;
    console.log(g.video.title);
    g.bytes = 0;
    for (const item of g.items) {
      const bytes = freed(item.paths);
      g.bytes += bytes;
      total += bytes;
      console.log(`  ${item.what.padEnd(48)} ${gb(bytes).padStart(8)}`);
    }
  }
  const cacheBytes = freed(cached);
  total += cacheBytes;
  if (cached.length) console.log(`Shared: Commons and Archive preview copies (${cached.length})`.padEnd(50) + gb(cacheBytes).padStart(9));
  if (!total && !groups.some((g) => g.items.length)) return console.log("Nothing to tidy.");
  console.log(`\nFrees ${gb(total)}. Kept: each final render, the package, footage, narration, music, clips, shorts, reviews, checks, and every version's text.`);
  if (!go) return console.log("Nothing has moved yet. Run npm run tidy -- --go to move these to the Trash.");

  for (const g of groups) {
    if (!g.items.length) continue;
    const paths = g.items.flatMap((i) => i.paths);
    toTrash(paths);
    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    appendFileSync(join(g.dir, "tidied.txt"), `${stamp}: moved to the Trash after publishing (frees ${gb(g.bytes)})\n${paths.map((p) => `  ${relative(g.dir, p)}`).join("\n")}\n`);
    for (const v of readdirSync(g.dir).filter((d) => /^video-\d+/.test(d) || d === "recordings")) dropEmpty(join(g.dir, v));
    for (const f of foldersNamed(g.dir, "earlier")) dropEmpty(f);
  }
  if (cached.length) toTrash(cached);
  console.log(`\nDone. Empty the Trash to get the ${gb(total)} back; until then any of it can be put back from the Trash.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
