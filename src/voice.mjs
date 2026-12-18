// Narration (guide stage 5): the narrator reads the approved script one paragraph
// per request, and ElevenLabs' character timings give every sentence, word and
// scene its start and end in the audio. Writes media/<slug>/narration.wav and
// timing.json, then checks the narration against the script (src/listen.mjs).
//
//   npm run voice                      the row with Status "Approved"
//   npm run voice -- walmart           the row with "walmart" in its title
//   npm run voice -- walmart --sample  just the first three paragraphs, to sample.wav
//   npm run voice -- walmart --skip-claims
//                                      voice even with claims the log marks ❌, once
//                                      you've checked them yourself
//
// First it brings the claims log up to date (src/claims.mjs: only paragraphs
// changed since the last check go to Claude, cents) and stops while any claim
// is a mismatch or unsourced, so a wrong number never costs credits.
//
// Each paragraph's audio is kept in media/<slug>/voice/, so a rerun only pays for
// paragraphs that are new or changed. A word the voice gets wrong is respelled for
// it alone in media/<slug>/say.json (src/say.mjs).
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VOICE_MODEL, VOICE_SETTINGS, speak, voiceId } from "./elevenlabs.mjs";
import { checkNarration } from "./listen.mjs";
import { checkVoice } from "./voice-check.mjs";
import { blockingClaims, briefFor, checkClaims, CLAIMS_AFTER, claimsSection, describeClaim } from "./claims.mjs";
import { prompt, totalSpent } from "./claude.mjs";
import { APPROVED, findVideo, getMarkdown, pageSection, setSection } from "./notion.mjs";
import { videoDir } from "./paths.mjs";
import { NUMBER_ROOM, QUIET_LEVEL, numberEnding, numberPauses, quietMiddle, quietSpot, shiftAt } from "./pauses.mjs";
import { respell, sayings } from "./say.mjs";
import { parseScript, splitSentences } from "./script.mjs";

const args = process.argv.slice(2);
const force = args.includes("--force");
const sample = args.includes("--sample");
const skipClaims = args.includes("--skip-claims");
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;

const SAMPLE_RATE = 44100;
const SAMPLE_PARAGRAPHS = 3;
// How much faster than ElevenLabs' delivery the narration plays. 1: its own pace with
// the livelier settings, about 145 words a minute. Until 2026-12-09 it was 1.12
// (about 170, nearer the 180 to 215 of the channels this one is modelled on), but in
// a voice test the owner heard that as rushed and chose the natural pace. Applied
// when the paragraphs are joined, so changing it and rerunning costs no credits.
const SPEED = 1;
// Silence between paragraphs, between parts of the script, and before a paragraph
// marked [pause] or [long pause] (a beat before a reveal), in seconds.
const PARAGRAPH_PAUSE = 0.3;
const PART_PAUSE = 1.1;
const BEAT_PAUSE = { pause: 1.3, "long pause": 2.2 };
// ElevenLabs only stitches onto requests under two hours old.
const STITCH_MAX_AGE_MS = 110 * 60 * 1000;

const round = (seconds) => Math.round(seconds * 1000) / 1000;
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

// Decodes an MP3 to 16-bit mono PCM at SAMPLE_RATE, sped up by SPEED (pitch kept).
const decode = (file) =>
  execFileSync("ffmpeg", ["-v", "error", "-i", file, ...(SPEED === 1 ? [] : ["-af", `atempo=${SPEED}`]), "-f", "s16le", "-ac", "1", "-ar", String(SAMPLE_RATE), "-"], {
    maxBuffer: 1 << 30,
  });
const silence = (seconds) => Buffer.alloc(Math.round(seconds * SAMPLE_RATE) * 2);

// Fades the 5 ms either side of byte offset `cut` in 16-bit PCM, in place, so the
// silence put there starts and ends without a click.
const FADE = Math.round(0.005 * SAMPLE_RATE);
function fadeAround(pcm, cut) {
  const at = cut >> 1;
  const total = pcm.length >> 1;
  for (let k = 0; k < FADE; k++) {
    const gain = k / FADE;
    const before = at - 1 - k;
    const after = at + k;
    if (before >= 0) pcm.writeInt16LE(Math.round(pcm.readInt16LE(before * 2) * gain), before * 2);
    if (after < total) pcm.writeInt16LE(Math.round(pcm.readInt16LE(after * 2) * gain), after * 2);
  }
}

// YouTube plays videos at about -14 LUFS: it turns louder ones down but never turns
// quieter ones up. Measures the narration, then applies one fixed gain to reach it,
// keeping peaks under -1.5 dB. The narration is mono and the video plays it on both
// stereo channels, which measures 3 dB louder, so the mono target is -17.
function normalizeLoudness(inPath, outPath) {
  const target = "I=-17:TP=-1.5:LRA=11";
  const measured = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-i", inPath, "-af", `loudnorm=${target}:print_format=json`, "-f", "null", "-"], {
    encoding: "utf8",
  }).stderr;
  const m = JSON.parse(measured.slice(measured.lastIndexOf("{"), measured.lastIndexOf("}") + 1));
  const apply = `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", inPath, "-af", apply, "-ar", String(SAMPLE_RATE), "-ac", "1", "-c:a", "pcm_s16le", outPath]);
  return Number(m.input_i);
}

// 16-bit mono PCM as a WAV file.
function wav(pcm) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

async function main() {
  const video = await findVideo(query, "Approved");
  if (!APPROVED.includes(video.status) && !force) {
    throw new Error(`"${video.title}" is "${video.status}". Approve the script in Notion first, or add --force.`);
  }
  const dir = videoDir(video.slug);
  const planPath = join(dir, "scenes.json");
  if (!existsSync(planPath)) throw new Error(`"${video.title}" has no scenes yet. Run npm run scenes first.`);
  const plan = JSON.parse(readFileSync(planPath, "utf8"));
  const paragraphs = readFileSync(join(dir, "narration.txt"), "utf8").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  // The audio has to match what the scenes were planned on, and what's on the page.
  const sentences = splitSentences(paragraphs.map((text) => ({ part: null, text })));
  if (sentences.map((s) => s.text).join("\n") !== plan.sentences.map((s) => s.text).join("\n")) {
    throw new Error("narration.txt and scenes.json don't match. Run npm run scenes again.");
  }
  const markdown = await getMarkdown(video.id);
  const page = parseScript(pageSection(markdown, "Script") ?? "");
  const onPage = page.map((p) => p.text);
  if (onPage.join("\n") !== paragraphs.join("\n")) {
    throw new Error("The script on the Notion page changed after its scenes were planned. Run npm run scenes again, then this.");
  }

  // Every claim checked against the brief before any credits are spent.
  if (!sample && !skipClaims) {
    const claims = await checkClaims({ dir, brief: briefFor(markdown, dir), paragraphs: page, system: prompt("channel") });
    if (claims.checked) {
      await setSection(video.id, "Claims", claimsSection(claims), { after: CLAIMS_AFTER });
      console.log(`Claims log: checked ${claims.checked} new or changed paragraph${claims.checked === 1 ? "" : "s"} (Claude, about $${totalSpent().toFixed(2)}).`);
    }
    const blocking = blockingClaims(claims);
    if (blocking.length) {
      const one = blocking.length === 1;
      throw new Error(
        `Not voicing: ${blocking.length} claim${one ? "" : "s"} in the script ${one ? "doesn't" : "don't"} match the brief or ${one ? "has" : "have"} no source there:\n${blocking.map((c) => `  ${describeClaim(c)}`).join("\n")}\nFix the script on the page (or the Brief, if it was wrong), then run this again. Or check them yourself and add --skip-claims.`,
      );
    }
  }

  const voiceDir = join(dir, "voice");
  mkdirSync(voiceDir, { recursive: true });
  const say = sayings(dir);
  const chunks = paragraphs.map((text, i) => {
    const { sent, restore } = respell(text, say);
    const key = createHash("sha256").update(JSON.stringify([VOICE_MODEL, voiceId, VOICE_SETTINGS, sent])).digest("hex").slice(0, 16);
    return {
      text,
      sent,
      restore,
      part: plan.sentences[sentences.findIndex((s) => s.paragraph === i)].part,
      beat: page[i].beat,
      audioPath: join(voiceDir, `${key}.mp3`),
      metaPath: join(voiceDir, `${key}.json`),
    };
  });
  const todo = sample ? chunks.slice(0, SAMPLE_PARAGRAPHS) : chunks;
  const meta = (chunk) => (existsSync(chunk.metaPath) ? JSON.parse(readFileSync(chunk.metaPath, "utf8")) : null);
  const voiced = (chunk) => existsSync(chunk.audioPath) && meta(chunk) !== null;

  const fresh = todo.filter((c) => !voiced(c)).length;
  console.log(
    `Narrating "${video.title}": ${todo.length} paragraphs${fresh < todo.length ? ` (${todo.length - fresh} already voiced)` : ""}, ` +
      `${todo.filter((c) => !voiced(c)).reduce((n, c) => n + c.text.length, 0).toLocaleString("en-US")} characters to voice...`,
  );
  let credits = 0;
  for (const [i, chunk] of todo.entries()) {
    if (voiced(chunk)) continue;
    // Stitch onto the paragraphs just before this one, if they were voiced recently.
    const previousRequestIds = [];
    for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
      const m = meta(chunks[j]);
      if (!m?.requestId || Date.now() - m.createdAt > STITCH_MAX_AGE_MS) break;
      previousRequestIds.unshift(m.requestId);
    }
    let result;
    try {
      result = await speak({ text: chunk.sent, previousText: chunks[i - 1]?.text, nextText: chunks[i + 1]?.text, previousRequestIds });
    } catch (err) {
      const done = todo.filter(voiced).length;
      throw new Error(`${err.message}\n${done} of ${todo.length} paragraphs are voiced and saved; run this again to continue from paragraph ${i + 1}.`);
    }
    const alignment = chunk.restore(result.alignment);
    if (alignment?.characters.join("") !== chunk.text) throw new Error(`ElevenLabs' timings for paragraph ${i + 1} don't match its text.`);
    writeFileSync(chunk.audioPath, result.audio);
    writeFileSync(
      chunk.metaPath,
      `${JSON.stringify({ text: chunk.text, model: VOICE_MODEL, voiceId, settings: VOICE_SETTINGS, requestId: result.requestId, createdAt: Date.now(), alignment })}\n`,
    );
    credits += result.credits;
    console.log(`  ${i + 1}/${todo.length} voiced (${result.credits} credits)`);
  }

  // Join the paragraphs with pauses, give numbers their room (src/pauses.mjs), and
  // place every sentence and word on the timeline.
  const audio = [];
  const timedSentences = [];
  const words = [];
  const room = { spots: 0, seconds: 0, skipped: 0 };
  let time = 0;
  let previous = null; // how the paragraph before ended
  const toSamples = (seconds) => Math.round(seconds * SAMPLE_RATE) / SAMPLE_RATE;
  for (const [i, chunk] of todo.entries()) {
    const pcm = decode(chunk.audioPath);
    const length = pcm.length / 2 / SAMPLE_RATE;
    // ElevenLabs' timings are for its own pace, so they shrink by SPEED. Its last
    // timings can run a few hundredths of a second past the audio.
    const { character_start_times_seconds: starts, character_end_times_seconds: ends } = meta(chunk).alignment;
    const local = (seconds) => Math.min(seconds / SPEED, length);
    const spoken = [...chunk.text.matchAll(/\S+/g)].map((w) => ({
      text: w[0],
      start: local(starts[w.index]),
      end: local(ends[w.index + w[0].length - 1]),
      voiced: local(ends[w.index + Math.max(0, w[0].search(/[^\p{L}\p{N}]*$/u) - 1)]),
    }));
    // Each silence goes in the middle of the narrator's own pause (`cut`), or
    // nowhere if they ran straight on and there's no quiet near the gap (`at`,
    // which the timeline shifts from).
    const pauses = [];
    for (const p of numberPauses(spoken)) {
      const spot = quietSpot(pcm, SAMPLE_RATE, p.from, p.to);
      if (spot.level > QUIET_LEVEL) room.skipped++;
      else pauses.push({ at: spot.at, cut: quietMiddle(pcm, SAMPLE_RATE, p.voiced, p.to) ?? spot.at, add: toSamples(p.add) });
    }

    if (i > 0) {
      let pause = Math.max(chunk.part === todo[i - 1].part ? PARAGRAPH_PAUSE : PART_PAUSE, BEAT_PAUSE[chunk.beat] ?? 0);
      // A paragraph that ends on a number gets its room too.
      const gap = previous.tail + pause + (spoken[0]?.start ?? 0);
      if (previous.endsOnNumber && gap < NUMBER_ROOM.sentence) {
        pause += NUMBER_ROOM.sentence - gap;
        room.spots++;
        room.seconds += NUMBER_ROOM.sentence - gap;
      }
      const quiet = silence(pause);
      audio.push(quiet);
      time += quiet.length / 2 / SAMPLE_RATE;
    }
    const at = (seconds) => {
      const t = local(seconds);
      return round(time + t + shiftAt(pauses, t));
    };
    let from = 0;
    for (const s of sentences.filter((x) => x.paragraph === i)) {
      const first = chunk.text.indexOf(s.text, from);
      if (first === -1) throw new Error(`Couldn't find sentence ${s.id} in its paragraph.`);
      from = first + s.text.length;
      timedSentences.push({ id: s.id, start: at(starts[first]), end: at(ends[from - 1]) });
      for (const w of s.text.matchAll(/\S+/g)) {
        const start = first + w.index;
        words.push({ text: w[0], sentence: s.id, start: at(starts[start]), end: at(ends[start + w[0].length - 1]) });
      }
    }
    let cursor = 0;
    for (const p of pauses) {
      const cut = Math.round(p.cut * SAMPLE_RATE) * 2;
      fadeAround(pcm, cut);
      audio.push(pcm.subarray(cursor, cut), silence(p.add));
      cursor = cut;
    }
    audio.push(pcm.subarray(cursor));
    const added = pauses.reduce((sum, p) => sum + p.add, 0);
    room.spots += pauses.length;
    room.seconds += added;
    time += length + added;
    const last = spoken.at(-1);
    previous = { tail: length - (last?.end ?? length), endsOnNumber: Boolean(last && numberEnding(last.text, spoken.at(-2)?.text)) };
  }
  if (room.spots) console.log(`  Room after numbers: ${room.spots} spot${room.spots === 1 ? "" : "s"} lengthened, ${room.seconds.toFixed(1)} s added`);
  if (room.skipped) console.log(`  Left as voiced: ${room.skipped} spot${room.skipped === 1 ? "" : "s"} after a number with no quiet moment to add room in`);
  const duration = round(time);
  const outName = sample ? "sample.wav" : "narration.wav";
  const raw = join(tmpdir(), `video-pipeline-${process.pid}.wav`);
  writeFileSync(raw, wav(Buffer.concat(audio)));
  try {
    const before = normalizeLoudness(raw, join(dir, outName));
    console.log(`  Loudness: raised from ${before} LUFS toward YouTube's -14 LUFS`);
  } finally {
    rmSync(raw, { force: true });
  }

  if (sample) {
    console.log(`\nSample: media/${video.slug}/sample.wav (${clock(duration)}). ElevenLabs credits used: ${credits.toLocaleString("en-US")}`);
    console.log(`Listen: open media/${video.slug}/sample.wav\nThe full run reuses these paragraphs.`);
    return;
  }

  // Each scene starts halfway through the pause before its first sentence.
  const sentenceTime = new Map(timedSentences.map((s) => [s.id, s]));
  const starts = plan.scenes.map((scene, i) => {
    if (i === 0) return 0;
    const first = sentenceTime.get(scene.sentences[0]);
    const before = sentenceTime.get(scene.sentences[0] - 1);
    return round((before.end + first.start) / 2);
  });
  const scenes = plan.scenes.map((scene, i) => ({ id: scene.id, start: starts[i], end: starts[i + 1] ?? duration }));

  writeFileSync(
    join(dir, "timing.json"),
    `${JSON.stringify(
      { title: video.title, slug: video.slug, voice: { id: voiceId, model: VOICE_MODEL, settings: VOICE_SETTINGS, speed: SPEED, numberRoom: NUMBER_ROOM }, voicedAt: new Date().toISOString(), audio: outName, duration, scenes, sentences: timedSentences, words },
      null,
      2,
    )}\n`,
  );

  const longest = scenes.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
  console.log(`
Done: "${video.title}" is narrated.
  Audio: media/${video.slug}/narration.wav (${clock(duration)})
  Paragraphs: ${chunks.length} (${fresh} newly voiced, ${chunks.length - fresh} reused)
  ElevenLabs credits used: ${credits.toLocaleString("en-US")}
  Timing: ${scenes.length} scenes, ${timedSentences.length} sentences and ${words.length} words; longest scene ${(longest.end - longest.start).toFixed(1)} s (scene ${longest.id})
  Saved: media/${video.slug}/timing.json
  Listen: open media/${video.slug}/narration.wav`);

  // Whisper checks the narration says what the script says.
  try {
    await checkNarration(video, dir);
  } catch (err) {
    console.log(`\nNarration check failed (${err.message}); run npm run listen to try again.`);
  }

  // Gemini listens to how it's said, when there's a key for it.
  try {
    console.log("");
    await checkVoice(video, dir);
  } catch (err) {
    console.log(`\nVoice check skipped (${err.message}); run npm run voice-check to try again.`);
  }
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
