// Turns the "## Script" section of a video's Notion page into narration.
// ### headings name the parts, "> " lines are notes for Jake, and every other
// line is a paragraph the narrator reads. A paragraph starting with [pause] or
// [long pause] gets a beat of silence before it.
import { unescapeMarkdown } from "./notion.mjs";

// Markdown to plain spoken text: keep link text, drop emphasis and escapes.
function spoken(line) {
  return unescapeMarkdown(
    line
      .replace(/^([-*+]|\d+\.)\s+/, "")
      .replace(/(?<!\\)\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/(?<![\w\\])([*_])(.+?)\1(?!\w)/g, "$2"),
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function parseScript(scriptMarkdown) {
  const paragraphs = [];
  let part = "Intro";
  let pending = null;
  for (const raw of scriptMarkdown.split("\n")) {
    const line = raw.trim();
    // Skip blanks, notes, and Notion's own tags such as <empty-block/>.
    if (!line || line.startsWith(">") || /^<[^>]+\/>$/.test(line)) continue;
    if (/^#{1,6}\s/.test(line)) {
      part = spoken(line.replace(/^#+\s*/, ""));
      continue;
    }
    const text = spoken(line);
    const beat = text.match(BEAT)?.[1].toLowerCase() ?? pending;
    pending = null;
    // A marker on a line of its own applies to the next paragraph.
    if (!text.replace(BEAT, "")) {
      pending = beat;
      continue;
    }
    paragraphs.push({ part, text: text.replace(BEAT, ""), raw: line, beat });
  }
  return paragraphs;
}

// The beat marker at the start of a paragraph, as Jake sees it in Notion.
export const BEAT = /^\[(pause|long pause)\]\s*/i;

// Paragraphs with [bracketed notes], which the narrator would read aloud.
export const bracketNotes = (paragraphs) => paragraphs.filter((p) => /\[[^\]]*\]/.test(p.text));

// The segmenter treats "Dr." or "U.S." as a sentence end; pieces ending like this get rejoined.
const ABBREVIATION = /\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|Inc|Co|Corp|Ltd|Mt|Ft|No|[A-Z])\.$/;

export function splitSentences(paragraphs) {
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  const sentences = [];
  for (const [paragraph, { part, text }] of paragraphs.entries()) {
    const pieces = [];
    for (const { segment } of segmenter.segment(text)) {
      const piece = segment.trim();
      if (!piece) continue;
      if (pieces.length && ABBREVIATION.test(pieces.at(-1))) pieces[pieces.length - 1] += ` ${piece}`;
      else pieces.push(piece);
    }
    for (const sentence of pieces) {
      sentences.push({ id: sentences.length + 1, part, paragraph, text: sentence, words: wordCount(sentence) });
    }
  }
  return sentences;
}

export const wordCount = (text) => text.split(/\s+/).filter(Boolean).length;

// Makes scenes ({ first, last } sentence numbers) cover sentences 1..count exactly
// once and in order, moving any boundaries that are off. Returns how many moved.
export function fitToSentences(scenes, count) {
  const fitted = [];
  let next = 1;
  let repaired = 0;
  for (const scene of [...scenes].sort((a, b) => a.first - b.first)) {
    if (next > count) {
      repaired++;
      continue;
    }
    const last = Math.min(Math.max(scene.last, next), count);
    if (scene.first !== next || scene.last !== last) repaired++;
    fitted.push({ ...scene, first: next, last });
    next = last + 1;
  }
  if (!fitted.length) throw new Error("Claude returned no scenes.");
  if (next <= count) {
    fitted.at(-1).last = count;
    repaired++;
  }
  return { scenes: fitted, repaired };
}

// The narrator's pace in the voice step: about 145 words a minute at its natural
// speed (170 until 2026-12-09, when the 1.12× speed-up was dropped).
export const WORDS_PER_SECOND = 2.42;

// The longest a script should go without naming its main place (lesson 6): the
// screen follows the narration, and viewers drift once the place has been gone a
// while. Every published video broke it, the data center's in four cuts running,
// so the draft is checked for it rather than the review.
export const PLACE_GAP_SECONDS = 120;

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Stretches of a script that go more than `limit` seconds, at the narrator's
 * pace, without naming the main place. `names` are the ways the narration names
 * it ("Harwood", "the Harwood site"). Returns them longest first, each as
 * { from, to, seconds, first, last }: times in seconds from the start, and the
 * sentences that open and close the stretch.
 */
export function placeGaps(paragraphs, names, limit = PLACE_GAP_SECONDS) {
  const patterns = names
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(n)}(?![\\p{L}\\p{N}])`, "iu"));
  if (!patterns.length) return [];
  let clock = 0;
  const timed = splitSentences(paragraphs).map((s) => {
    const start = clock;
    clock += s.words / WORDS_PER_SECOND;
    return { ...s, start, end: clock, names: patterns.some((p) => p.test(s.text)) };
  });
  const gaps = [];
  let since = 0;
  let stretch = [];
  const close = (to) => {
    if (stretch.length && to - since > limit) gaps.push({ from: since, to, seconds: to - since, first: stretch[0], last: stretch.at(-1) });
  };
  for (const s of timed) {
    if (!s.names) {
      stretch.push(s);
      continue;
    }
    close(s.start);
    since = s.end;
    stretch = [];
  }
  close(clock);
  return gaps.sort((a, b) => b.seconds - a.seconds);
}
