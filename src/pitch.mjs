// The pitch, before a topic is picked: which ways could the video go, is the real
// material there, and can it win the click? Two Claude calls, about $1.50 in all:
//   1. the material check (web search): five angles on the idea, each a different
//      kind of video with its own real case (at most one about a town's money),
//      and for each the case, official recordings, documents, photos of the people,
//      the places and things to show, and the numbers, each rated strong, some or thin;
//   2. the angles side by side, then the package for the best one: the attention
//      patterns in the titles winning now, the best title and thumbnail as a pair,
//      then two or three alternative pairs (each a different pattern and a different
//      picture, at least one of them bold, each backed or to check first), the
//      first 15 seconds for the best pair, and a verdict (strong, possible or weak),
//      judged against the latest competitor hits (npm run competitors) and the
//      material. The owner asked for pairs, best first (2026-12-28).
//
//   npm run pitch -- "<title words>"             an Idea (or Go) row
//   npm run pitch -- "<title words>" --angle=2   the package for angle 2 instead,
//                                                from the same material (about $0.20)
//   npm run pitch -- "<title words>" --force     pitch it again from scratch
//
// The material is saved as soon as it's found, so when the package step fails, the
// same command again packages from it (about $0.30) instead of searching again.
//
// Writes media/<slug>/pitch/ (material.md, pitch.json, pitch.md; an earlier pitch
// moves to pitch/earlier/) and a "Pitch" section at the top of the row's Notion
// page. The owner reads it and marks the row Go, or doesn't. Edit the section
// freely: npm run draft hands the package (not the other angles) to the research,
// and the hook round and the package build on it.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, extractTag, prompt, totalSpent } from "./claude.mjs";
import { competitorSnapshots } from "./competitors.mjs";
import { findVideo, publishedVideos, setSection } from "./notion.mjs";
import { keepEarlier, videoDir } from "./paths.mjs";

const args = process.argv.slice(2);
const force = args.includes("--force");
const angleArg = args.find((a) => a.startsWith("--angle="));
const chosen = angleArg ? Number(angleArg.split("=")[1]) : null;
const query = args.filter((a) => !a.startsWith("--")).join(" ");

const Rating = z.enum(["strong", "some", "thin"]);
const Pitch = z.object({
  angles: z
    .array(
      z.object({
        question: z.string().describe("The question it answers, worded as a title"),
        subFormat: z.string().describe("One of the sub-formats in the channel's list"),
        case: z.string().describe("The real case it follows"),
        story: z.string().describe("Two sentences: what the viewer finds out"),
        show: z.string().describe("The strongest real thing it can show"),
        verdict: z.enum(["strong", "possible", "weak"]),
        why: z.string().describe("One sentence"),
      }),
    )
    .describe("One for each angle in the material, in its order"),
  pick: z.number().int().describe("The angle number the package is for, from 1"),
  ratings: z.object({ recordings: Rating, documents: Rating, people: Rating, places: Rating }),
  patterns: z
    .array(
      z.object({
        pattern: z.string().describe("What grabs attention, in a few words"),
        examples: z.array(z.string()).describe("One or two of the winning titles that use it, word for word"),
        why: z.string().describe("One sentence on why it pulls"),
      }),
    )
    .describe("Four to six"),
  pairs: z
    .array(
      z.object({
        title: z.string().describe("At most 70 characters, in any form"),
        pattern: z.string().describe("Which winning pattern the title uses"),
        thumbnail: z.object({
          picture: z.string().describe("What it shows, and which item of the material it comes from"),
          headline: z.string().describe("Two to four words, at most 22 characters, or empty for none"),
          accent: z.string().describe("The one headline word to color, or empty"),
          callout: z.string().describe("The number or word tag and what it is, or empty for none"),
          bold: z.string().describe("The bold devices it uses, at most two, or empty for none"),
        }),
        glance: z.string().describe("One sentence: what the viewer takes in from the pair at a glance, and what they need to click to find out"),
        why: z.string().describe("For the best pair, why it wins the click; for an alternative, when you'd pick it over the best"),
        rests: z.string().describe("The facts the title and thumbnail rest on, and where in the material they are"),
        status: z.enum(["backed", "check first"]),
      }),
    )
    .describe("The best pair first, then two or three alternatives"),
  opening: z.string().describe("The first 15 seconds for the best pair: 35 to 45 words of narration"),
  verdict: z.enum(["strong", "possible", "weak"]),
  why: z.string().describe("Two or three sentences"),
  check: z.array(z.string()).describe("What to check before Go"),
});

// Headings inside a page section stay below the section's own "## ".
const demote = (markdown) => markdown.replace(/^#{1,3}\s/gm, "#### ");

const sentence = (text) => (/[.!?)"'”]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/** A pair's thumbnail in one line: the picture, then its words and devices. */
export function thumbnailLine(t) {
  return [
    sentence(t.picture),
    t.headline?.trim() ? `Headline **${t.headline.trim()}**${t.accent?.trim() ? ` (color "${t.accent.trim()}")` : ""}.` : "No headline.",
    t.callout?.trim() ? `Callout: ${sentence(t.callout)}` : "",
    t.bold?.trim() ? `Bold: ${sentence(t.bold)}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function pairBlock(pair, label, whyLabel) {
  return [
    `**${label}"${pair.title}"** (${pair.pattern}; ${pair.status})`,
    [
      `- **Thumbnail:** ${thumbnailLine(pair.thumbnail)}`,
      `- **At a glance:** ${sentence(pair.glance)}`,
      `- **${whyLabel}:** ${sentence(pair.why)}`,
      `- **Rests on:** ${sentence(pair.rests)}`,
    ].join("\n"),
  ].join("\n\n");
}

export function pitchMarkdown(p, material) {
  const [best, ...others] = p.pairs;
  const picked = p.angles[p.pick - 1];
  return [
    `> Before Go: which way to tell it, is the real material there, and would this package win the click? The package is for angle ${p.pick}. For another angle's package: npm run pitch -- "<words>" --angle=N (about $0.20). Edit anything here; the research and the hook build on the package. Move the pair you like into Best.`,
    "### Best title and thumbnail",
    best ? pairBlock(best, "", "Why it wins") : "None.",
    "### Alternatives",
    others.length ? others.map((x, i) => pairBlock(x, `${i + 2}. `, "Pick it when")).join("\n\n") : "None.",
    `### Verdict on angle ${p.pick}${picked ? `: ${picked.question}` : ""}`,
    `**${p.verdict[0].toUpperCase()}${p.verdict.slice(1)}.** ${p.why}`,
    `**Material:** recordings ${p.ratings.recordings}, documents ${p.ratings.documents}, people ${p.ratings.people}, places and things ${p.ratings.places}.`,
    "### First 15 seconds (for the best pair)",
    best ? `"${best.title}"` : "",
    p.opening,
    "### Check before Go",
    p.check.map((c) => `- ${c}`).join("\n"),
    "### Angles",
    p.angles
      .map((a, i) => `${i + 1}. **${a.question}** (${a.subFormat}, ${a.verdict}${i + 1 === p.pick ? ", packaged above" : ""}) ${a.case}. ${a.story} Shows: ${a.show} ${a.why}`)
      .join("\n"),
    "### What's winning",
    `What grabs attention in the titles winning now. The pairs above borrow these.\n\n${p.patterns.map((x) => `- **${x.pattern}:** ${x.examples.map((e) => `"${e}"`).join(", ")}. ${x.why}`).join("\n")}`,
    "### Material found",
    demote(material),
  ]
    .filter(Boolean)
    .join("\n\n");
}

const IDEAS_DIR = fileURLToPath(new URL("../media/ideas/", import.meta.url));
const compact = (n) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);

// Titles that won clicks lately, for the pitch to study: the competitor watch's
// hits (npm run competitors) and the outliers of the last npm run ideas, ranked by
// how far they beat their own channel's usual, then the small channels whose video
// far outran their subscriber count.
export function winningTitles() {
  const seen = new Set();
  const fresh = (v) => v.title && !seen.has(v.title.toLowerCase()) && seen.add(v.title.toLowerCase());
  const snap = competitorSnapshots().at(-1)?.data;
  const runs = existsSync(IDEAS_DIR) ? readdirSync(IDEAS_DIR).filter((f) => f.endsWith(".json")) : [];
  const last = runs.map((f) => join(IDEAS_DIR, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  const outliers = last ? (JSON.parse(readFileSync(last, "utf8")).list ?? []) : [];
  const beat = [...(snap?.hits ?? []), ...outliers]
    .filter((v) => v.multiple)
    .sort((a, b) => b.multiple - a.multiple)
    .filter(fresh)
    .slice(0, 30)
    .map((v) => `- "${v.title}" (${v.channel}, ${v.multiple.toFixed(1)}× its usual, ${compact(v.views)} views)`);
  const rising = (snap?.rising ?? [])
    .filter((v) => v.subscribers)
    .sort((a, b) => b.views / b.subscribers - a.views / a.subscribers)
    .filter(fresh)
    .slice(0, 10)
    .map((v) => `- "${v.title}" (${v.channel}, ${compact(v.views)} views on ${compact(v.subscribers)} subscribers)`);
  if (!beat.length && !rising.length) return "None yet (npm run competitors, npm run ideas).";
  return [...beat, ...rising].join("\n");
}

async function main() {
  if (!query) throw new Error('Name the idea: npm run pitch -- "<title words>"');
  const video = await findVideo(query, "Idea");
  if (!["Idea", "Go"].includes(video.status) && !force) throw new Error(`"${video.title}" is "${video.status}". A pitch comes before the script; add --force to pitch it anyway.`);
  const dir = join(videoDir(video.slug), "pitch");
  if (chosen !== null) {
    if (!existsSync(join(dir, "material.md"))) throw new Error(`"${video.title}" has no pitch yet to pick an angle from. Run npm run pitch -- "<words>" first.`);
    if (!Number.isInteger(chosen) || chosen < 1) throw new Error("Give the angle as a number: --angle=2");
  } else if (existsSync(join(dir, "pitch.json")) && !force) {
    throw new Error(`"${video.title}" has a pitch already (media/${video.slug}/pitch/pitch.md). Add --angle=N for another angle's package, or --force to pitch it again from scratch; the old one is kept.`);
  }
  mkdirSync(dir, { recursive: true });
  const system = prompt("channel");
  const notes = video.notes?.trim() || "none";

  // A run whose package step failed left its material behind: package from it
  // instead of searching again (2026-12-28, after a package ran out of tokens).
  const unfinished = chosen === null && !force && existsSync(join(dir, "material.md")) && !existsSync(join(dir, "pitch.json"));
  let material;
  if (unfinished) {
    material = readFileSync(join(dir, "material.md"), "utf8").trim();
    console.log(`Pitching "${video.title}" from the material an unfinished run found (--force to search again)...\n\n2/2 The angles, then the best title and thumbnail, the alternatives and the first 15 seconds...`);
  } else if (chosen !== null) {
    material = readFileSync(join(dir, "material.md"), "utf8").trim();
    const count = (material.match(/^#{3,4}\s*Angle \d+/gm) ?? []).length;
    if (chosen > count) throw new Error(`The material has ${count || "no"} angle${count === 1 ? "" : "s"}; there's no angle ${chosen}.${count ? "" : " It was made before angles: pitch again with --force."}`);
    console.log(`Packaging angle ${chosen} of "${video.title}", from the material already found...`);
  } else {
    console.log(`Pitching "${video.title}"\n\n1/2 The material check: five angles (web search, a few minutes)...`);
    const research = await ask({
      label: "pitch-material",
      system,
      user: prompt("pitch-material", { title: video.title, subFormat: video.subFormat ?? "not set", notes }),
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 24 }],
    });
    material = extractTag(research, "material");
    // Saved now, so a failed package step can start again from it.
    for (const name of ["material.md", "pitch.json", "pitch.md"]) keepEarlier(join(dir, name));
    writeFileSync(join(dir, "material.md"), `${material}\n`);
    console.log("\n2/2 The angles, then the best title and thumbnail, the alternatives and the first 15 seconds...");
  }

  const hits = winningTitles();
  const ours = (await publishedVideos()).map((v) => `- ${v.title}`).join("\n") || "none yet";
  const reply = await ask({
    label: "pitch",
    system,
    user: prompt("pitch", {
      title: video.title,
      notes,
      material,
      hits,
      ours,
      choice:
        chosen !== null
          ? `The owner picked angle ${chosen}: write ${chosen}, and the package for it.`
          : "Pick the angle you'd make: the best package the material can show. When two are close, pick the one whose subject has more pull.",
    }),
    format: betaZodOutputFormat(Pitch),
    maxTokens: 32000,
  });
  const pitch = Pitch.parse(JSON.parse(reply));
  if (chosen !== null) pitch.pick = chosen;

  for (const name of ["pitch.json", "pitch.md"]) keepEarlier(join(dir, name));
  const markdown = pitchMarkdown(pitch, material);
  writeFileSync(join(dir, "pitch.json"), `${JSON.stringify({ at: new Date().toISOString(), title: video.title, ...pitch }, null, 2)}\n`);
  writeFileSync(join(dir, "pitch.md"), `# Pitch: ${video.title}\n\n${markdown}\n`);
  await setSection(video.id, "Pitch", markdown);

  const plain = (text) => text.replace(/\*\*/g, "");
  const pairLines = (x, n) => `  ${n}. "${x.title}"${x.status === "backed" ? "" : " (check first)"}\n     Thumbnail: ${plain(thumbnailLine(x.thumbnail))}`;
  const [best, ...others] = pitch.pairs;
  console.log(`
Best title and thumbnail, for angle ${pitch.pick}:
${best ? pairLines(best, 1) : "  none"}
Alternatives:
${others.map((x, i) => pairLines(x, i + 2)).join("\n") || "  none"}

Verdict: ${pitch.verdict}. ${pitch.why}
  Material: recordings ${pitch.ratings.recordings}, documents ${pitch.ratings.documents}, people ${pitch.ratings.people}, places and things ${pitch.ratings.places}
  First 15 seconds: ${pitch.opening}

Angles:
${pitch.angles.map((a, i) => `  ${i + 1}. ${a.question} (${a.subFormat}, ${a.verdict})${i + 1 === pitch.pick ? " ← packaged" : ""}\n     ${a.case}`).join("\n")}

  On the Notion page (Pitch) and in media/${video.slug}/pitch/pitch.md
  Claude cost: about $${totalSpent().toFixed(2)}
For another angle's package: npm run pitch -- "<words>" --angle=N (about $0.20).
Mark the row Go in Notion if it's worth making.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
