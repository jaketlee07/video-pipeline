// Shorts: three vertical clips cut from a finished video, to bring people to it.
// Claude picks the moments (runs of whole sentences, 25 to 55 seconds, that open
// cold and land a point) and writes each one's headline and title; each is rendered
// at 1080×1920 (remotion/Short.jsx) with the video's own pictures and sound whole in
// the middle, the headline above and big captions below.
//
//   npm run shorts -- amazon                 pick and render, about $0.05 of Claude
//   npm run shorts -- amazon --keep-words    after editing shorts/shorts.json by hand
//                                            (a headline, title, or which sentences):
//                                            render again without Claude
//
// Everything ends up in media/<slug>/shorts/: short-1.mp4 and so on, shorts.json,
// and upload.txt with each Short's title, description (a link to the full video
// and the credits for what's on screen in it) and the Studio settings. Files from an
// earlier run move to shorts/earlier/.
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { z } from "zod";
import { ask, prompt, totalSpent } from "./claude.mjs";
import { creditsFor } from "./credits.mjs";
import { findVideo, publishedVideos } from "./notion.mjs";
import { clock, partsOf } from "./parts.mjs";
import { keepEarlier, videoDir, workingTitle } from "./paths.mjs";
import { channel } from "./channel.mjs";

const args = process.argv.slice(2);
const keepWords = args.includes("--keep-words");
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;

const ENTRY = fileURLToPath(new URL("../remotion/index.jsx", import.meta.url));
const SYSTEM = `You cut YouTube Shorts from the videos of ${channel().name}, ${channel().description}. Follow its style guide for the packaging style.\n\n<style_guide>\n${channel().style}\n</style_guide>`;
const COUNT = 3;
// Shorts can run three minutes, but under a minute they're shown and finished far more.
const MAX_SECONDS = 58;
const MIN_SECONDS = 15;
// A little room before the first word and after the last, short of the next sentence.
const LEAD = 0.12;
const TAIL = 0.6;
// Captions: at most this many words, or letters, at a time.
const CHUNK_WORDS = 3;
const CHUNK_LETTERS = 18;

const Pick = z.object({
  shorts: z.array(
    z.object({
      first: z.number().int().describe("First sentence number"),
      last: z.number().int().describe("Last sentence number"),
      headline: z.string().describe("Two to five words in capitals over the clip, at most 24 characters"),
      accent: z.string().describe("The one headline word to color"),
      title: z.string().describe("The Short's title, at most 60 characters"),
      why: z.string(),
    }),
  ),
});

// Each sentence with its words, times and the part of the video it's in.
function sentencesOf(timing, parts) {
  const byId = new Map(timing.sentences.map((s) => [s.id, { ...s, words: [] }]));
  for (const w of timing.words) byId.get(w.sentence)?.words.push(w);
  return [...byId.values()].map((s) => ({
    ...s,
    text: s.words.map((w) => w.text).join(" "),
    part: parts.findLast((p) => p.start <= s.start + 0.01)?.name ?? "",
  }));
}

// The clip for a run of sentences, trimmed from the end to fit under a minute;
// null when it can't be.
function clipOf(short, sentences) {
  const at = (id) => sentences.findIndex((s) => s.id === id);
  const first = at(short.first);
  let last = at(short.last);
  if (first < 0 || last < first) return null;
  while (last > first && sentences[last].end - sentences[first].start > MAX_SECONDS) last--;
  const from = Math.max(0, sentences[first].start - LEAD);
  const next = sentences[last + 1]?.start ?? Infinity;
  const to = Math.min(sentences[last].end + TAIL, next - 0.05);
  if (to - from > MAX_SECONDS + 1 || to - from < MIN_SECONDS) return null;
  return { ...short, last: sentences[last].id, from, to, sentences: sentences.slice(first, last + 1) };
}

// The captions: a few words at a time, timed from the clip's start. Each phrase
// (up to a comma, full stop or pause) is split into even groups, so no word is left
// on its own at the end of one.
function chunksOf(clip) {
  const words = clip.sentences.flatMap((s) => s.words);
  const phrases = [];
  let phrase = [];
  for (const [i, w] of words.entries()) {
    const text = w.text.replace(/^["“'‘(]+|["”'’),.;:]+$/g, "");
    if (text) phrase.push({ text, start: w.start - clip.from, end: w.end - clip.from });
    const pause = words[i + 1] ? words[i + 1].start - w.end > 0.35 : true;
    if ((/[.,;:?!]["”’)]*$/.test(w.text) || pause) && phrase.length) {
      phrases.push(phrase);
      phrase = [];
    }
  }
  if (phrase.length) phrases.push(phrase);
  const chunks = [];
  for (const p of phrases) {
    const letters = p.map((w) => w.text).join(" ").length;
    const count = Math.max(Math.ceil(p.length / CHUNK_WORDS), Math.ceil(letters / CHUNK_LETTERS));
    for (let k = 0, at = 0; k < count && at < p.length; k++) {
      const size = Math.round((p.length - at) / (count - k)) || 1;
      const group = p.slice(at, at + size);
      at += size;
      chunks.push({ start: group[0].start, end: group.at(-1).end, words: group });
    }
  }
  return chunks;
}

async function main() {
  const video = await findVideo(query, "Published");
  const dir = videoDir(video.slug);
  const read = (name) => {
    if (!existsSync(join(dir, name))) throw new Error(`"${video.title}" has no ${name} yet. Run the earlier stages first.`);
    return readFileSync(join(dir, name), "utf8");
  };
  const rendered = join(dir, "render", `${video.slug}.mp4`);
  if (!existsSync(rendered)) throw new Error(`"${video.title}" isn't rendered yet. Run npm run render first.`);
  const plan = JSON.parse(read("scenes.json"));
  // As rendered: clips from meeting recordings move what follows them later.
  const timing = JSON.parse(read(existsSync(join(dir, "render", "timing.json")) ? "render/timing.json" : "timing.json"));
  const footage = JSON.parse(read("footage.json"));
  const sentences = sentencesOf(timing, partsOf(plan, timing));
  const out = join(dir, "shorts");
  mkdirSync(out, { recursive: true });
  const wordsPath = join(out, "shorts.json");

  let picks;
  if (keepWords) {
    if (!existsSync(wordsPath)) throw new Error(`There's no shorts/shorts.json to keep yet. Run npm run shorts -- "${query ?? video.title}" first.`);
    picks = JSON.parse(readFileSync(wordsPath, "utf8")).shorts;
    console.log(`Rendering the Shorts for "${video.title}" from shorts.json...`);
  } else {
    console.log(`Picking Shorts from "${video.title}"...`);
    const listing = sentences.map((s) => `[${s.id}] ${clock(s.start)}-${clock(s.end)} (${s.part}) ${s.text}`).join("\n");
    const reply = await ask({
      label: "shorts",
      effort: "medium",
      maxTokens: 8000,
      system: SYSTEM,
      user: prompt("shorts", { title: workingTitle(video), count: String(COUNT), sentences: listing }),
      format: betaZodOutputFormat(Pick),
    });
    picks = Pick.parse(JSON.parse(reply)).shorts;
  }

  // Whole, non-overlapping clips under a minute, in Claude's order.
  const clips = [];
  for (const p of picks) {
    const clip = clipOf(p, sentences);
    if (!clip) {
      console.log(`  Skipping "${p.title}": sentences ${p.first}-${p.last} don't make a clip of ${MIN_SECONDS} to ${MAX_SECONDS} seconds.`);
      continue;
    }
    if (clips.some((c) => clip.from < c.to && c.from < clip.to)) {
      console.log(`  Skipping "${p.title}": it overlaps an earlier pick.`);
      continue;
    }
    clips.push(clip);
  }
  if (!clips.length) throw new Error("None of the picks made a usable clip.");
  keepEarlier(wordsPath);
  writeFileSync(wordsPath, `${JSON.stringify({ shorts: clips.map(({ first, last, headline, accent, title, why }) => ({ first, last, headline, accent, title, why })) }, null, 2)}\n`);

  // Render each, from the finished video linked into a public folder.
  const publicDir = join(out, ".public");
  rmSync(publicDir, { recursive: true, force: true });
  mkdirSync(publicDir, { recursive: true });
  linkSync(rendered, join(publicDir, "video.mp4"));
  const serveUrl = await bundle({ entryPoint: ENTRY, publicDir });
  for (const [i, clip] of clips.entries()) {
    const file = join(out, `short-${i + 1}.mp4`);
    const props = { src: "video.mp4", from: clip.from, duration: clip.to - clip.from, headline: clip.headline, accent: clip.accent, chunks: chunksOf(clip) };
    const composition = await selectComposition({ serveUrl, id: "Short", inputProps: props });
    keepEarlier(file);
    console.log(`Rendering short-${i + 1}.mp4 (${Math.round(props.duration)} s, from ${clock(clip.from)})...`);
    await renderMedia({ composition, serveUrl, codec: "h264", crf: 18, outputLocation: file, inputProps: props });
    clip.file = `short-${i + 1}.mp4`;
    clip.credits = await creditsFor({ dir, plan, footage, sceneIds: timing.scenes.filter((s) => s.start < clip.to && s.end > clip.from).map((s) => s.id) });
  }
  rmSync(publicDir, { recursive: true, force: true });

  const link = (await publishedVideos()).find((v) => v.id === video.id)?.link ?? null;
  keepEarlier(join(out, "upload.txt"));
  writeFileSync(join(out, "upload.txt"), uploadSheet(video, clips, link));

  console.log(`
Done. ${clips.length} Shorts are in media/${video.slug}/shorts/, listed in upload.txt:
${clips.map((c) => `  ${c.file} (${Math.round(c.to - c.from)} s, from ${clock(c.from)}): ${c.headline} | ${c.title}`).join("\n")}${link ? "" : "\n  The full video isn't marked Published in Notion with its link yet, so upload.txt leaves a gap for it."}
  To change a headline, title or the sentences, edit shorts.json and run with --keep-words.
  Claude cost: about $${totalSpent().toFixed(2)}`);
}

function uploadSheet(video, clips, link) {
  const rule = "-".repeat(60);
  const full = link ?? "<the full video's link>";
  const shorts = clips.map((c, i) =>
    [
      `${i + 1}. ${c.file} (${Math.round(c.to - c.from)} seconds, from ${clock(c.from)} in the full video)`,
      `Title: ${c.title}`,
      "Description (paste everything between the lines):",
      rule,
      [`The full story: ${full}`, [c.credits.some((l) => /^(Photo|Video|Logo|Seal):/.test(l)) ? "Credits (Wikimedia Commons unless noted)" : "Credits", ...c.credits].join("\n")].join("\n\n"),
      rule,
      `Related video (under the description): ${video.title}, ${full}`,
    ].join("\n"),
  );
  return `${[
    `SHORTS: ${video.title}`,
    "Upload each the way you upload a video (Create, Upload videos): a vertical video under three minutes becomes a Short. Space them out, one every day or two.",
    "For every Short: Audience: No, it's not made for kids. Altered content: Yes, the background music is composed by AI (ElevenLabs Music). Category: Education. Then Public, or schedule it.",
    ...shorts,
  ].join("\n\n")}\n`;
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
