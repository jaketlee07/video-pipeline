// Room after numbers. ElevenLabs often runs straight from a date or a figure into
// the next words ("In 2008, the village's mayor…" with under 0.2 s between), and
// the owner hears it as rushed, in every take of the 2026-12-09 voice test. These
// find such spots in a paragraph's word timings and say how much silence to add, so
// the narration gets its room without voicing anything again.

// The least gap, in seconds as played, after a number that ends a phrase (a comma,
// colon, semicolon or dash) or a sentence.
export const NUMBER_ROOM = { phrase: 0.35, sentence: 0.55 };

const SCALE = /^(hundred|thousand|million|billion|trillion|percent)\b/i;
const hasDigit = (word) => /\d/.test(word);

/**
 * How a word ends a number, if it does: "phrase" or "sentence", or null. A number
 * is a word with a digit ("2008,", "$4.2", "40%.") or a scale word right after one
 * ("4.2 million,", "12 percent.").
 */
export function numberEnding(word, previous = "") {
  const ending = /[.!?]["'”’)]*$/.test(word) ? "sentence" : /[,;:—–-]["'”’)]*$/.test(word) ? "phrase" : null;
  if (!ending) return null;
  const isNumber = hasDigit(word) || (SCALE.test(word) && hasDigit(previous));
  return isNumber ? ending : null;
}

// The comma inside a date ("January 14th, 2026") isn't a pause: a day of the month
// right before a year.
const DAY = /^\d{1,2}(st|nd|rd|th)?,$/i;
const YEAR = /^\d{4}\b/;

/**
 * Silence to add inside one paragraph. `words` are { text, start, end } in seconds,
 * in order, with `voiced`, when its last letter or digit ends, if known. Returns
 * [{ at, add, from, to, voiced }]: `at` is a time in the gap after the number, `add`
 * the seconds of silence to put there, and `from`–`to` the stretch to look in for
 * the quietest moment (quietSpot), since the word timings are only close. From
 * `voiced` to `to` is the narrator's own pause (quietMiddle).
 */
export function numberPauses(words, room = NUMBER_ROOM) {
  const pauses = [];
  for (let i = 0; i < words.length - 1; i++) {
    const ending = numberEnding(words[i].text, words[i - 1]?.text);
    if (!ending) continue;
    if (DAY.test(words[i].text) && YEAR.test(words[i + 1].text)) continue;
    const gap = Math.max(0, words[i + 1].start - words[i].end);
    const add = room[ending] - gap;
    if (add > 0.02) {
      pauses.push({
        at: words[i].end + gap / 2,
        add: Math.round(add * 1000) / 1000,
        from: Math.max(0, words[i].end - SEARCH_PAST),
        to: words[i + 1].start + SEARCH_PAST,
        voiced: Math.max(0, (words[i].voiced ?? words[i].end) - SEARCH_PAST),
      });
    }
  }
  return pauses;
}

// How far past the word timings to look for quiet, in seconds.
const SEARCH_PAST = 0.03;
// The loudest a 10 ms stretch of 16-bit audio can be and still count as quiet
// enough to put silence in (about -40 dBFS). Where the narrator runs straight on
// from a number, nothing in the gap is this quiet, and silence put there chops
// a word: 13 spots in the Six Flags narration (2026-12-14) before this check.
export const QUIET_LEVEL = 330;
const WINDOW = 0.01;
const STEP = 0.002;

/**
 * The quietest 10 ms in `from`–`to` (seconds) of 16-bit mono PCM (a Buffer, little
 * endian). Returns { at, level }: the middle of that stretch and its RMS level.
 */
export function quietSpot(pcm, sampleRate, from, to) {
  const total = pcm.length >> 1;
  const width = Math.round(WINDOW * sampleRate);
  const first = Math.max(0, Math.round(from * sampleRate));
  const last = Math.min(total - width, Math.round(to * sampleRate) - width);
  const step = Math.max(1, Math.round(STEP * sampleRate));
  let best = { at: (from + to) / 2, level: Infinity };
  for (let start = first; start <= Math.max(first, last); start += step) {
    let sum = 0;
    for (let k = start; k < start + width && k < total; k++) {
      const v = pcm.readInt16LE(k * 2);
      sum += v * v;
    }
    const level = Math.sqrt(sum / width);
    if (level < best.level) best = { at: (start + width / 2) / sampleRate, level };
  }
  return best;
}

/**
 * The middle of the longest quiet stretch in `from`–`to`, or null if there's none.
 * ElevenLabs counts the pause after a number as its comma's, so a word's end is
 * nearly the next word's start, and silence put at the quietest moment there split
 * the next word's first breath off it (a blip before "a month" in the Ticketmaster
 * narration, 2026-12-15). The middle of the pause is clear of both words.
 */
export function quietMiddle(pcm, sampleRate, from, to) {
  let best = null;
  let start = null;
  for (let t = from; t <= to + STEP; t += STEP) {
    const quiet = t + WINDOW <= to && quietSpot(pcm, sampleRate, t, t + WINDOW).level <= QUIET_LEVEL;
    if (quiet) start ??= t;
    else if (start !== null) {
      const end = t - STEP + WINDOW;
      if (!best || end - start > best.end - best.start) best = { start, end };
      start = null;
    }
  }
  return best && (best.start + best.end) / 2;
}

/** Seconds added at or before `time` by `pauses`: how far a later moment moves. */
export const shiftAt = (pauses, time) => pauses.reduce((sum, p) => (p.at <= time ? sum + p.add : sum), 0);
