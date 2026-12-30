// Packaging: what a viewer sees before clicking, and the description under the
// video. Claude writes five title options, three thumbnail ideas (a hook headline
// that names the subject over one or two bright, real photos or aerial views from the video,
// which it sees, with a number tag or a receipt as the callout, and at most two
// bold devices: a face-off, a company's logo, a stamp, a strike, an arrow, a huge
// number, the video's own chart, a quote, heat; src/thumbnail.mjs) and the story
// paragraphs, chapter names and tags. The thumbnails are rendered in the videos'
// look (remotion/stills/Thumbnail.jsx), and the description gets chapters from the
// narration's timing and the credits from footage.json (the brief's sources go in
// sources.txt, not the description).
//
//   npm run package -- walmart                 write it all, about $0.20 of Claude
//   npm run package -- walmart --keep-words    after editing package.json by hand
//                                              (the words, or a picture's "file",
//                                              from its "backgrounds" list): re-render
//                                              the thumbnails and rebuild the
//                                              description, without Claude
//   npm run package -- walmart --dir=package-try   write to media/<slug>/package-try/
//                                              instead, to try a packaging (after a
//                                              prompt change) without touching the
//                                              real one
//
// Everything for the upload ends up in media/<slug>/package/: upload.txt (every
// field YouTube Studio asks for, in its order, with the text to paste), the video
// and captions (linked from render/, not copied) and the thumbnails. Files from an
// earlier run move to package/earlier/ rather than being replaced.
import { execFileSync } from "node:child_process";
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { z } from "zod";
import { ask, prompt, totalSpent } from "./claude.mjs";
import { APPROVED, findVideo, getMarkdown, pageSection, pitchForSteps, publishedVideos, unescapeMarkdown } from "./notion.mjs";
import { clock, partsOf } from "./parts.mjs";
import { keepEarlier, videoDir, workingTitle } from "./paths.mjs";
import { creditsFor } from "./credits.mjs";
import { channel } from "./channel.mjs";
import { backgrounds, chartList, chartsOf, checkClaims, Idea, layout, libraryPhoto, settle, thumbnailWords } from "./thumbnail.mjs";
import { liftCutouts } from "./cutout.mjs";
import sharp from "sharp";

const args = process.argv.slice(2);
const force = args.includes("--force");
const keepWords = args.includes("--keep-words");
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;
// The package's folder in media/<slug>/: package, or another for a trial.
const folder = args.find((a) => a.startsWith("--dir="))?.slice(6) || "package";
if (!/^[\w-]+$/.test(folder)) throw new Error(`--dir takes a plain folder name, like package-try, not "${folder}".`);

const ENTRY = fileURLToPath(new URL("../remotion/index.jsx", import.meta.url));
const SYSTEM = `You package videos for ${channel().name}, ${channel().description}. Follow its style guide for the packaging style.\n\n<style_guide>\n${channel().style}\n</style_guide>`;
// YouTube's limit is 5,000 characters; a little is kept spare.
const DESCRIPTION_LIMIT = 4900;
// YouTube rejects a thumbnail over 2 MB.
const THUMBNAIL_BYTES = 2e6;
// A chapter must run at least 10 seconds.
const MIN_CHAPTER = 10;
const Package = z.object({
  titles: z.array(z.object({ title: z.string(), why: z.string() })),
  thumbnails: z.array(Idea),
  tests: z
    .array(z.object({ title: z.number().int().describe("Title number, from 1"), thumbnail: z.number().int().describe("Thumbnail number, from 1") }))
    .describe("Three title-and-thumbnail pairs for YouTube's A/B test, best first, the first using title 1"),
  description: z.array(z.string()).describe("Two or three paragraphs"),
  chapters: z.array(z.object({ part: z.number().int(), title: z.string() })),
  tags: z.array(z.string()),
});

// A 480-pixel-wide JPEG of a local image, as base64. A logo's clear background
// shows as mid-grey, so a dark mark and a light one both read.
async function small(path, logo = false) {
  if (logo) return (await sharp(path).flatten({ background: "#8A8F99" }).resize({ width: 480, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer()).toString("base64");
  return execFileSync("ffmpeg", ["-v", "error", "-nostdin", "-i", path, "-vf", "scale=480:-2", "-frames:v", "1", "-f", "image2", "-c:v", "mjpeg", "-q:v", "4", "-"], {
    stdio: ["ignore", "pipe", "ignore"],
  }).toString("base64");
}

// The brief's Sources list: [{ text, url }], minus notes after the link.
function sourcesOf(brief) {
  const list = brief.split(/^#+\s*Sources\s*$/m)[1] ?? "";
  return [...list.matchAll(/^\s*\d+\.\s*\[(.+?)\]\((\S+?)\)/gm)].map((m) => ({ text: m[1], url: m[2] }));
}

// Chapters from the script's parts, with Claude's names. A part too short to be a
// chapter joins the one before it.
function chapterList(parts, names) {
  const named = new Map(names.map((c) => [c.part, c.title]));
  const chapters = [];
  for (const [i, part] of parts.entries()) {
    const title = named.get(i + 1);
    if (chapters.length && (!title || title === chapters.at(-1).title)) continue;
    chapters.push({ start: chapters.length ? part.start : 0, title: title ?? part.name, end: part.end });
  }
  for (const [i, c] of chapters.entries()) c.end = chapters[i + 1]?.start ?? parts.at(-1).end;
  // Too short to count: folded into the chapter before.
  return chapters.filter((c, i) => i === 0 || c.end - c.start >= MIN_CHAPTER);
}

const clean = (text) => text.replace(/[<>]/g, "");

// The description: Claude's paragraphs, the chapters and the credits the licenses
// ask for. Sources stay out of it (they're all in sources.txt).
function describe(words, chapters, credits) {
  return [
    ...words.description,
    ["Chapters", ...chapters.map((c) => `${clock(c.start)} ${c.title}`)].join("\n"),
    ...(credits.length ? [["Photo and footage credits (Wikimedia Commons unless noted)", ...credits].join("\n")] : []),
  ]
    .map(clean)
    .join("\n\n");
}

async function main() {
  const video = await findVideo(query, "Review");
  if (!APPROVED.includes(video.status) && !force) {
    throw new Error(`"${video.title}" is "${video.status}". Package a video once its script is approved, or add --force.`);
  }
  const dir = videoDir(video.slug);
  const read = (name) => {
    if (!existsSync(join(dir, name))) throw new Error(`"${video.title}" has no ${name} yet. Run the earlier stages first.`);
    return readFileSync(join(dir, name), "utf8");
  };
  const plan = JSON.parse(read("scenes.json"));
  // As rendered: clips from meeting recordings move what follows them later.
  const timing = JSON.parse(read(existsSync(join(dir, "render", "timing.json")) ? "render/timing.json" : "timing.json"));
  const footage = JSON.parse(read("footage.json"));
  const brief = read("brief.md");
  const out = join(dir, folder);
  mkdirSync(out, { recursive: true });
  const parts = partsOf(plan, timing);
  const images = await backgrounds(plan, footage, dir);
  const charts = chartsOf(plan);
  const narration = parts.map((p) => p.text).join(" ");
  if (!images.length) throw new Error(`"${video.title}" has no photo or aerial view a thumbnail could use.`);

  let words;
  const wordsPath = join(out, "package.json");
  if (keepWords) {
    if (!existsSync(wordsPath)) throw new Error(`There's no ${folder}/package.json to keep yet. Run npm run package -- "${query ?? video.title}" first.`);
    words = JSON.parse(readFileSync(wordsPath, "utf8"));
    // Ideas from before the bold devices have none of their fields.
    for (const t of words.thumbnails ?? []) for (const key of ["logo", "cutout", "stamp", "strike", "arrow", "number", "chart", "quote"]) t[key] ??= null;
    for (const t of words.thumbnails ?? []) {
      if ((!t.headline && t.style !== "none") || !t.pictures?.length) {
        throw new Error("package.json has thumbnails in the old layout (lines over one picture). Run without --keep-words to write new ones.");
      }
      for (const p of [...t.pictures, ...(t.logo ? [t.logo] : []), ...(t.cutout ? [t.cutout] : [])]) {
        const own = p.file && !images.some((b) => b.file === p.file) ? libraryPhoto(p.file, dir) : null;
        if (own) images.push(own);
        if (p.file && !images.some((b) => b.file === p.file)) {
          throw new Error(`package.json: a thumbnail uses ${p.file}, which isn't one of the backgrounds listed there.`);
        }
      }
    }
    console.log(`Rebuilding the package for "${video.title}" from package.json...`);
  } else {
    console.log(`Packaging "${video.title}": titles, thumbnails, description...`);
    const facts = brief.split(/^###?\s*Key facts\s*$/m)[1]?.split(/^###?\s/m)[0]?.trim() ?? "";
    const listing = parts.map((p, i) => `### Part ${i + 1}: ${p.name} (${clock(p.start)})\n${p.text}`).join("\n\n");
    // The pitch made before the script (npm run pitch), as edited on the page.
    let pitch = "No pitch was made for this video.";
    try {
      const section = pageSection(await getMarkdown(video.id), "Pitch");
      if (section) pitch = pitchForSteps(unescapeMarkdown(section));
    } catch (err) {
      console.log(`  (Couldn't read the pitch from Notion: ${err.message})`);
    }
    const content = [{ type: "text", text: prompt("package", { title: workingTitle(video), parts: listing, facts, pitch, charts: chartList(charts) }) }];
    for (const [i, bg] of images.entries()) {
      content.push({ type: "text", text: `Image ${i + 1}: ${bg.about}` });
      content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: await small(join(dir, bg.file), bg.kind === "logo") } });
    }
    // A reply now and then stops short (one thumbnail, no description); it's asked again once.
    for (let tries = 1; ; tries++) {
      const reply = await ask({ label: "package", effort: "medium", maxTokens: 16000, system: SYSTEM, user: content, format: betaZodOutputFormat(Package) });
      words = Package.parse(JSON.parse(reply));
      const whole = words.thumbnails.length >= 3 && words.description.length && words.chapters.length && words.titles.length >= 5;
      if (whole || tries === 2) break;
      console.log("  The reply stopped short; asking again...");
    }
    keepEarlier(wordsPath);
  }
  // Each thumbnail's picture by file, and the pictures it could use instead, so
  // package.json can be edited by hand.
  // A bold claim the narration doesn't make is taken off, and so is whatever
  // won't fit; each thumbnail's notes say what and why.
  for (const t of words.thumbnails) {
    t.pictures = t.pictures.slice(0, 2);
    // A receipt needs the frame to itself.
    if (t.pictures.length > 1) t.receipt = null;
    if (t.receipt && !t.receipt.stamp) delete t.receipt.stamp;
    for (const p of t.pictures) p.file ??= (images[p.image - 1] ?? images[0]).file;
    if (t.logo) t.logo.file ??= images[t.logo.image - 1]?.file ?? null;
    if (t.cutout) t.cutout.file ??= images[t.cutout.image - 1]?.file ?? null;
  }
  // People and things lifted out of their photos (src/cutout.mjs), made once each.
  const lifted = liftCutouts(words.thumbnails, images, dir);
  for (const [i, t] of words.thumbnails.entries()) {
    t.notes = [...lifted[i], ...checkClaims(t, narration), ...settle(t, images, charts)];
  }
  words.backgrounds = images.map((b) => ({ file: b.file, about: b.about }));
  writeFileSync(wordsPath, `${JSON.stringify(words, null, 2)}\n`);

  // Thumbnails.
  console.log(`Rendering ${words.thumbnails.length} thumbnails...`);
  const publicDir = join(out, ".public");
  rmSync(publicDir, { recursive: true, force: true });
  mkdirSync(join(publicDir, "footage"), { recursive: true });
  const used = [];
  // A cut-out's own photo is listed too, so its credit goes in the description.
  const shown = words.thumbnails.flatMap((t) => [...t.pictures.flatMap((p) => [p.file, p.cut]), t.logo?.file, t.cutout?.file, t.cutout?.cut]).filter(Boolean);
  for (const file of new Set(shown)) {
    const bg = images.find((b) => b.file === file);
    // Pictures come from footage/ or photos/ (the approved library), so make each one's folder.
    mkdirSync(dirname(join(publicDir, bg.file)), { recursive: true });
    if (!existsSync(join(publicDir, bg.file))) linkSync(join(dir, bg.file), join(publicDir, bg.file));
    used.push(bg);
  }
  const serveUrl = await bundle({ entryPoint: ENTRY, publicDir });
  const thumbnails = [];
  for (const [i, t] of words.thumbnails.entries()) {
    const props = layout(t, images, charts);
    const composition = await selectComposition({ serveUrl, id: "Thumbnail", inputProps: props });
    const file = join(out, `thumbnail-${i + 1}.jpg`);
    keepEarlier(file);
    for (const quality of [92, 85, 75]) {
      await renderStill({ serveUrl, composition, inputProps: props, output: file, imageFormat: "jpeg", jpegQuality: quality });
      if (statSync(file).size <= THUMBNAIL_BYTES) break;
    }
    const pictures = t.pictures.map((p) => images.find((b) => b.file === p.file).about.split(";")[0]);
    thumbnails.push({ file: `thumbnail-${i + 1}.jpg`, words: thumbnailWords(t), background: pictures.join(" | "), notes: t.notes });
  }
  rmSync(publicDir, { recursive: true, force: true });

  // Credits: every pick whose license asks for one, plus any thumbnail background.
  const credits = await creditsFor({ dir, plan, footage, extraPicks: used.map((b) => b.pick).filter(Boolean) });

  // The description keeps to the story, chapters and credits; every source from
  // the brief goes in sources.txt instead.
  // Plus the figures on a map before a scene's own shot (render.mjs, `lead`): each
  // place's source, and the map's own (where the list of places comes from).
  const sources = [
    ...sourcesOf(brief),
    ...plan.scenes.flatMap((s) => [
      ...(s.lead?.map?.sources ?? []),
      ...(s.lead?.map?.places ?? []).filter((p) => p.url).map((p) => ({ text: `Opening map, ${p.label}${p.rating ? `: ${p.rating}` : ""}`, url: p.url })),
    ]),
  ];
  const chapters = chapterList(parts, words.chapters);
  const description = describe(words, chapters, credits);
  for (const name of ["upload.txt", "sources.txt", "description.txt", "pinned-comment.txt"]) keepEarlier(join(out, name));
  writeFileSync(join(out, "sources.txt"), `${sources.map((s) => `${s.text}: ${s.url}`).join("\n")}\n`);

  // The pinned comment, as edited on the Notion page.
  let pinned = null;
  try {
    const section = pageSection(await getMarkdown(video.id), "Pinned comment");
    if (section) pinned = unescapeMarkdown(section).replace(/^>\s?/gm, "").trim();
  } catch (err) {
    console.log(`  (Couldn't read the pinned comment from Notion: ${err.message})`);
  }

  // The video and captions, linked in (not copied) so everything for the upload
  // is in this one folder.
  const linked = [];
  for (const [from, to] of [
    [join(dir, "render", `${video.slug}.mp4`), "video.mp4"],
    [join(dir, "render", `${video.slug}.srt`), "captions.srt"],
  ]) {
    rmSync(join(out, to), { force: true });
    if (!existsSync(from)) continue;
    linkSync(from, join(out, to));
    linked.push(to);
  }
  // The video's own length, end screen included.
  const probe = (file) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }));
  const length = linked.includes("video.mp4") ? clock(probe(join(out, "video.mp4"))) : null;
  const others = (await publishedVideos()).filter((v) => v.id !== video.id && v.link);
  const sheet = uploadSheet({ video, words, thumbnails, description, pinned, length, captions: linked.includes("captions.srt"), others });
  writeFileSync(join(out, "upload.txt"), sheet);

  const long = words.titles.filter((t) => t.title.length > 70);
  console.log(`
Done. Everything for the upload is in media/${video.slug}/${folder}/, listed in upload.txt:
  Titles (Claude's first choice first):
${words.titles.map((t, i) => `    ${i + 1}. ${t.title} (${t.title.length})`).join("\n")}${long.length ? "\n    Over 70 characters gets cut off in search results." : ""}
  Thumbnails:
${thumbnails.map((t) => `    ${t.file}: ${t.words} (${t.background})${t.notes.map((n) => `\n      ${n}`).join("")}`).join("\n")}
  A/B test pairs: ${testPairs(words, thumbnails).map((p, i) => `\n    ${i + 1}. ${p.thumbnail.file} + ${p.title}`).join("") || "none"}
  Description: ${description.length.toLocaleString("en-US")} of 5,000 characters${description.length > DESCRIPTION_LIMIT ? " (too long: shorten a paragraph in package.json)" : ""}, ${chapters.length} chapters, ${credits.length} credits (the ${sources.length} sources are in sources.txt)${length ? "" : "\n  No render yet: run npm run render, then this again to add the video and captions."}${pinned ? "" : "\n  No pinned comment on the Notion page."}
  To change the words or a background, edit package.json and run with --keep-words.
  Claude cost: about $${totalSpent().toFixed(2)}
  Open: open media/${video.slug}/${folder}/upload.txt`);
}

// The end screen points at a video already on the channel: the only one, or a
// pick from the list, newest first.
function endScreen(others) {
  const clear = "The last 12 seconds are left clear for them.";
  if (!others.length) return `Add a Subscribe element, and a video once the channel has another. ${clear}`;
  const list = others.map((v) => `${v.title}: ${v.link}`).join("\n");
  return others.length === 1
    ? `Add a Subscribe element and a Video element. For the video, choose "Choose specific video" and pick this one (its title on YouTube may differ):\n${list}\n${clear}`
    : `Add a Subscribe element and a Video element. For the video, choose "Choose specific video" and pick the one closest in topic (titles on YouTube may differ):\n${list}\n${clear}`;
}

// The A/B test's pairs, from package.json's "tests", each title and thumbnail used
// at most once; empty when there are none to test.
function testPairs(words, thumbnails) {
  const pairs = [];
  for (const t of words.tests ?? []) {
    const title = words.titles[t.title - 1]?.title;
    const thumbnail = thumbnails[t.thumbnail - 1];
    if (!title || !thumbnail || pairs.some((p) => p.title === title || p.thumbnail === thumbnail)) continue;
    pairs.push({ title, thumbnail });
  }
  return pairs.length >= 2 ? pairs.slice(0, 3) : [];
}

function abTest(pairs) {
  const [first] = pairs;
  return [
    `Put up ${first.thumbnail.file}, with the title "${first.title}" in the Title box.`,
    `Then click A/B Testing (under the thumbnail), choose "Title and thumbnail" and fill in the rows in this order. If no pair clearly wins, YouTube keeps row 1, so it matches the title and thumbnail above.`,
    // Row 1 is the best pair (package.json's first test): it goes up first and stays if nothing wins.
    ...pairs.map((p, i) => `  Row ${i + 1}${i === 0 ? " (BEST: our pick, and what YouTube keeps if no pair wins)" : ""}: ${p.thumbnail.file} (${p.thumbnail.words.toUpperCase()})\n         ${p.title}`),
    "Each title goes with a thumbnail that says something different, so the two add up instead of repeating. If Studio offers only \"Thumbnail only\", test the three thumbnails with the row 1 title.",
  ].join("\n");
}

// Every field YouTube Studio asks for, in its order, with the text to paste.
function uploadSheet({ video, words, thumbnails, description, pinned, length, captions, others }) {
  const pairs = testPairs(words, thumbnails);
  const rule = "-".repeat(60);
  const block = (text) => [rule, text, rule].join("\n");
  const steps = [
    ["VIDEO", length ? `Upload video.mp4 (${length}, in this folder). Leave it Private until step 11.` : "Not rendered yet: run npm run render, then npm run package again."],
    [pairs.length ? "TITLE (all five options; step 4 says which goes in the Title box)" : "TITLE (pick one; the first is Claude's choice)", words.titles.map((t) => t.title).join("\n")],
    ["DESCRIPTION (paste everything between the lines)", block(description)],
    pairs.length
      ? ["THUMBNAIL AND A/B TEST", abTest(pairs)]
      : ["THUMBNAIL (pick one)", thumbnails.map((t) => `${t.file}: ${t.words.toUpperCase()}`).join("\n")],
    ["AUDIENCE", "No, it's not made for kids."],
    // Left unanswered, by the owner's call (2026-12-30: "just dont fill it out"); npm run
    // upload doesn't send it either. YouTube's help page lists AI-composed music among
    // its examples to disclose.
    ["ALTERED CONTENT", "Leave it blank."],
    ["TAGS (under Show more; paste as one line)", words.tags.join(", ")],
    ["LANGUAGE AND CATEGORY (under Show more)", "Video language: English\nCaption certification: This content has never aired on television in the U.S.\nCategory: Education"],
    ["SUBTITLES (Video elements)", captions ? "Add, English, Upload file, With timing: captions.srt" : "No captions yet: they come with the render."],
    ["END SCREEN (Video elements)", endScreen(others)],
    ["CHECKS, THEN PUBLISH", 'Wait until Copyright and Ad suitability both say "No issues found", then set visibility to Public (or schedule it).'],
    ["PINNED COMMENT (once the video is public: post it as the first comment, then pin it; a scheduled video takes no comments until then)", pinned ? block(pinned) : "None on the Notion page."],
    ["AFTERWARDS", "Set the video's Status in Notion to Scheduled (or Published), with the YouTube link in Notes."],
  ];
  return `${[
    `UPLOAD: ${video.title}`,
    "Everything YouTube Studio asks for, in its order. The files named here are in this folder.",
    `Or tell Claude when it should go live: npm run upload -- "<title words>" --at="YYYY-MM-DD HH:MM" sends steps 1 to 9 from this sheet, and YouTube makes it public then. Steps 10 and 12 (and an A/B test) stay in Studio.`,
    ...steps.map(([heading, body], i) => `${i + 1}. ${heading}\n${body}`),
  ].join("\n\n")}\n`;
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
