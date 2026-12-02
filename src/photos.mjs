// Photo sets: scenes shown as several real photos edited together instead of one
// held picture (remotion/scenes/Photos.jsx). Claude decides which image and stock
// scenes become a set and what's in each: a named person with their name and
// role, two things side by side, two or three prints landing as the narration
// names them, or a few full-screen photos cutting on its beats. src/scenes.mjs
// runs this for every new plan; src/footage.mjs finds the photos.
//
//   npm run photos -- walmart            add sets to an existing scenes.json (the
//                                        old one goes to earlier/), then run
//                                        npm run footage and npm run render
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, prompt, totalSpent } from "./claude.mjs";
import { findVideo, getMarkdown, pageSection, unescapeMarkdown } from "./notion.mjs";
import { videoDir } from "./paths.mjs";

export const LAYOUTS = ["prints", "pair", "sequence", "person"];
// Fewest shots each layout needs; with fewer found, the scene shows one picture.
export const MIN_SHOTS = { prints: 2, pair: 2, sequence: 2, person: 1 };
const MAX_SHOTS = { prints: 3, pair: 2, sequence: 4, person: 1 };
const SET_TYPES = ["image", "stock"];

const Shot = z.object({
  visual: z.string().describe("What this photo shows, the way a search would find it, like 'Lansing Town Hall, Lansing, New York'"),
  person: z.string().nullable().describe("For a photo of a named person, their name exactly as the brief gives it; otherwise null"),
  role: z.string().nullable().describe("That person's role in a few words, like 'Mayor of Harwood'; otherwise null"),
  label: z.string().nullable().describe("A caption, two to four words, at most 26 characters, only when the picture alone wouldn't say what it is; otherwise null"),
  cue: z.string().nullable().describe("Two to four words copied exactly from the scene's narration where this shot comes in; null for the first shot"),
});
export const PhotoSet = z.object({ layout: z.enum(LAYOUTS), shots: z.array(Shot) });
const Sets = z.object({ sets: z.array(z.object({ scene: z.number().int().describe("The scene's number") }).extend(PhotoSet.shape)) });

// Sets for `scenes` (planned scenes, with `narration` and `estSeconds` or
// `seconds`), keyed by scene number (1-based position in `scenes`). Drops a set
// that has too few shots, too many, or a cue that isn't in its narration.
export async function planPhotos({ title, brief, scenes }) {
  const listed = scenes
    .map((s, i) => ({ s, n: i + 1 }))
    .filter(({ s }) => SET_TYPES.includes(s.type));
  if (!listed.length) return new Map();
  const list = listed
    .map(({ s, n }) => {
      const seconds = s.seconds ?? s.estSeconds;
      return `[${n}] ${s.type}, ${seconds ? `${Math.round(seconds)} seconds` : ""}${s.text ? `, key line "${s.text}"` : ""}: ${s.visual}${s.place ? ` (place: ${s.place})` : ""}\n${s.narration}`;
    })
    .join("\n\n");
  const reply = await ask({
    label: "photo details",
    system: prompt("channel"),
    user: prompt("photo-details", { title, brief, scenes: list }),
    format: betaZodOutputFormat(Sets),
  });
  const sets = new Map();
  const plainText = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
  for (const { scene, layout, shots } of Sets.parse(JSON.parse(reply)).sets) {
    const s = scenes[scene - 1];
    if (!s || !SET_TYPES.includes(s.type) || s.text) continue;
    const said = plainText(s.narration);
    const kept = shots
      .slice(0, MAX_SHOTS[layout])
      .map((shot, i) => ({ ...shot, cue: i === 0 ? null : shot.cue && said.includes(plainText(shot.cue)) ? shot.cue : null }));
    if (kept.length < MIN_SHOTS[layout]) continue;
    if (layout === "person" && !kept[0].person) continue;
    sets.set(scene, { layout, shots: kept });
  }
  return sets;
}

async function main() {
  const args = process.argv.slice(2);
  const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;
  const video = await findVideo(query, "Approved");
  const dir = videoDir(video.slug);
  const planPath = join(dir, "scenes.json");
  if (!existsSync(planPath)) throw new Error(`"${video.title}" has no scenes yet. Run npm run scenes first.`);
  const plan = JSON.parse(readFileSync(planPath, "utf8"));
  const timingPath = join(dir, "timing.json");
  const timed = existsSync(timingPath) ? new Map(JSON.parse(readFileSync(timingPath, "utf8")).scenes.map((s) => [s.id, s.end - s.start])) : new Map();
  const markdown = await getMarkdown(video.id);
  const fromPage = pageSection(markdown, "Brief");
  const brief = fromPage ? unescapeMarkdown(fromPage) : existsSync(join(dir, "brief.md")) ? readFileSync(join(dir, "brief.md"), "utf8") : "(no brief)";
  console.log(`Planning photo sets for "${video.title}"...`);
  const scenes = plan.scenes.map((s) => ({ ...s, seconds: timed.get(s.id) ?? s.estSeconds }));
  const sets = await planPhotos({ title: video.title, brief, scenes });

  // The plan before, kept next to the others.
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  copyFileSync(planPath, join(dir, "earlier", `scenes-${stamp}-before-photos.json`));
  for (const [i, s] of plan.scenes.entries()) s.photos = sets.get(i + 1) ?? null;
  writeFileSync(planPath, `${JSON.stringify(plan, null, 2)}\n`);

  const lines = [...sets.entries()].map(([n, set]) => `  Scene ${plan.scenes[n - 1].id} (${set.layout}): ${set.shots.map((s) => s.person ?? s.visual).join(" | ")}`);
  console.log(`
Done: ${sets.size} photo sets.
${lines.join("\n")}
  Claude cost: about $${totalSpent().toFixed(2)}
  Saved: media/${video.slug}/scenes.json (the plan before is in earlier/)
  Next: npm run footage (it finds the sets' photos; scenes that changed are picked again), then npm run render`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
