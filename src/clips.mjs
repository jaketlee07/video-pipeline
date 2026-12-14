// Clips with their own sound from official recordings of the meetings in a
// story (a resident at public comment, a company's rep at the hearing, the vote
// itself), played in the video in place of narration for a few seconds. The
// narration pauses for each one (or skips its own reading of the same quote), so
// the viewer hears the real person. src/render.mjs fits them in.
//
// Recordings go in media/<slug>/recordings/: the city's or county's own
// download, or the town's YouTube channel (yt-dlp) when that's the only copy.
// If YouTube asks to confirm it isn't a bot, stop; never get around it.
//
//   npm run clips -- walmart --transcribe   Whisper (on this Mac, free) writes a
//                                           transcript of each recording, with times
//   npm run clips -- walmart --suggest      Claude reads the transcripts and the
//                                           script and suggests clips, in
//                                           clips/suggested.json, to check by ear
//   npm run clips -- walmart                cuts the clips listed in
//                                           clips/sources.json (copy the ones you
//                                           want from suggested.json) and writes
//                                           clips/clips.json for the render; then
//                                           Gemini watches and listens to each cut
//   npm run clips -- walmart --check        only that check, of the clips as cut
//
// Gemini's check (clips/check.json) hears what Claude can't: a cut that starts or
// ends inside a word or a breath, how long the quiet after the last word is (about
// 0.8 s in all, with the render's own pause, reads best), caption words that don't match what's said, burned-in
// captions or logos to crop, and sound trouble. It changes nothing: listen at the
// times it gives, then set `to`, `skip`, `crop` or `captions` in sources.json.
// Official meeting recordings are public, so they're fine to send. A few cents.
//
// A clip in sources.json:
//   { id, recording: "recordings/x.mp4", from: 3725.4, to: 3741.0,
//     speaker: "Gabby Bryan" | null, role: "TeraWulf" | "Lansing resident",
//     where: "Lansing Town Board public hearing · Nov 17, 2026",
//     source: "Town of Lansing",
//     skip: [[3731.45, 3732.85]] (optional: stretches inside it to leave out, like a dropout),
//     crop: [0.06, 0, 0.88, 0.88] (optional: x, y, width, height as shares of the
//       frame, the part to keep, for a recording with captions or a logo burned in),
//     picture: "recordings/x-slide.png" (for a recording with sound only, like an
//       earnings call: the still shown while it plays, pushing in slowly),
//     after: "words copied exactly from the narration, the clip plays after them",
//     replace: "the narration's own reading of the same words, skipped" | null }
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, prompt, totalSpent } from "./claude.mjs";
import { loadEnv } from "./env.mjs";
import { BREATH } from "./inserts.mjs";
import { listen } from "./gemini.mjs";
import { transcribe, whisperInstalled } from "./listen.mjs";
import { findVideo } from "./notion.mjs";
import { videoDir, workingTitle } from "./paths.mjs";

const args = process.argv.slice(2);
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;
const MEDIA = /\.(mp4|m4v|mov|webm|mkv|m4a|mp3|wav)$/i;
// A little of the room before and after the words, faded, so a clip doesn't start
// or stop mid-breath.
const PAD = 0.3;
const FADE = 0.15;
const FADE_OUT = 0.08;
// Clip audio is levelled to sit with the narration.
const LOUDNESS = -14;

const stamp = (t) => {
  const s = Math.floor(t);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

// The transcript as lines a person (or Claude) can read: a new line at each pause
// of a second or more, or every 40 words, each with its start time in seconds.
function readable(words) {
  const lines = [];
  let line = null;
  for (const w of words) {
    if (!line || w.start - line.end >= 1 || line.words.length >= 40) lines.push((line = { start: w.start, end: w.end, words: [] }));
    line.words.push(w.text);
    line.end = w.end;
  }
  return lines.map((l) => `[${l.start.toFixed(1)} ${stamp(l.start)}] ${l.words.join(" ")}`).join("\n");
}

async function transcribeAll(dir, narration) {
  if (!whisperInstalled()) throw new Error("Whisper isn't installed: brew install whisper-cpp");
  const recordings = join(dir, "recordings");
  const files = existsSync(recordings) ? readdirSync(recordings).filter((f) => MEDIA.test(f)) : [];
  if (!files.length) throw new Error(`No recordings in media/<slug>/recordings/ yet.`);
  for (const f of files) {
    const out = join(recordings, `${basename(f, extname(f))}.words.json`);
    if (existsSync(out)) continue;
    const words = await transcribe(join(recordings, f), narration, f);
    writeFileSync(out, JSON.stringify(words));
    writeFileSync(join(recordings, `${basename(f, extname(f))}.txt`), `${readable(words)}\n`);
    console.log(`  ${f}: ${words.length.toLocaleString("en-US")} words, transcript in recordings/${basename(f, extname(f))}.txt`);
  }
}

const Suggestions = z.object({
  clips: z.array(
    z.object({
      recording: z.string().describe("The recording's file name, as listed"),
      from: z.number().describe("Seconds into the recording where the speaker's words start"),
      to: z.number().describe("Seconds where they end"),
      speaker: z.string().nullable().describe("Their name, only for an official or a company's representative who says it or is named on the record; null for a resident"),
      role: z.string().describe("Who they are, in a few words, like 'TeraWulf' or 'Lansing resident'"),
      words: z.string().describe("What they say in the clip, from the transcript"),
      after: z.string().describe("Two to six words copied exactly from the narration, ending a sentence, after which the clip plays"),
      replace: z.string().nullable().describe("When the narration reads out these same words as a quote: that quote copied exactly from the narration, which the clip plays instead of; otherwise null"),
      why: z.string().describe("One sentence: what it adds that narration can't"),
    }),
  ),
});

async function suggest(dir, video, narration) {
  const recordings = join(dir, "recordings");
  const transcripts = readdirSync(recordings)
    .filter((f) => f.endsWith(".txt"))
    .map((f) => {
      const media = readdirSync(recordings).find((m) => MEDIA.test(m) && basename(m, extname(m)) === basename(f, ".txt"));
      return `## ${media}\n${readFileSync(join(recordings, f), "utf8")}`;
    });
  if (!transcripts.length) throw new Error("No transcripts yet: run with --transcribe first.");
  const reply = await ask({
    label: "clip suggestions",
    system: prompt("channel"),
    user: prompt("clips", { title: workingTitle(video), narration, transcripts: transcripts.join("\n\n") }),
    format: betaZodOutputFormat(Suggestions),
    maxTokens: 16000,
  });
  const { clips } = Suggestions.parse(JSON.parse(reply));
  const out = clips.map((c, i) => ({ id: `clip-${i + 1}`, recording: `recordings/${c.recording}`, ...c }));
  mkdirSync(join(dir, "clips"), { recursive: true });
  writeFileSync(join(dir, "clips", "suggested.json"), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`
Done: ${out.length} suggested clips in media/${video.slug}/clips/suggested.json:
${out.map((c) => `  ${c.id}: ${c.recording} ${stamp(c.from)}–${stamp(c.to)} (${Math.round(c.to - c.from)} s), ${c.speaker ?? c.role}: "${c.words.slice(0, 90)}"`).join("\n")}
  Claude cost: about $${totalSpent().toFixed(2)}
  Listen to each, then copy the ones to use into clips/sources.json and run npm run clips again.`);
}

// The part of the frame to keep, as an ffmpeg filter: a recording's own burned-in
// captions under ours read as two sets at once.
const crop = (c) => (c.crop ? `,crop=iw*${c.crop[2]}:ih*${c.crop[3]}:iw*${c.crop[0]}:ih*${c.crop[1]}` : "");

// Cuts one clip from its recording: from a little before `from` to a little
// after `to`, leaving out any `skip` stretches ([start, end] in the recording's
// seconds, like a dropout in its sound), as a 1920×1080 video and a levelled
// WAV. Returns { length } in seconds.
// The cut video runs a few frames past its sound (its last frame held), so the
// render, rounding to whole frames, never plays past its end.
const SPARE = 0.1;

function cutClip(dir, input, c, file, audio) {
  const from = Math.max(0, c.from - PAD);
  const soundOnly = !hasPicture(input);
  if (soundOnly && !c.picture) throw new Error(`${c.recording} has sound only: give clip ${c.id} a \`picture\` to show while it plays.`);
  const end = c.to + PAD;
  const keep = [];
  let at = from;
  for (const [a, b] of [...(c.skip ?? [])].sort((x, y) => x[0] - y[0])) {
    if (a > at) keep.push([at, Math.min(a, end)]);
    at = Math.max(at, b);
  }
  if (at < end) keep.push([at, end]);
  const length = keep.reduce((sum, [a, b]) => sum + b - a, 0);
  const rel = keep.map(([a, b]) => [a - from, b - from]);
  const join2 = (kind) =>
    rel.map(([a, b], i) => (kind === "v" ? `[0:v]trim=start=${a}:end=${b},setpts=PTS-STARTPTS[v${i}]` : `[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS[a${i}]`)).join(";") +
    `;${rel.map((_, i) => `[${kind}${i}]`).join("")}concat=n=${rel.length}:v=${kind === "v" ? 1 : 0}:a=${kind === "a" ? 1 : 0}`;
  if (soundOnly) {
    // The still, pushed in 4% over the clip (drawn at twice the size, so the move doesn't step).
    const frames = Math.ceil((length + SPARE) * 30);
    execFileSync("ffmpeg", [
      "-v", "error", "-y", "-loop", "1", "-framerate", "30", "-t", String(length), "-i", join(dir, c.picture),
      "-vf", `scale=3840:2160:force_original_aspect_ratio=decrease,pad=3840:2160:(ow-iw)/2:(oh-ih)/2:color=0x0E1420,zoompan=z='1+0.04*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,format=yuv420p`,
      "-frames:v", String(frames), "-an", "-c:v", "libx264", "-crf", "18", "-preset", "medium", join(dir, file),
    ]);
  } else {
    execFileSync("ffmpeg", [
      "-v", "error", "-y", "-ss", String(from), "-t", String(end - from), "-i", input,
      "-filter_complex", `${join2("v")}${crop(c)},scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0E1420,fps=30,tpad=stop_mode=clone:stop_duration=${SPARE},format=yuv420p[out]`,
      "-map", "[out]", "-an", "-c:v", "libx264", "-crf", "18", "-preset", "medium", join(dir, file),
    ]);
  }
  execFileSync("ffmpeg", [
    "-v", "error", "-y", "-ss", String(from), "-t", String(end - from), "-i", input,
    "-filter_complex", `${join2("a")},highpass=f=80,loudnorm=I=${LOUDNESS}:TP=-1.5:LRA=11,afade=t=in:d=${FADE},afade=t=out:st=${Math.max(0, length - FADE_OUT)}:d=${FADE_OUT}[out]`,
    "-map", "[out]", "-ar", "44100", "-ac", "1", join(dir, audio),
  ]);
  return { length, soundOnly };
}

// Whether a recording has a picture (an earnings call is often sound only).
const hasPicture = (input) =>
  execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=index", "-of", "csv=p=0", input], { encoding: "utf8" }).trim() !== "";

// The first quiet moment (20 ms at least 25 dB under the loudest nearby, and
// under -38 dB) from a little before `t` to 0.7 s after it, in the recording's
// seconds; `t` itself if there's none.
function quietAfter(input, t) {
  const from = Math.max(0, t - 0.1);
  const run = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-ss", String(from), "-t", "0.8", "-i", input, "-vn", "-ac", "1", "-af", "astats=metadata=1:reset=1:length=0.02,ametadata=print:key=lavfi.astats.Overall.RMS_level", "-f", "null", "-"],
    { encoding: "utf8" },
  );
  const levels = [...`${run.stdout}${run.stderr}`.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === "-inf" ? -120 : Number(m[1])));
  if (!levels.length) return t;
  const loud = Math.max(...levels);
  const i = levels.findIndex((db, k) => k * 0.02 >= 0.06 && db < Math.min(-38, loud - 25));
  return i < 0 ? t : Math.round((from + i * 0.02 + 0.01) * 100) / 100 - PAD + 0.12;
}

// A moment in the recording as a time in the cut clip, allowing for the stretches skipped.
function clipTime(c, t) {
  const from = Math.max(0, c.from - PAD);
  const skipped = (c.skip ?? []).reduce((sum, [a, b]) => sum + Math.max(0, Math.min(t, b) - a), 0);
  return Math.round((t - from - skipped) * 100) / 100;
}

// Cuts each clip: 1920×1080 video at 30 fps (letterboxed if it isn't 16:9), and
// its sound, cleaned of rumble and levelled, as a WAV the render mixes in.
async function cut(dir, video) {
  const sourcesPath = join(dir, "clips", "sources.json");
  if (!existsSync(sourcesPath)) throw new Error(`No media/${video.slug}/clips/sources.json yet: run with --suggest, then copy the clips to use there.`);
  const sources = JSON.parse(readFileSync(sourcesPath, "utf8"));
  const clips = [];
  for (const c of sources) {
    const input = join(dir, c.recording);
    if (!existsSync(input)) throw new Error(`${c.recording} isn't there.`);
    const file = `clips/${c.id}.mp4`;
    const audio = `clips/${c.id}.wav`;
    // The cut ends in the quiet just after `to` (between words), so it never
    // clips a word or catches the start of the next one.
    const to = c.snap === false ? c.to : quietAfter(input, c.to);
    const cut = cutClip(dir, input, { ...c, to }, file, audio);
    cut.words = (await transcribe(join(dir, audio), c.words ?? "", `clip ${c.id}`)).filter((w) => w.end <= cut.length + 0.2);
    if (Math.abs(to - c.to) > 0.05) console.log(`  ${c.id}: ends ${(to - c.to).toFixed(2)} s from the time given, in the quiet between words`);
    // Captions checked by hand (`captions`: [start, end, "word"] in the recording's
    // seconds) win over Whisper's, which misses short words like a roll call's "Aye."
    if (c.captions?.length) cut.words = c.captions.map(([a, b, text]) => ({ text, start: clipTime(c, a), end: clipTime(c, b) })).filter((w) => w.start >= 0 && w.start <= cut.length);
    clips.push({ id: c.id, file, audio, duration: Math.round(cut.length * 1000) / 1000, words: cut.words, speaker: c.speaker ?? null, role: c.role ?? null, where: c.where ?? null, source: c.source ?? null, soundOnly: cut.soundOnly, after: c.after, replace: c.replace ?? null });
    console.log(`  ${c.id}: ${Math.round(cut.length)} s, ${cut.words.length} words${c.skip?.length ? `, ${c.skip.length} gap${c.skip.length > 1 ? "s" : ""} taken out` : ""}`);
  }
  writeFileSync(join(dir, "clips", "clips.json"), `${JSON.stringify(clips, null, 2)}\n`);
  console.log(`
Done: ${clips.length} clips cut, ${Math.round(clips.reduce((sum, c) => sum + c.duration, 0))} s in all.
  Saved: media/${video.slug}/clips/clips.json
  Next: npm run render (the narration pauses for each clip)`);
}

const CHECK = {
  type: "object",
  properties: {
    clips: {
      type: "array",
      items: {
        type: "object",
        properties: {
          clip: { type: "integer", description: "The clip's number" },
          start: { type: "string", enum: ["clean", "cut"], description: "cut: it begins inside a word or a breath, or on the end of someone else's words" },
          end: { type: "string", enum: ["clean", "cut"], description: "cut: it stops inside a word or a breath, or catches the start of the next words" },
          quietAfter: { type: "number", description: "Seconds of quiet after the last word, to the clip's end" },
          wrongWords: {
            type: "array",
            items: {
              type: "object",
              properties: { at: { type: "number", description: "Seconds into the clip" }, caption: { type: "string" }, said: { type: "string" } },
              required: ["at", "caption", "said"],
            },
            description: "Caption words that differ from what's said; empty when they match",
          },
          burnedIn: { type: "string", description: "Captions, a logo or a ticker burned into the picture, and where; empty when none" },
          sound: { type: "string", description: "Sound trouble a viewer would notice (a dropout, crosstalk, a cough, the mic cutting out), with the second; empty when clear" },
          speaker: { type: "string", description: "Who's seen while they talk, in a few words (the speaker, the board, a slide, an empty podium)" },
        },
        required: ["clip", "start", "end", "quietAfter", "wrongWords", "burnedIn", "sound", "speaker"],
      },
    },
  },
  required: ["clips"],
};

// A clip's video and sound together, small: 640 px wide, mono.
function clipForGemini(dir, c, out) {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(dir, c.file), "-i", join(dir, c.audio), "-map", "0:v", "-map", "1:a", "-vf", "scale=640:-2,fps=10", "-c:v", "libx264", "-preset", "veryfast", "-crf", "32", "-c:a", "aac", "-ac", "1", "-b:a", "64k", "-shortest", out]);
  return readFileSync(out);
}

// Gemini watches and listens to each cut clip and writes clips/check.json.
async function check(dir) {
  if (!loadEnv().GEMINI_API_KEY) return console.log("  (No GEMINI_API_KEY in .env, so the clips weren't checked by ear.)");
  const clips = JSON.parse(readFileSync(join(dir, "clips", "clips.json"), "utf8"));
  console.log(`Gemini is watching and listening to ${clips.length} ${clips.length === 1 ? "clip" : "clips"}...`);
  const parts = [
    "You're checking short clips cut from official recordings (public meetings, a company's own calls), for a documentary YouTube video. Each plays in place of the narration for a few seconds, so its edges and captions must be clean. For each clip: does it start and end cleanly, between words and breaths? How many seconds of quiet follow the last word? Do our caption words (given with their times) match what's said, word for word? Is anything burned into the picture? Any sound trouble? Who's on screen? Listen closely; report only what you hear and see.",
  ];
  const tmp = join(dir, "clips", ".check");
  mkdirSync(tmp, { recursive: true });
  clips.forEach((c, i) => {
    parts.push(`Clip ${i + 1} (${c.id}, ${c.duration} s): ${c.speaker ?? c.role ?? "a speaker"}${c.where ? `, ${c.where}` : ""}. Our captions: ${c.words.map((w) => `[${w.start.toFixed(1)}] ${w.text}`).join(" ")}`);
    parts.push({ type: "video", data: clipForGemini(dir, c, join(tmp, `${c.id}.mp4`)).toString("base64"), mime_type: "video/mp4" });
  });
  parts.push("Now report on each clip, by its number.");
  const reply = await listen(parts, { schema: CHECK });
  spawnSync("rm", ["-rf", tmp]);
  const report = reply.clips.map((r) => ({ id: clips[r.clip - 1]?.id, ...r })).filter((r) => r.id);
  writeFileSync(join(dir, "clips", "check.json"), `${JSON.stringify({ model: reply.model, checked: new Date().toISOString(), clips: report }, null, 2)}
`);
  for (const r of report) {
    const issues = [
      r.start === "cut" && "starts mid-word or mid-breath",
      r.end === "cut" && "ends mid-word or mid-breath",
      // The render adds BREATH after each clip; about 0.8 s in all reads best.
      (r.quietAfter + BREATH < 0.55 || r.quietAfter + BREATH > 1.5) && `${(r.quietAfter + BREATH).toFixed(1)} s from the last word to the narration (about 0.8 reads best)`,
      ...r.wrongWords.map((w) => `at ${w.at.toFixed(1)} s the caption says "${w.caption}", Gemini hears "${w.said}"`),
      r.burnedIn && `burned in: ${r.burnedIn}`,
      r.sound && `sound: ${r.sound}`,
    ].filter(Boolean);
    console.log(`  ${r.id}: ${issues.length ? issues.join("; ") : "clean"} (on screen: ${r.speaker})`);
  }
  console.log(`  Saved: clips/check.json (${reply.model}). Listen at those times before changing sources.json; Gemini can mishear too.`);
}

async function main() {
  const video = await findVideo(query, "Approved");
  const dir = videoDir(video.slug);
  const narration = existsSync(join(dir, "narration.txt")) ? readFileSync(join(dir, "narration.txt"), "utf8") : "";
  if (args.includes("--transcribe")) return transcribeAll(dir, narration);
  if (args.includes("--suggest")) return suggest(dir, video, narration);
  if (args.includes("--check")) return check(dir);
  await cut(dir, video);
  await check(dir).catch((err) => console.log(`  Gemini couldn't check the clips: ${err.message.split("\n")[0]}`));
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
