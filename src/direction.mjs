// The creative director: once the script is approved and before the scenes are
// planned, one Claude call (about $0.30) decides how this video looks and sounds:
//   - its on-screen structure, its opening and one signature visual that comes back;
//   - which kinds of scene to lean on and which to use less;
//   - how its tags work, which graphics from the library suit it, and its music arc;
//   - what the last two videos did that it won't repeat;
//   - one or two tests to learn from;
//   - any new visual device worth building for it, and any new graphic (these go
//     to media/channel/graphics-proposals.md, src/graphics-proposals.mjs);
//   - which look it wears (looks/, src/looks.mjs): palette, type, photo grade,
//     labels, tags and cuts, with a runner-up to compare (npm run look).
// The narrator, the thumbnail style and the captions stay fixed as the channel's
// signature.
//
//   npm run direction -- "<title words>"           (npm run scenes runs it when there's none)
//   npm run direction -- "<title words>" --force   direct it again (the old one is kept)
//   npm run direction -- "<title words>" --dry     just print one, for any script, saving nothing
//
// Writes media/<slug>/direction.md, which the stages read (edit it freely before
// npm run scenes), and direction.json. Which stage reads what:
//   - the scene planner: Structure, Opening, Signature visual, Ending, Mix, 3D, Look and Avoid;
//   - the beats: Signature visual, Tags, Graphics, Drawn scenes, Look and Avoid;
//   - the music: Music and Avoid;
//   - the render: the look in direction.json.
// Its tests are added to media/channel/tests.md. A new device or graphic isn't
// drawn until it's built (by Claude Code, with the owner's OK); until then the
// planner uses the nearest scene type or graphic.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { catalogText, DRAWN } from "./graphics-catalog.mjs";
import { proposeGraphics } from "./graphics-proposals.mjs";
import { z } from "zod";
import { ask, prompt, totalSpent } from "./claude.mjs";
import { DEFAULT_LOOK, brandKeeps, loadLook, lookIds, lookMenu } from "./looks.mjs";
import { APPROVED, findVideo, getMarkdown, pageSection, pitchForSteps, publishedVideos, unescapeMarkdown } from "./notion.mjs";
import { keepEarlier, videoDir, workingTitle } from "./paths.mjs";
import { parseScript } from "./script.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const TESTS_PATH = join(MEDIA, "channel", "tests.md");
const READS = {
  scenes: ["Structure", "Opening", "Signature visual", "Ending", "Mix", "3D", "Drawn scenes", "Look", "Avoid"],
  beats: ["Signature visual", "Tags", "Graphics", "Drawn scenes", "Look", "Avoid"],
  music: ["Music", "Avoid"],
};

const Direction = z.object({
  structure: z.string(),
  opening: z.string(),
  signature: z.object({ name: z.string(), what: z.string(), where: z.string().describe("Where it appears, comes back and pays off") }),
  ending: z.string().describe("What the last shot shows, and why"),
  mix: z.object({ more: z.array(z.string()), less: z.array(z.string()), why: z.string() }),
  threeD: z
    .object({
      shot: z.enum(["building rising", "building sinking", "never-built frame", "relief map", "bar map", "paper trail", "none"]),
      where: z.string().describe("The part and the moment, or empty for none"),
      why: z.string().describe("Why it suits this story and its material is there, or why none does"),
    })
    .describe("The 3D shot from the catalog that suits this story, if any"),
  tags: z.string(),
  music: z.string(),
  avoid: z.array(z.string()),
  tests: z.array(z.object({ name: z.string(), change: z.string(), expect: z.string(), gradeAt: z.string().describe("48h, 7d or 28d, or several") })).describe("One or two"),
  graphics: z.string().describe("Which graphics from the library suit this story, for which moments: as many as add something; or why none"),
  drawnScenes: z
    .array(
      z.object({
        name: z.string().describe("Two to four words"),
        moment: z.string().describe("The script's words it plays over"),
        what: z.string().describe("What the figures do, step by step, each step on its own words"),
        act: z.string().describe("The library's act that fits, or 'new'"),
        size: z.enum(["small", "medium"]).describe("How big a build it is, for a new one; small for one in the library"),
      }),
    )
    .describe("Every moment worth acting out, in the script's order"),
  newDevices: z.array(z.object({ name: z.string(), what: z.string(), why: z.string(), size: z.enum(["small", "medium"]) })).describe("At most two; often none"),
  newGraphics: z
    .array(z.object({ name: z.string(), what: z.string().describe("What it draws and how it moves"), moment: z.string().describe("The script's words it's for"), why: z.string().describe("Why no graphic in the library fits"), size: z.enum(["small", "medium"]) }))
    .describe("Every one a moment needs; none when the library covers it"),
  look: z.object({ id: z.enum(lookIds()), why: z.string(), runnerUp: z.enum(lookIds()) }),
});

// The sections of a video's direction.md that `stage` reads, or a line saying there's none.
export function directionFor(slug, stage) {
  const path = join(MEDIA, slug, "direction.md");
  if (!existsSync(path)) return "No direction for this video: follow the rules above.";
  const sections = readFileSync(path, "utf8")
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [head, ...rest] = block.split("\n");
      return { name: head.trim(), body: rest.join("\n").trim() };
    });
  return sections
    .filter((s) => READS[stage].includes(s.name))
    .map((s) => `### ${s.name}\n${s.body}`)
    .join("\n\n");
}

const pct = (n, total) => `${Math.round((n / total) * 100)}%`;

// What a finished video did on screen and in sound, from its scene plan and music.
export function summary(slug, title) {
  const dir = join(MEDIA, slug);
  const read = (name) => (existsSync(join(dir, name)) ? JSON.parse(readFileSync(join(dir, name), "utf8")) : null);
  const plan = read("scenes.json");
  if (!plan) return null;
  const scenes = plan.scenes;
  const types = Object.entries(scenes.reduce((acc, s) => ({ ...acc, [s.type]: (acc[s.type] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const parts = scenes.map((s) => s.part).filter((p, i, a) => p && p !== a[i - 1]);
  const count = (test) => scenes.filter(test).length;
  const devices = [
    ["before-and-after aerials", count((s) => s.change)],
    ["compares", count((s) => s.compare)],
    ["photo sets", count((s) => s.photos)],
    ["tally maps", count((s) => /^tally map/i.test(s.visual ?? ""))],
    ["bar maps", count((s) => /^bar map/i.test(s.visual ?? ""))],
    ["relief maps", count((s) => /^relief map/i.test(s.visual ?? ""))],
    ["then-and-now maps", count((s) => /^then-and-now map/i.test(s.visual ?? ""))],
    ["paper trails", count((s) => s.document?.trail)],
    ["lines maps", count((s) => /^lines map/i.test(s.visual ?? ""))],
    ["pages wiping between dates", count((s) => s.website?.dates?.length)],
    ["key lines", count((s) => s.text && s.type !== "title" && s.type !== "number")],
    ["meeting clips", read("clips/clips.json")?.length ?? 0],
    ["graphics", (read("beats.json")?.beats ?? []).filter((b) => b.kind === "graphic").length],
  ].filter(([, n]) => n);
  const music = (read("music.json")?.moods ?? []).map((m) => m.mood).filter((m, i, a) => m !== a[i - 1]);
  const lines = [
    `### ${title}`,
    `Parts: ${parts.join(" → ")}`,
    `Scenes: ${scenes.length}; ${types.map(([t, n]) => `${t} ${pct(n, scenes.length)}`).join(", ")}`,
    `Opened on: ${scenes
      .slice(0, 4)
      .map((s) => `${s.type} (${(s.visual ?? "").slice(0, 70)})`)
      .join("; ")}`,
    `Devices: ${devices.map(([d, n]) => `${d} ${n}`).join(", ") || "none beyond the basics"}`,
    `Music: ${music.join(" → ") || "unknown"}`,
    `Look: ${read("direction.json")?.look?.id ?? DEFAULT_LOOK}`,
  ];
  if (existsSync(join(dir, "direction.md"))) lines.push(`Its direction:\n${directionFor(slug, "scenes").slice(0, 1500)}`);
  return lines.join("\n");
}

// The Look section: the pick and why.
function lookSection(pick, title) {
  const look = loadLook(pick.id);
  return `**${look.name}** (${look.id}): ${look.about} ${pick.why} Runner-up: ${loadLook(pick.runnerUp).name} (${pick.runnerUp}). Compare them: npm run look -- "${title}" --looks=${pick.id},${pick.runnerUp}`;
}

const isNew = (s) => !DRAWN[s.act.trim().toLowerCase()];

// The Drawn scenes section: every moment to act out, and which need drawing first.
export function drawnSection(list) {
  if (!list.length) return "None: every moment has its real picture.";
  const rows = list.map((s) => `- **${s.name}** (${isNew(s) ? `new, ${s.size}` : `act "${s.act}"`}), over "${s.moment}": ${s.what}`);
  const fresh = list.filter(isNew).length;
  return `${rows.join("\n")}${fresh ? `\n\n${fresh} of these ${fresh === 1 ? "is" : "are"} new. Claude Code draws them with the owner's OK, all at once, before the footage step; until then the beats leave them out.` : ""}`;
}

function markdownOf(d, title) {
  return [
    `# Direction: ${title}`,
    `> Written by the creative director (npm run direction) on ${new Date().toLocaleDateString("en-CA")}. The scene, beat and music steps read the sections below, so edit them freely before npm run scenes (the look is in direction.json). Fixed as the channel's signature, in every look: the narrator, the amber that marks what matters, the face numbers are set in, real sources on screen, the thumbnail style and the captions (brand.json).`,
    "## Structure",
    d.structure,
    "## Opening",
    d.opening,
    "## Signature visual",
    `**${d.signature.name}.** ${d.signature.what} ${d.signature.where}`,
    "## Ending",
    d.ending,
    "## Mix",
    `More: ${d.mix.more.join(", ") || "as usual"}. Less: ${d.mix.less.join(", ") || "as usual"}. ${d.mix.why}`,
    "## 3D",
    d.threeD.shot === "none" ? `None. ${d.threeD.why}` : `**A ${d.threeD.shot}**, ${d.threeD.where}. ${d.threeD.why}`,
    "## Tags",
    d.tags,
    "## Graphics",
    d.graphics,
    "## Drawn scenes",
    drawnSection(d.drawnScenes),
    "## Music",
    d.music,
    "## Look",
    lookSection(d.look, title),
    "## Avoid",
    d.avoid.map((a) => `- ${a}`).join("\n"),
    "## Tests",
    d.tests.map((t) => `- **${t.name}:** ${t.change} Expect: ${t.expect} Grade at: ${t.gradeAt}.`).join("\n"),
    "## New devices",
    d.newDevices.length
      ? `${d.newDevices.map((n) => `- **${n.name}** (${n.size}): ${n.what} Why: ${n.why}`).join("\n")}\n\nNot drawn yet. Claude Code builds one with the owner's OK before the render; until then the planner uses the nearest scene type.`
      : "None: the catalog covers it.",
    "## New graphics",
    d.newGraphics.length
      ? `${d.newGraphics.map((n) => `- **${n.name}** (${n.size}): ${n.what} For: ${n.moment}. Why: ${n.why}`).join("\n")}\n\nProposed in media/channel/graphics-proposals.md. Not drawn until the owner says yes and Claude Code builds it; until then the beats use the nearest graphic in the library.`
      : "None: the library covers it.",
  ].join("\n\n");
}

// Adds the director's tests to media/channel/tests.md, skipping any already there.
function declareTests(slug, tests) {
  const existing = existsSync(TESTS_PATH) ? readFileSync(TESTS_PATH, "utf8") : "# Tests\n";
  const added = tests.filter((t) => !existing.includes(`## ${slug} · ${t.name}`));
  if (!added.length) return 0;
  if (!existsSync(TESTS_PATH)) writeFileSync(TESTS_PATH, existing);
  const today = new Date().toLocaleDateString("en-CA");
  appendFileSync(
    TESTS_PATH,
    added.map((t) => `\n## ${slug} · ${t.name}\n- Declared: ${today}, by the creative director (direction.md)\n- Change: ${t.change}\n- Expect: ${t.expect}\n- Grade at: ${t.gradeAt}\n- Result: open\n`).join(""),
  );
  return added.length;
}

// Directs `video` (its approved script on the Notion page as `markdown`).
export async function makeDirection({ video, dir, markdown, dry = false }) {
  const paragraphs = parseScript(pageSection(markdown, "Script") ?? "");
  if (!paragraphs.length) throw new Error(`"${video.title}" has no Script on its page to direct.`);
  const script = paragraphs.reduce((out, p, i) => `${out}${p.part !== paragraphs[i - 1]?.part ? `\n### ${p.part}\n` : ""}${p.text}\n`, "").trim();
  const pitchSection = pageSection(markdown, "Pitch");
  const pitch = pitchSection ? pitchForSteps(unescapeMarkdown(pitchSection)) : "No pitch was made for this video.";
  const recent = (await publishedVideos())
    .filter((v) => v.slug !== video.slug)
    .map((v) => summary(v.slug, v.title))
    .filter(Boolean)
    .slice(0, 2);

  console.log("The creative director is deciding how this video looks and sounds...");
  const reply = await ask({
    label: "direction",
    system: prompt("channel"),
    user: prompt("direction", { title: workingTitle(video), pitch, script, recent: recent.join("\n\n") || "No earlier videos yet.", catalog: `${prompt("devices")}\n\nGraphics library (placed with the beats, over a shot or full screen)\n${catalogText()}`, looks: lookMenu(), brand: brandKeeps() }),
    format: betaZodOutputFormat(Direction),
    // 16,000 ran out on an 18-minute script (2026-12-14): thinking plus the reply.
    maxTokens: 32000,
  });
  const d = Direction.parse(JSON.parse(reply));
  if (dry) {
    console.log(`\n${markdownOf(d, video.title)}\n\n(Not saved: --dry.)`);
    return d;
  }
  for (const name of ["direction.md", "direction.json"]) keepEarlier(join(dir, name));
  writeFileSync(join(dir, "direction.json"), `${JSON.stringify({ at: new Date().toISOString(), ...d }, null, 2)}\n`);
  writeFileSync(join(dir, "direction.md"), `${markdownOf(d, video.title)}\n`);
  const declared = declareTests(video.slug, d.tests);
  const drawnNew = d.drawnScenes.filter(isNew);
  const proposed = proposeGraphics([...d.newGraphics, ...drawnNew.map((s) => ({ ...s, name: `Drawn: ${s.name}`, why: "A drawn scene no act in the library shows." }))], { from: "the creative director", video: video.title });
  console.log(`  Structure: ${d.structure}
  Signature visual: ${d.signature.name}
  3D: ${d.threeD.shot === "none" ? "none" : `a ${d.threeD.shot}, ${d.threeD.where}`}
  Drawn scenes: ${d.drawnScenes.length} (${drawnNew.length} to draw first${drawnNew.length ? `: ${drawnNew.map((s) => s.name).join("; ")}` : ""})
  Avoiding: ${d.avoid.join("; ")}
  Tests: ${d.tests.map((t) => t.name).join("; ")}${declared ? ` (added to media/channel/tests.md)` : ""}
  New devices to build: ${d.newDevices.map((n) => `${n.name} (${n.size})`).join("; ") || "none"}
  New graphics proposed: ${d.newGraphics.map((n) => `${n.name} (${n.size})`).join("; ") || "none"}${proposed.length ? " (added to media/channel/graphics-proposals.md)" : ""}
  Look: ${d.look.id} (runner-up ${d.look.runnerUp}). See both: npm run look -- "${video.title}" --looks=${d.look.id},${d.look.runnerUp}
  media/${video.slug}/direction.md`);
  return d;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const dry = args.includes("--dry");
  const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;
  const video = await findVideo(query, "Approved");
  if (!APPROVED.includes(video.status) && !force && !dry) throw new Error(`"${video.title}" is "${video.status}". The director works on an approved script; add --force to direct it anyway.`);
  const dir = videoDir(video.slug);
  if (existsSync(join(dir, "direction.md")) && !force && !dry) {
    console.log(`"${video.title}" has a direction already: media/${video.slug}/direction.md. Add --force for a new one (the old one is kept).`);
    return;
  }
  await makeDirection({ video, dir, markdown: await getMarkdown(video.id), dry });
  console.log(`  Claude cost: about $${totalSpent().toFixed(2)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
