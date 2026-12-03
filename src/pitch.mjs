// The pitch, before a topic is picked: is the real material there, and can the
// video win the click? Two Claude calls, about $0.75 in all:
//   1. the material check (web search): the real case, official meeting
//      recordings, documents, photos of the people, the places from above, and the
//      numbers, each rated strong, some or thin;
//   2. the package first: three titles, three thumbnail ideas, the first 15
//      seconds for the best pair, and a verdict (strong, possible or weak), judged
//      against the latest competitor hits (npm run competitors) and the material.
//
//   npm run pitch -- "<title words>"           an Idea (or Go) row
//   npm run pitch -- "<title words>" --force   pitch it again
//
// Writes media/<slug>/pitch/ (material.md, pitch.json, pitch.md; an earlier pitch
// moves to pitch/earlier/) and a "Pitch" section at the top of the row's Notion
// page. The owner reads it and marks the row Go, or doesn't. Edit the section
// freely: npm run draft hands it to the research, and the hook round and the
// package build on it.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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
const query = args.filter((a) => !a.startsWith("--")).join(" ");

const Rating = z.enum(["strong", "some", "thin"]);
const Pitch = z.object({
  ratings: z.object({ recordings: Rating, documents: Rating, people: Rating, places: Rating }),
  titles: z.array(z.object({ title: z.string(), why: z.string() })).describe("Three, best first"),
  thumbnails: z
    .array(
      z.object({
        headline: z.string().describe("Two to four words, at most 22 characters"),
        accent: z.string().describe("The one headline word to color"),
        picture: z.string().describe("What it shows, and which item of the material it comes from"),
        callout: z.string().describe("The number or word tag, and what it is"),
        why: z.string(),
      }),
    )
    .describe("Three"),
  opening: z.object({
    title: z.number().int().describe("Title number, from 1"),
    thumbnail: z.number().int().describe("Thumbnail number, from 1"),
    text: z.string().describe("The first 15 seconds: 35 to 45 words of narration"),
  }),
  verdict: z.enum(["strong", "possible", "weak"]),
  why: z.string().describe("Two or three sentences"),
  check: z.array(z.string()).describe("What to check before Go"),
});

// Headings inside a page section stay below the section's own "## ".
const demote = (markdown) => markdown.replace(/^#{1,3}\s/gm, "#### ");

export function pitchMarkdown(p, material) {
  const t = (n) => p.titles[n - 1]?.title ?? `title ${n}`;
  return [
    `> Before Go: is the real material there, and would this package win the click? Edit anything here; the research and the hook build on it. Put the title you like first.`,
    `**Verdict: ${p.verdict}.** ${p.why}`,
    `**Material:** recordings ${p.ratings.recordings}, documents ${p.ratings.documents}, people ${p.ratings.people}, places ${p.ratings.places}.`,
    "### Titles",
    p.titles.map((x, i) => `${i + 1}. ${x.title} (${x.why})`).join("\n"),
    "### Thumbnails",
    p.thumbnails.map((x, i) => `${i + 1}. **${x.headline}** (color "${x.accent}"). Picture: ${x.picture} Callout: ${x.callout} ${x.why}`).join("\n"),
    `### First 15 seconds (title ${p.opening.title} with thumbnail ${p.opening.thumbnail})`,
    `"${t(p.opening.title)}"`,
    p.opening.text,
    "### Check before Go",
    p.check.map((c) => `- ${c}`).join("\n"),
    "### Material found",
    demote(material),
  ].join("\n\n");
}

async function main() {
  if (!query) throw new Error('Name the idea: npm run pitch -- "<title words>"');
  const video = await findVideo(query, "Idea");
  if (!["Idea", "Go"].includes(video.status) && !force) throw new Error(`"${video.title}" is "${video.status}". A pitch comes before the script; add --force to pitch it anyway.`);
  const dir = join(videoDir(video.slug), "pitch");
  if (existsSync(join(dir, "pitch.json")) && !force) throw new Error(`"${video.title}" has a pitch already (media/${video.slug}/pitch/pitch.md). Add --force to make a new one; the old one is kept.`);
  mkdirSync(dir, { recursive: true });
  const system = prompt("channel");
  const notes = video.notes?.trim() || "none";

  console.log(`Pitching "${video.title}"\n\n1/2 The material check (web search, a few minutes)...`);
  const research = await ask({
    label: "pitch-material",
    system,
    user: prompt("pitch-material", { title: video.title, subFormat: video.subFormat ?? "not set", notes }),
    tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 12 }],
  });
  const material = extractTag(research, "material");

  console.log("\n2/2 Titles, thumbnails and the first 15 seconds...");
  const snap = competitorSnapshots().at(-1);
  const hits = snap
    ? snap.data.hits
        .slice()
        .sort((a, b) => b.multiple - a.multiple)
        .slice(0, 20)
        .map((h) => `- "${h.title}" (${h.channel}, ${h.multiple.toFixed(1)}×)`)
        .join("\n")
    : "No competitor snapshot yet (npm run competitors).";
  const ours = (await publishedVideos()).map((v) => `- ${v.title}`).join("\n") || "none yet";
  const reply = await ask({
    label: "pitch",
    system,
    user: prompt("pitch", { title: video.title, notes, material, hits, ours }),
    format: betaZodOutputFormat(Pitch),
    maxTokens: 16000,
  });
  const pitch = Pitch.parse(JSON.parse(reply));

  for (const name of ["material.md", "pitch.json", "pitch.md"]) keepEarlier(join(dir, name));
  const markdown = pitchMarkdown(pitch, material);
  writeFileSync(join(dir, "material.md"), `${material}\n`);
  writeFileSync(join(dir, "pitch.json"), `${JSON.stringify({ at: new Date().toISOString(), title: video.title, ...pitch }, null, 2)}\n`);
  writeFileSync(join(dir, "pitch.md"), `# Pitch: ${video.title}\n\n${markdown}\n`);
  await setSection(video.id, "Pitch", markdown);

  console.log(`
Verdict: ${pitch.verdict}. ${pitch.why}
  Material: recordings ${pitch.ratings.recordings}, documents ${pitch.ratings.documents}, people ${pitch.ratings.people}, places ${pitch.ratings.places}
  Titles:
${pitch.titles.map((t, i) => `    ${i + 1}. ${t.title}`).join("\n")}
  Thumbnails: ${pitch.thumbnails.map((t) => t.headline).join(" · ")}
  First 15 seconds: ${pitch.opening.text}
  On the Notion page (Pitch) and in media/${video.slug}/pitch/pitch.md
  Claude cost: about $${totalSpent().toFixed(2)}
Mark the row Go in Notion if it's worth making.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
