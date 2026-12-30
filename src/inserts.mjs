// Fits the clips with their own sound (src/clips.mjs) into the narration. Each
// plays after the narration words it names, with a breath either side, and the
// narration picks up after it (skipping its own reading of the same quote, when
// the clip replaces one). Everything after a clip moves later by its length: the
// words, the sentences and the scenes. A scene boundary at the clip moves to
// the clip's last frame, so the next picture starts fresh as the clip ends.
import { execFileSync } from "node:child_process";
import { join } from "node:path";

// Silence before and after each clip, in seconds.
export const BREATH = 0.35;
const plainWord = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const SENTENCE_END = /[.!?]["'”’)]*$/;

function findWords(words, phrase, from = 0) {
  const cue = phrase.split(/\s+/).map(plainWord).filter(Boolean);
  if (!cue.length) return null;
  for (let i = from; i + cue.length <= words.length; i++) {
    if (cue.every((c, k) => plainWord(words[i + k].text) === c)) return { first: i, last: i + cue.length - 1 };
  }
  return null;
}

// Where each clip goes, and which stretches of narration are cut. Returns
// { timing, overlays, speech, cuts } with `timing` moved to make room (or close
// up), `overlays` the clips to draw (seconds), and `speech` every spoken word,
// the narrator's and the clips', for the music to duck under.
//
// A cut ({ from, through }: the first and last few words of the stretch, copied
// from the narration) takes whole sentences out of the voiced narration without
// voicing it again: the pause before them stays, the one after goes. A cut from
// inside a sentence to its end keeps both pauses, so the next sentence doesn't
// run on from a comma.
export function fitClips(timing, clips, log = console.log, edits = []) {
  if (!clips.length && !edits.length) return { timing, overlays: [], speech: timing.words, cuts: [] };
  const words = timing.words;
  const cuts = [];
  for (const clip of clips) {
    const after = findWords(words, clip.after);
    if (!after) {
      log(`  Clip ${clip.id}: "${clip.after}" isn't in the narration, so it's left out.`);
      continue;
    }
    const at = words[after.last].end;
    let resume = at;
    if (clip.replace) {
      const quote = findWords(words, clip.replace, after.last + 1);
      if (quote && quote.first <= after.last + 2) resume = words[quote.last].end;
      else log(`  Clip ${clip.id}: the quote it replaces doesn't follow "${clip.after}", so the narration keeps it.`);
    }
    cuts.push({ clip, at, resume, length: BREATH + clip.duration + BREATH });
  }
  for (const edit of edits) {
    const from = findWords(words, edit.from);
    const through = from && findWords(words, edit.through, from.first);
    if (!from || !through) {
      log(`  Cut "${edit.from} … ${edit.through}" isn't in the narration, so nothing is cut there.`);
      continue;
    }
    const next = words[through.last + 1];
    // Cutting a sentence's last clause took its closing pause too: "…chain, | Their
    // announcement" kept 0.08 s between them (Party City, 2026-12-29).
    const before = words[from.first - 1];
    const clause = before && !SENTENCE_END.test(before.text) && SENTENCE_END.test(words[through.last].text);
    cuts.push({ clip: null, at: words[from.first].start, resume: next && !clause ? next.start : words[through.last].end, length: 0, edit });
  }
  cuts.sort((a, b) => a.at - b.at);
  // Where the narration's next word starts after each clip or cut.
  for (const c of cuts) c.next = words.find((w) => w.start >= c.resume - 0.01)?.start ?? c.resume;

  // Narration time to video time. `boundary`: a scene edge from just before a
  // clip to the narrator's next word moves to the clip's last frame, so the scene
  // before carries on under the clip and the next starts fresh as it ends (not a
  // breath later, which flashed the picture behind the clip).
  const shift = (t, boundary = false) => {
    let offset = 0;
    for (const c of cuts) {
      if (t <= c.at - (boundary ? 0.3 : 0)) break;
      if (t < c.resume || (boundary && t <= Math.max(c.resume, c.next))) return c.at + offset + c.length - (boundary && c.clip ? BREATH : 0);
      offset += c.length - (c.resume - c.at);
    }
    return t + offset;
  };
  const skipped = (w) => cuts.some((c) => w.start >= c.at && w.start < c.resume);
  const moved = {
    ...timing,
    duration: shift(timing.duration),
    voicedAt: `${timing.voicedAt}+edits:${cuts.map((c) => `${c.clip?.id ?? "cut"}@${c.at.toFixed(2)}-${c.resume.toFixed(2)}/${c.clip?.duration ?? 0}`).join(",")}`,
    words: words.filter((w) => !skipped(w)).map((w) => ({ ...w, start: shift(w.start), end: shift(w.end) })),
    sentences: (timing.sentences ?? []).map((s) => ({ ...s, start: shift(s.start, true), end: shift(s.end, true) })),
    scenes: timing.scenes.map((s) => ({ ...s, start: shift(s.start, true), end: shift(s.end, true) })),
  };
  const overlays = [];
  let offset = 0;
  for (const c of cuts) {
    if (c.clip) {
      const from = c.at + offset + BREATH;
      overlays.push({ ...c.clip, from, words: c.clip.words.map((w) => ({ ...w, start: from + w.start, end: from + w.end })) });
    }
    offset += c.length - (c.resume - c.at);
  }
  const speech = [...moved.words, ...overlays.flatMap((o) => o.words)].sort((a, b) => a.start - b.start);
  return { timing: moved, overlays, speech, cuts };
}

// The narration with each clip's sound in its place, as one WAV at `out`.
export function mixNarration(dir, timing, cuts, out) {
  const [rate, channels] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate,channels", "-of", "csv=p=0", join(dir, timing.audio)], { encoding: "utf8" })
    .trim()
    .split(",")
    .map(Number);
  const layout = channels === 1 ? "mono" : "stereo";
  const inputs = ["-i", join(dir, timing.audio), ...cuts.filter((c) => c.clip).flatMap((c) => ["-i", join(dir, c.clip.audio)])];
  const parts = [];
  const labels = [];
  let from = 0;
  const withClips = cuts.filter((c) => c.clip);
  cuts.forEach((c, k) => {
    parts.push(`[0:a]atrim=start=${from}:end=${c.at},asetpts=PTS-STARTPTS[n${k}]`);
    labels.push(`[n${k}]`);
    if (c.clip) {
      const ms = Math.round(BREATH * 1000);
      parts.push(`[${withClips.indexOf(c) + 1}:a]aresample=${rate},aformat=sample_fmts=fltp:channel_layouts=${layout},adelay=${ms}:all=1,apad=pad_dur=${BREATH}[c${k}]`);
      labels.push(`[c${k}]`);
    }
    from = c.resume;
  });
  parts.push(`[0:a]atrim=start=${from},asetpts=PTS-STARTPTS[tail]`);
  labels.push("[tail]");
  const normalize = labels.map((l, i) => `${l}aformat=sample_fmts=fltp:sample_rates=${rate}:channel_layouts=${layout}[m${i}]`);
  const filter = [...parts, ...normalize, `${labels.map((_, i) => `[m${i}]`).join("")}concat=n=${labels.length}:v=0:a=1[out]`].join(";");
  execFileSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", filter, "-map", "[out]", "-c:a", "pcm_s16le", out]);
}
