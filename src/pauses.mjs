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

/**
 * Silence to add inside one paragraph. `words` are { text, start, end } in seconds,
 * in order. Returns [{ at, add }]: `at` is a time in the gap after the number (where
 * the audio is quiet), `add` the seconds of silence to put there.
 */
export function numberPauses(words, room = NUMBER_ROOM) {
  const pauses = [];
  for (let i = 0; i < words.length - 1; i++) {
    const ending = numberEnding(words[i].text, words[i - 1]?.text);
    if (!ending) continue;
    const gap = Math.max(0, words[i + 1].start - words[i].end);
    const add = room[ending] - gap;
    if (add > 0.02) pauses.push({ at: words[i].end + gap / 2, add: Math.round(add * 1000) / 1000 });
  }
  return pauses;
}

/** Seconds added at or before `time` by `pauses`: how far a later moment moves. */
export const shiftAt = (pauses, time) => pauses.reduce((sum, p) => (p.at <= time ? sum + p.add : sum), 0);
