// A video's own library of real photos, for photo sets and image scenes
// (src/footage.mjs offers them alongside Wikimedia Commons): the photos of real
// people and events that free stock libraries don't have. Reads
// media/<slug>/photos/sources.json, a list written by hand (or by Claude, from
// research the owner has approved), and writes photos/library.json. Three kinds:
//
//   photo     a free-licensed image to download: a Wikimedia Commons file, a
//             public-domain government portrait, a company press-kit headshot.
//             { id, kind, url, shows, person?, source, author, license, pageURL }
//   clipping  a news article's headline and photo, captured with the outlet's
//             page around it (src/website.mjs), credited to the outlet on screen.
//             { id, kind, url, shows, person?, source }
//   still     a frame from an official meeting recording already in
//             recordings/ (src/clips.mjs cuts the clips with sound).
//             { id, kind, recording, at: "1:23:45", shows, person?, source }
//
//   npm run library -- walmart            add what's new in sources.json
//   npm run library -- walmart --redo=a,b   fetch entries a and b again
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { agentFor } from "./commons.mjs";
import { findVideo } from "./notion.mjs";
import { videoDir } from "./paths.mjs";
import { captureClipping } from "./website.mjs";

const args = process.argv.slice(2);
const redo = new Set((args.find((a) => a.startsWith("--redo="))?.slice(7) ?? "").split(",").filter(Boolean));
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;

const sizeOf = (file) => execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" }).trim().split(",").map(Number);
const seconds = (at) => String(at).split(":").reduce((sum, part) => sum * 60 + Number(part), 0);

// What a viewer sees in the corner: a free license's credit, or where a clipping
// or still comes from.
function creditFor(e) {
  if (e.credit !== undefined) return e.credit;
  if (e.kind === "clipping") return `Source: ${e.source}`;
  if (e.kind === "still") return `Video: ${e.source}`;
  return e.license && !/^(public domain|cc0)/i.test(e.license) ? `Photo: ${(e.author ?? e.source).slice(0, 60)} · ${e.license}` : null;
}

async function fetchOne(dir, e) {
  if (e.kind === "photo") {
    const ext = (extname(new URL(e.url).pathname) || ".jpg").toLowerCase();
    const file = `photos/${e.id}${ext}`;
    const res = await fetch(e.url, { headers: { "User-Agent": agentFor(e.url) } });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    writeFileSync(join(dir, file), Buffer.from(await res.arrayBuffer()));
    const [width, height] = sizeOf(join(dir, file));
    return { file, width, height };
  }
  if (e.kind === "clipping") {
    const file = `photos/${e.id}.png`;
    const shot = await captureClipping(e.url, join(dir, file), { person: e.person ?? null, match: e.match ?? null, headline: e.headline ?? true });
    if (shot.error) return shot;
    return { file, width: shot.width, height: shot.height, caption: shot.caption };
  }
  if (e.kind === "still") {
    const recording = join(dir, e.recording);
    if (!existsSync(recording)) return { error: `${e.recording} isn't there yet` };
    const file = `photos/${e.id}.jpg`;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(seconds(e.at)), "-i", recording, "-frames:v", "1", "-q:v", "2", join(dir, file)]);
    const [width, height] = sizeOf(join(dir, file));
    return { file, width, height };
  }
  return { error: `unknown kind "${e.kind}"` };
}

async function main() {
  const video = await findVideo(query, "Approved");
  const dir = videoDir(video.slug);
  const sourcesPath = join(dir, "photos", "sources.json");
  if (!existsSync(sourcesPath)) throw new Error(`No media/${video.slug}/photos/sources.json yet: list the photos to gather there first.`);
  mkdirSync(join(dir, "photos"), { recursive: true });
  const sources = JSON.parse(readFileSync(sourcesPath, "utf8"));
  const libraryPath = join(dir, "photos", "library.json");
  const before = new Map((existsSync(libraryPath) ? JSON.parse(readFileSync(libraryPath, "utf8")) : []).map((e) => [e.id, e]));
  const library = [];
  const problems = [];
  for (const e of sources) {
    const old = before.get(e.id);
    if (old?.file && existsSync(join(dir, old.file)) && !redo.has(e.id) && JSON.stringify(old.from) === JSON.stringify(e)) {
      library.push(old);
      continue;
    }
    const got = await fetchOne(dir, e).catch((err) => ({ error: err.message.split("\n")[0] }));
    if (got.error) {
      problems.push(`${e.id}: ${got.error}`);
      continue;
    }
    // `crop: [left, top, right, bottom]`, as shares of the picture, for one that
    // needs trimming (a news photo padded with blurred copies of itself).
    if (e.crop) {
      const [l, t, r, b] = e.crop;
      // A clipping is captured at twice its size on the page.
      const k = e.kind === "clipping" ? 2 : 1;
      const x = Math.round(l * got.width * k), y = Math.round(t * got.height * k), w = Math.round((r - l) * got.width * k), h = Math.round((b - t) * got.height * k);
      const full = join(dir, got.file);
      execFileSync("ffmpeg", ["-v", "error", "-y", "-i", full, "-vf", `crop=${w}:${h}:${x}:${y}`, `${full}.crop.png`]);
      execFileSync("mv", [`${full}.crop.png`, full]);
      [got.width, got.height] = sizeOf(full).map((n) => Math.round(n / k));
    }
    const { url, recording, at, ...rest } = e;
    library.push({ ...rest, ...got, pageURL: e.pageURL ?? e.url ?? null, credit: creditFor(e), from: e });
    console.log(`  ${e.id}: ${e.kind}, ${got.width}×${got.height}`);
  }
  writeFileSync(libraryPath, `${JSON.stringify(library, null, 2)}\n`);
  console.log(`
Done: ${library.length} of ${sources.length} photos in the library.${problems.length ? `\n  Not added:\n${problems.map((p) => `    ${p}`).join("\n")}` : ""}
  Saved: media/${video.slug}/photos/library.json
  Next: npm run footage (photo sets and image scenes choose from these too)`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
