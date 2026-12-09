// The look check: a rendered video's key moments redrawn in each look, side by
// side, so the owner can choose a look by eye before a render rather than after.
// It uses a finished render's saved props (render/props.json), so nothing is
// planned again and nothing costs credits. For a video not rendered yet, it uses
// the newest render as a stand-in: the moments are another video's, the look is
// what's being judged.
//
//   npm run look                                  the newest render, in every look
//   npm run look -- "<title words>"               that video
//   npm run look -- "<title words>" --looks=archive,survey
//
// Writes media/<slug>/look/: one still per moment and look, a sheet per look,
// and all-looks.jpg (a row for each look, a column for each moment; with
// --looks=, named for them, as archive-survey.jpg).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { loadLook, lookIds, lookProp, nameTab } from "./looks.mjs";
import { publicFor } from "./public-dir.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const ENTRY = fileURLToPath(new URL("../remotion/index.jsx", import.meta.url));
const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith("--looks="))?.slice(8).split(",").filter(Boolean);
const words = args.filter((a) => !a.startsWith("--")).join(" ").toLowerCase();

const rendered = () =>
  readdirSync(MEDIA)
    .filter((d) => existsSync(join(MEDIA, d, "render", "props.json")))
    .sort((a, b) => statSync(join(MEDIA, b, "render", "props.json")).mtimeMs - statSync(join(MEDIA, a, "render", "props.json")).mtimeMs);

function pickVideo() {
  const all = rendered();
  if (!all.length) throw new Error("No rendered video yet: the look check redraws moments from a finished render.");
  if (!words) return { slug: all[0], standIn: false };
  const match = readdirSync(MEDIA).filter((d) => words.split(/\s+/).every((w) => d.includes(w)));
  if (match.length > 1) throw new Error(`${match.length} videos match "${words}": ${match.join(", ")}.`);
  if (!match.length) throw new Error(`No video matches "${words}".`);
  if (all.includes(match[0])) return { slug: match[0], standIn: false };
  return { slug: all[0], standIn: true, for: match[0] };
}

// The moments to show: the opening, a labelled shot, a number over a shot, a
// photo, a place from above, a number scene, a chart, and a document or diagram,
// each where it's fully on screen, so every layout a look changes is seen.
export function moments(props) {
  const scenes = props.scenes.filter((s) => s.kind !== "end");
  const inside = (s, f) => s.from + Math.max(0, Math.min(s.frames - 2, Math.round(f)));
  const found = [];
  const add = (name, scene, f) => scene && !found.some((m) => m.scene === scene.id) && found.push({ name, scene: scene.id, frame: inside(scene, f) });
  add("opening", scenes[0], 45);
  const labelled = scenes.find((s) => s.beats?.some((b) => b.kind === "label"));
  add("label", labelled, (labelled?.beats.find((b) => b.kind === "label").at ?? 0) + 24);
  const tagged = scenes.find((s) => s.kind === "footage" && s.beats?.some((b) => b.kind === "tag"));
  add("number", tagged, (tagged?.beats.find((b) => b.kind === "tag").at ?? 0) + 30);
  // A photo a print layout would hold (remotion/scenes/Footage.jsx, asPrint).
  const photo = scenes.find((s) => s.kind === "footage" && s.id % 3 !== 0 && (s.media?.parallax || (s.media?.kind === "photo" && !s.media.flat)) && !s.beats?.length);
  add("photo", photo, (photo?.frames ?? 0) * 0.5);
  const place = scenes.find((s) => s.kind === "footage" && s.media?.kind === "aerial" && s.media.label && s.media.intro !== false);
  add("place", place, (place?.frames ?? 0) * 0.3);
  const figure = scenes.find((s) => s.kind === "number");
  add("figure", figure, (figure?.frames ?? 0) - 20);
  const chart = scenes.find((s) => s.kind === "chart");
  add("chart", chart, (chart?.frames ?? 0) - 20);
  const page = scenes.find((s) => s.kind === "document") ?? scenes.find((s) => s.kind === "flow");
  add(page?.kind ?? "page", page, (page?.frames ?? 0) * 0.75);
  return found;
}

async function main() {
  const pick = pickVideo();
  const dir = join(MEDIA, pick.slug);
  const props = JSON.parse(readFileSync(join(dir, "render", "props.json"), "utf8"));
  const looks = (only ?? lookIds()).map((id) => loadLook(id));
  const shots = moments(props);
  const out = join(MEDIA, pick.standIn ? pick.for : pick.slug, "look");
  mkdirSync(out, { recursive: true });
  if (pick.standIn) console.log(`"${pick.for}" isn't rendered yet, so the moments come from ${pick.slug}.`);
  console.log(`Drawing ${shots.map((m) => m.name).join(", ")} in ${looks.map((l) => l.id).join(", ")}...`);

  const publicDir = publicFor(dir, props, "look-public");
  const browser = await openBrowser("chrome");
  try {
    const serveUrl = await bundle({ entryPoint: ENTRY, publicDir });
    for (const look of looks) {
      // With the name tab at the top of the opening, as a render now has it.
      const inputProps = { ...props, look: lookProp(look), nameTab: nameTab(props.fps) };
      const composition = await selectComposition({ serveUrl, id: "LongForm", inputProps, puppeteerInstance: browser });
      for (const [i, m] of shots.entries()) {
        await renderStill({ serveUrl, composition, inputProps, frame: m.frame, output: join(out, `${look.id}-${i + 1}-${m.name}.jpg`), imageFormat: "jpeg", jpegQuality: 85, scale: 0.5, puppeteerInstance: browser });
      }
      console.log(`  ${look.name}: done`);
    }
  } finally {
    await browser.close({ silent: true });
    rmSync(publicDir, { recursive: true, force: true });
  }

  // A sheet per look (its moments in a row), then every look stacked.
  const sheet = (files, to, across) => {
    const inputs = files.flatMap((f) => ["-i", f]);
    const layout = files.map((_, i) => `${(i % across) * 960}_${Math.floor(i / across) * 540}`).join("|");
    const filter = files.length === 1 ? "[0:v]copy" : `${files.map((_, i) => `[${i}:v]`).join("")}xstack=inputs=${files.length}:layout=${layout}:fill=black`;
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", filter, "-frames:v", "1", "-q:v", "3", to]);
  };
  const file = (look, i) => join(out, `${look.id}-${i + 1}-${shots[i].name}.jpg`);
  for (const look of looks) sheet(shots.map((_, i) => file(look, i)), join(out, `${look.id}.jpg`), shots.length);
  // Every look together is all-looks.jpg; a few of them are named for the looks.
  const together = looks.length === lookIds().length ? "all-looks" : looks.map((l) => l.id).join("-");
  if (looks.length > 1) sheet(looks.flatMap((l) => shots.map((_, i) => file(l, i))), join(out, `${together}.jpg`), shots.length);
  const rel = `media/${pick.standIn ? pick.for : pick.slug}/look`;
  console.log(`
Done: ${rel}/ (${looks.length} looks × ${shots.length} moments: ${shots.map((m) => m.name).join(", ")})
  ${looks.length > 1 ? `Side by side: open ${rel}/${together}.jpg (a row each: ${looks.map((l) => l.id).join(", ")})` : `The sheet: open ${rel}/${looks[0].id}.jpg`}
  The pick goes in the video's direction.json ("look"), or render with --look=<id>.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
