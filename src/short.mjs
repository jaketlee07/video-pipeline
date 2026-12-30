// A Short: its own script, voiced by the channel's narrator, with full-screen vertical
// pictures that change every few seconds. The new-short skill runs these in order.
//
//   npm run short -- <video> <name> --voice   voice the script (ElevenLabs credits, up to
//                                             one a character; a paragraph already voiced
//                                             is never paid for twice)
//   npm run short -- <video> <name> --plan    find what each shot names, write plan.md and
//                                             list what looks wrong (under a cent, no render)
//   npm run short -- <video> <name> --stills  two frames of each shot, on one sheet
//                                             (--at=3.2,8 for those seconds instead)
//   npm run short -- <video> <name>           render it (about 40 s, no credits)
//   npm run short -- <video> <name> --check   Gemini watches it with its sound (about $0.06)
//   npm run short -- <video> <name> --thumbnail  draw its thumbnail from thumbnail.json, one
//                                             shot with no voice, at YouTube's 2160 x 3840
//   npm run short -- <video> <name> --package the folder to upload from
//   npm run short -- <video> <name> --up=<link>  note where it went up
//
// <video> is the folder in media/, or words only it has. media/<slug>/shorts/<name>/
// holds the Short: script.txt (paragraphs, a blank line between), shots.json (the
// pictures, each starting on a word of the script: src/short-plan.mjs), upload.json
// (title, otherTitles, description, hashtags, sources, and any credits to add or comment to pin), and what the steps make: narration.wav, timing.json,
// plan.md, short.mp4, check.md and package/. Earlier versions move to earlier/.
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { creditsForPictures } from "./credits.mjs";
import { VOICE_MODEL, VOICE_SETTINGS, speak, voiceId } from "./elevenlabs.mjs";
import { forget, listen, upload, videoForGemini } from "./gemini.mjs";
import { publishedVideos } from "./notion.mjs";
import { keepEarlier, videoDir } from "./paths.mjs";
import { snapshots, videoIdOf } from "./performance.mjs";
import { ffmpeg, loudness, planOf, stage, thumbnailOf } from "./short-build.mjs";
import { hashtagLine, planSheet, srtOf } from "./short-plan.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FPS = 30;
const RATE = 44100;
// Shorter than the long video's pauses: a Short can't rest.
const PARAGRAPH_PAUSE = 0.12;
const TAIL = 0.5;

const args = process.argv.slice(2);
const [video, name] = args.filter((a) => !a.startsWith("--"));
const flag = (f) => args.includes(`--${f}`);
const value = (f) => args.find((a) => a.startsWith(`--${f}=`))?.slice(f.length + 3);
const round = (s) => Math.round(s * 1000) / 1000;
const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);
const mtime = (path) => (existsSync(path) ? statSync(path).mtimeMs : 0);

// The video's folder in media/, by its name or words only it has.
function slugFor(words) {
  const media = join(ROOT, "media");
  if (existsSync(join(media, words))) return words;
  const want = words.toLowerCase().replace(/[^a-z0-9 -]/g, "").split(/[ ]+/);
  const all = readdirSync(media).filter((d) => existsSync(join(media, d, "brief.md")) && want.every((w) => d.includes(w)));
  if (all.length !== 1) throw new Error(all.length ? `${all.length} videos match "${words}": ${all.join(", ")}` : `No video's folder in media/ matches "${words}".`);
  return all[0];
}

const paragraphsOf = (dir) => readFileSync(join(dir, "script.txt"), "utf8").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

// Voices each paragraph, joins them, and times every word.
async function voice(dir) {
  const voiceDir = join(dir, "voice");
  mkdirSync(voiceDir, { recursive: true });
  const texts = paragraphsOf(dir);
  const chunks = texts.map((text) => {
    const key = createHash("sha256").update(JSON.stringify([VOICE_MODEL, voiceId, VOICE_SETTINGS, text])).digest("hex").slice(0, 16);
    return { text, audio: join(voiceDir, `${key}.mp3`), meta: join(voiceDir, `${key}.json`) };
  });
  let credits = 0;
  const ids = [];
  for (const [i, c] of chunks.entries()) {
    if (!existsSync(c.meta)) {
      const r = await speak({ text: c.text, previousText: texts[i - 1], nextText: texts[i + 1], previousRequestIds: ids.slice(-3) });
      if (r.alignment?.characters.join("") !== c.text) throw new Error(`ElevenLabs' timings for paragraph ${i + 1} don't match its text.`);
      writeFileSync(c.audio, r.audio);
      writeFileSync(c.meta, `${JSON.stringify({ text: c.text, requestId: r.requestId, createdAt: Date.now(), alignment: r.alignment })}\n`);
      credits += r.credits;
      console.log(`  ${i + 1}/${chunks.length} voiced (${r.credits} credits)`);
    }
    const meta = JSON.parse(readFileSync(c.meta, "utf8"));
    if (meta.requestId && Date.now() - meta.createdAt < 110 * 60000) ids.push(meta.requestId);
    c.alignment = meta.alignment;
  }
  const pcm = [];
  const words = [];
  let time = 0;
  for (const [i, c] of chunks.entries()) {
    const raw = execFileSync("ffmpeg", ["-v", "error", "-i", c.audio, "-f", "s16le", "-ac", "1", "-ar", String(RATE), "-"], { maxBuffer: 1 << 28 });
    const { character_start_times_seconds: s, character_end_times_seconds: e } = c.alignment;
    const spoken = [...c.text.matchAll(/\S+/g)];
    const lastEnd = e[spoken.at(-1).index + spoken.at(-1)[0].length - 1];
    // Only a breath of the take's own silence is kept after its last word.
    const keep = Math.min(raw.length / 2 / RATE, lastEnd + 0.18);
    for (const w of spoken) words.push({ text: w[0], paragraph: i, start: round(time + s[w.index]), end: round(time + e[w.index + w[0].length - 1]) });
    const cut = raw.subarray(0, Math.round(keep * RATE) * 2);
    const gap = Buffer.alloc(Math.round((i === chunks.length - 1 ? TAIL : PARAGRAPH_PAUSE) * RATE) * 2);
    pcm.push(cut, gap);
    time += (cut.length + gap.length) / 2 / RATE;
  }
  const tmp = join(tmpdir(), `short-${process.pid}.pcm`);
  writeFileSync(tmp, Buffer.concat(pcm));
  const input = ["-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", tmp];
  // The same loudness as the long videos' narration (src/voice.mjs).
  const target = "I=-17:TP=-1.5:LRA=11";
  const log = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", ...input, "-af", `loudnorm=${target}:print_format=json`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const m = JSON.parse(log.slice(log.lastIndexOf("{"), log.lastIndexOf("}") + 1));
  for (const f of ["narration.wav", "timing.json"]) keepEarlier(join(dir, f));
  ffmpeg(...input, "-af", `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`, "-ar", String(RATE), "-ac", "1", "-c:a", "pcm_s16le", join(dir, "narration.wav"));
  rmSync(tmp, { force: true });
  writeFileSync(join(dir, "timing.json"), `${JSON.stringify({ duration: round(time), words }, null, 1)}\n`);
  console.log(`Voiced: ${time.toFixed(1)} s, ${words.length} words (${Math.round((words.length / time) * 60)} a minute), ${credits} credits.`);
}

function showPlan(dir, { timed, words, problems }) {
  writeFileSync(join(dir, "plan.md"), planSheet(timed, words, problems));
  console.log(`${timed.shots.length} shots in ${timed.duration.toFixed(1)} s: ${join(dir, "plan.md")}`);
  console.log(problems.length ? `To look at:\n${problems.map((p) => `  ${p}`).join("\n")}` : "Nothing looks wrong.");
}

async function render(dir, base) {
  const planned = await planOf(dir, base);
  showPlan(dir, planned);
  const { pub, props } = stage(dir, base, planned);
  try {
    const serveUrl = await bundle({ entryPoint: join(ROOT, "remotion/index.jsx"), publicDir: pub });
    const composition = await selectComposition({ serveUrl, id: "VerticalShort", inputProps: props });
    if (flag("stills")) return await stills(dir, { composition, serveUrl, props });
    const file = join(dir, "short.mp4");
    keepEarlier(file);
    await renderMedia({ composition, serveUrl, codec: "h264", crf: 18, outputLocation: file, inputProps: props });
    const lufs = loudness(file);
    console.log(`Rendered ${file} (${props.duration.toFixed(1)} s, ${lufs} LUFS)`);
    if (lufs > -11 || lufs < -18) throw new Error(`The sound is ${lufs} LUFS, and it should be near YouTube's -14. Don't use this render.`);
  } finally {
    rmSync(pub, { recursive: true, force: true });
  }
}

// Two frames of each shot (what it opens on, and once everything is in), and all of
// them on one sheet to look over.
async function stills(dir, { composition, serveUrl, props }) {
  const out = join(dir, "stills");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const asked = value("at")?.split(",").map(Number);
  const times = asked ?? [0, ...props.shots.flatMap((s) => [...new Set([s.at + Math.min(0.6, (s.end - s.at) * 0.7), s.end - 0.1])])];
  const files = [];
  for (const [i, t] of times.entries()) {
    const file = join(out, `${String(i).padStart(2, "0")}-${t.toFixed(1)}s.png`);
    await renderStill({ composition, serveUrl, frame: Math.min(composition.durationInFrames - 1, Math.round(t * FPS)), output: file, inputProps: props, scale: 0.5 });
    files.push(file);
  }
  const across = Math.min(8, files.length);
  ffmpeg("-pattern_type", "glob", "-framerate", "1", "-i", join(out, "*s.png"), "-vf", `scale=300:-1,tile=${across}x${Math.ceil(files.length / across)}:padding=6`, "-frames:v", "1", join(out, "sheet.jpg"));
  console.log(`${files.length} stills, all on ${join(out, "sheet.jpg")}`);
}

async function thumbnail(dir, base) {
  const made = await thumbnailOf(dir, base);
  if (!made) throw new Error(`No thumbnail.json at ${dir}/: one shot as in shots.json, with no cues.`);
  const { pub, props } = stage(dir, base, made, { note: false });
  try {
    const serveUrl = await bundle({ entryPoint: join(ROOT, "remotion/index.jsx"), publicDir: pub });
    const composition = await selectComposition({ serveUrl, id: "VerticalShort", inputProps: props });
    const file = join(dir, "thumbnail.jpg");
    keepEarlier(file);
    await renderStill({ composition, serveUrl, frame: 0, output: file, inputProps: props, scale: 2, imageFormat: "jpeg", jpegQuality: 92 });
    console.log(`Drew ${file}`);
  } finally {
    rmSync(pub, { recursive: true, force: true });
  }
}

// ---- Gemini watches it ----

const text = (description) => ({ type: "string", ...(description && { description }) });
const CHECK = {
  type: "object",
  required: ["first_3_seconds", "would_swipe_at", "retold", "names_confusing", "voice", "music_and_effects", "picture_word_mismatches", "hard_to_read", "problems", "ending", "attention_score", "best_change"],
  properties: {
    first_3_seconds: text("What a stranger sees and hears, and whether they'd stay"),
    would_swipe_at: text("The most likely moments to swipe away, with seconds and why"),
    retold: text("The story in three sentences, only from what you saw and heard"),
    names_confusing: text("Any names, numbers or sides that are easy to mix up, with seconds; empty if none"),
    voice: text("Delivery: rushed, flat, odd stress or mispronounced spots, with seconds"),
    music_and_effects: text("Level and fit of the music and the effects; anything distracting, with seconds"),
    picture_word_mismatches: text("Where the picture shows something other than what's said"),
    hard_to_read: text("Text too small, too brief, overlapping or low in contrast, with seconds"),
    problems: { type: "array", items: { type: "object", required: ["at", "problem", "fix", "severity"], properties: { at: text(), problem: text(), fix: text(), severity: { type: "string", enum: ["small", "clear", "bad"] } } } },
    ending: text("Whether the last line pays off the opening, and whether it's cut too short or drags"),
    attention_score: { type: "number", description: "1 to 10: how likely a stranger swiping the feed stays past 3 seconds and to the end" },
    best_change: text("The one change that would raise it most"),
  },
};

async function check(dir) {
  const file = join(dir, "short.mp4");
  if (!existsSync(file)) throw new Error("It isn't rendered yet.");
  const small = videoForGemini(file, join(tmpdir(), `short-${process.pid}.mp4`));
  let up;
  try {
    up = await upload(small, "video/mp4");
    const r = await listen([{ type: "video", uri: up.uri, mime_type: up.mime_type }, "Watch this YouTube Short with its sound as a tough editor, before it's published. Report what you see and hear, with times in seconds. Don't praise, and don't invent problems: an empty list is fine."], { schema: CHECK });
    for (const f of ["check.json", "check.md"]) keepEarlier(join(dir, f));
    writeFileSync(join(dir, "check.json"), `${JSON.stringify(r, null, 1)}\n`);
    const title = (k) => k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
    const notes = Object.keys(CHECK.properties).filter((k) => !["problems", "attention_score"].includes(k) && r[k]);
    const md = `# Gemini's watch\n\nAttention: ${r.attention_score} of 10 (${r.model}).\n\n## Problems\n\n${r.problems.map((p) => `- ${p.at} (${p.severity}): ${p.problem} Fix: ${p.fix}`).join("\n") || "None."}\n\n${notes.map((k) => `## ${title(k)}\n\n${r[k]}`).join("\n\n")}\n`;
    writeFileSync(join(dir, "check.md"), md);
    console.log(md);
  } finally {
    rmSync(small, { force: true });
    if (up) await forget(up.name);
  }
}

// ---- The package ----

// The long video's title and link as they are on YouTube, where a title may have been
// changed since the Notion row.
async function longVideo(slug) {
  const row = (await publishedVideos()).find((v) => v.slug === slug);
  const id = videoIdOf(row?.link ?? "");
  if (!id) return null;
  const seen = snapshots().at(-1)?.snapshot.videos.find((v) => v.id === id);
  return { title: seen?.title ?? row.title, link: `https://youtu.be/${id}` };
}

async function pack(dir, base, slug) {
  const short = join(dir, "short.mp4");
  const about = readJson(join(dir, "upload.json"));
  if (!about?.title || !about.description) throw new Error(`Write ${dir}/upload.json first: title, description, and sources (what the script's facts rest on).`);
  if (!existsSync(short)) throw new Error("It isn't rendered yet.");
  for (const f of ["shots.json", "narration.wav"]) if (mtime(join(dir, f)) > mtime(short)) throw new Error(`${f} changed after the render. Render it again first.`);
  const { words, files, records, plan } = await planOf(dir, base);
  const missing = files.filter((f) => !records.has(f));
  if (missing.length) throw new Error(`No record of where these came from, so they can't be credited: ${missing.join(", ")}`);
  const cover = existsSync(join(dir, "thumbnail.jpg")) ? await thumbnailOf(dir, base) : null;
  if (cover && mtime(join(dir, "thumbnail.json")) > mtime(join(dir, "thumbnail.jpg"))) throw new Error("thumbnail.json changed after the thumbnail was drawn. Draw it again first (--thumbnail).");
  const pictures = [...new Map([...files.map((f) => [f, records.get(f)]), ...(cover ? cover.files.map((f, i) => [f, cover.pictures[i]]) : [])]).values()];
  const credits = [...(await creditsForPictures(pictures)), ...(about.credits ?? [])];
  const full = await longVideo(slug);
  const rule = "-".repeat(60);
  const description = [about.description, hashtagLine(about.hashtags), full && `The full story: ${full.link}`, ["Credits", ...credits].join("\n")].filter(Boolean).join("\n\n");
  if (about.title.length > 100) throw new Error(`The title is ${about.title.length} characters; YouTube takes 100.`);
  if (description.length > 5000) throw new Error(`The description is ${description.length} characters; YouTube takes 5,000.`);

  const out = join(dir, "package");
  mkdirSync(out, { recursive: true });
  for (const f of ["upload.txt", "sources.txt", "captions.srt"]) keepEarlier(join(out, f));
  rmSync(join(out, "thumbnail.jpg"), { force: true });
  if (cover) linkSync(join(dir, "thumbnail.jpg"), join(out, "thumbnail.jpg"));
  rmSync(join(out, "video.mp4"), { force: true });
  linkSync(short, join(out, "video.mp4"));
  writeFileSync(join(out, "captions.srt"), srtOf(words));
  writeFileSync(join(out, "sources.txt"), `${["What the script rests on:", ...(about.sources ?? []).map((s) => `- ${s}`), "", "Pictures:", ...pictures.map((r) => `- ${r.shows ?? r.title ?? (r.kind === "website" ? "The document or page shown" : r.file)}: ${r.pageURL ?? r.url ?? r.source ?? "?"}`)].join("\n")}\n`);
  const seconds = Math.round(words.at(-1).end + TAIL);
  writeFileSync(
    join(out, "upload.txt"),
    `${[
      `UPLOAD (SHORT): ${about.title}`,
      "Everything YouTube Studio asks for, in its order. The files named here are in this folder.",
      `Or tell Claude when it should go live: npm run upload -- "<title words>" --short=${basename(dir)} --at="YYYY-MM-DD HH:MM" sends all of this but the related video, and YouTube makes it public then.`,
      `1. VIDEO\nUpload video.mp4 (${seconds} seconds, vertical, so YouTube makes it a Short).`,
      `2. TITLE\n${about.title}${about.otherTitles?.length ? `\nOthers to choose from:\n${about.otherTitles.map((t) => `- ${t}`).join("\n")}` : ""}`,
      `3. DESCRIPTION (paste everything between the lines)\n${rule}\n${description}\n${rule}`,
      `4. RELATED VIDEO (this is the link viewers can tap; links in a Short's description can't be)\n${full ? `${full.title}\n${full.link}` : "The full video isn't on YouTube yet. Add it here once it is."}`,
      "5. AUDIENCE\nNo, it's not made for kids.",
      `6. ALTERED CONTENT (under Show more)\nYes. The narration is an AI voice${plan.music ? " and the background music is composed by AI" : ""} (ElevenLabs).`,
      "7. LANGUAGE, CAPTIONS AND CATEGORY (under Show more)\nEnglish. Category: Education. Captions: upload captions.srt, with timing.",
      ...(cover ? ["8. THUMBNAIL (once it's uploaded, on a computer)\nStudio > Content > Shorts, the pencil on this Short, then Thumbnail > Upload file: thumbnail.jpg. Save."] : []),
      ...(about.pinned ? [`${cover ? 9 : 8}. PINNED COMMENT (after it's public)\n${about.pinned}`] : []),
      `Then send Claude the link.`,
    ].join("\n\n")}\n`,
  );
  console.log(`Ready to upload: ${out}\n  video.mp4, ${cover ? "thumbnail.jpg, " : ""}upload.txt, captions.srt, sources.txt${full ? "" : "\n  The full video has no link in Notion yet, so upload.txt leaves a gap for it."}`);
}

async function main() {
  if (!video || !name) throw new Error("Which one? npm run short -- <video> <name>");
  const slug = slugFor(video);
  const base = videoDir(slug);
  const dir = join(base, "shorts", name);
  if (!existsSync(join(dir, "script.txt"))) throw new Error(`No script at ${dir}/script.txt.`);
  if (flag("voice")) return voice(dir);
  if (flag("plan")) return showPlan(dir, await planOf(dir, base));
  if (flag("check")) return check(dir);
  if (flag("thumbnail")) return thumbnail(dir, base);
  if (flag("package")) return pack(dir, base, slug);
  if (value("up")) {
    const id = videoIdOf(value("up"));
    if (!id) throw new Error(`That isn't a YouTube link: ${value("up")}`);
    // What it went up with, so its drop-offs can be matched to it whatever changes later.
    const again = readJson(join(dir, "youtube.json"));
    for (const f of ["props", "timing"]) {
      const kept = join(dir, `${f}-published.json`);
      if (existsSync(join(dir, `${f}.json`)) && !(again?.id === id && existsSync(kept))) copyFileSync(join(dir, `${f}.json`), kept);
    }
    writeFileSync(join(dir, "youtube.json"), `${JSON.stringify({ id, link: `https://youtube.com/shorts/${id}`, noted: again?.id === id ? again.noted : new Date().toISOString() }, null, 1)}\n`);
    return console.log(`Noted: ${slug}'s "${name}" Short is https://youtube.com/shorts/${id}`);
  }
  return render(dir, base);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
