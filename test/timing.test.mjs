// Checks for the timing code that has broken quietly before: where meeting clips
// sit and what moves after them, cuts, tag cues, sentences and scenes, and the
// labels of the checks after upload. Plain code, no network, no Claude:
//
//   npm test
//
// After a change to anything visual, also run npm run test:render (a 20-second
// render compared frame by frame with a saved reference).
import assert from "node:assert/strict";
import { test } from "node:test";
import { cueAt, numberAt, spokenIn } from "../src/beats.mjs";
import { labelFor } from "../src/checkup.mjs";
import { fitClips } from "../src/inserts.mjs";
import { fitToSentences, parseScript, splitSentences } from "../src/script.mjs";

const BREATH = 0.35; // src/inserts.mjs
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-9, `${message ?? ""} expected ${b}, got ${a}`);

// "The vote passed. Then they sued." in two scenes, with a half-second gap.
function narration() {
  const words = [
    ["The", 0, 0.2],
    ["vote", 0.2, 0.5],
    ["passed.", 0.5, 1.0],
    ["Then", 1.5, 1.8],
    ["they", 1.8, 2.0],
    ["sued.", 2.0, 2.5],
  ].map(([text, start, end]) => ({ text, start, end }));
  return {
    duration: 3,
    voicedAt: "test",
    words,
    sentences: [
      { start: 0, end: 1.0 },
      { start: 1.5, end: 2.5 },
    ],
    scenes: [
      { id: 1, start: 0, end: 1.5 },
      { id: 2, start: 1.5, end: 3 },
    ],
  };
}
const clip = (over) => ({ id: "c1", after: "vote passed", replace: null, duration: 4, words: [{ text: "Aye", start: 0.1, end: 0.4 }], ...over });
const quiet = () => {};

test("no clips and no cuts leave the timing alone", () => {
  const timing = narration();
  const out = fitClips(timing, [], quiet, []);
  assert.equal(out.timing, timing);
  assert.equal(out.overlays.length, 0);
});

test("a clip makes room for itself and a breath either side", () => {
  const { timing, overlays } = fitClips(narration(), [clip()], quiet);
  const length = BREATH + 4 + BREATH;
  near(overlays[0].from, 1.0 + BREATH, "the clip starts a breath after its cue:");
  near(overlays[0].words[0].start, 1.0 + BREATH + 0.1, "the clip's own words move with it:");
  near(timing.words[2].end, 1.0, "words before the clip stay put:");
  near(timing.words[3].start, 1.5 + length, "words after it move by its length:");
  near(timing.duration, 3 + length);
});

test("the next scene starts on the clip's last frame, not a breath later (the flash after clips)", () => {
  const { timing, overlays } = fitClips(narration(), [clip()], quiet);
  const clipEnds = overlays[0].from + 4;
  near(timing.scenes[0].end, clipEnds, "the scene before carries on under the clip until it ends:");
  near(timing.scenes[1].start, clipEnds, "the next scene starts as the clip ends:");
});

test("a clip that replaces a quote drops the narrator's reading of it", () => {
  const { timing } = fitClips(narration(), [clip({ after: "The vote", replace: "passed" })], quiet);
  assert.ok(!timing.words.some((w) => w.text === "passed."));
  near(timing.words.find((w) => w.text === "Then").start, 1.5 + (BREATH + 4 + BREATH) - (1.0 - 0.5));
});

test("two clips add up", () => {
  const { timing, overlays } = fitClips(narration(), [clip(), clip({ id: "c2", after: "they sued", duration: 2 })], quiet);
  const first = BREATH + 4 + BREATH;
  near(overlays[1].from, 2.5 + first + BREATH);
  near(timing.duration, 3 + first + (BREATH + 2 + BREATH));
});

test("a clip whose cue isn't in the narration is left out, and says so", () => {
  const said = [];
  const { overlays, timing } = fitClips(narration(), [clip({ after: "not in the script" })], (m) => said.push(m));
  assert.equal(overlays.length, 0);
  assert.equal(said.length, 1);
  near(timing.words[3].start, 1.5);
});

test("a cut takes whole sentences out and closes the gap", () => {
  const { timing } = fitClips(narration(), [], quiet, [{ from: "Then they", through: "sued" }]);
  assert.deepEqual(
    timing.words.map((w) => w.text),
    ["The", "vote", "passed."],
  );
  near(timing.duration, 3 - (2.5 - 1.5));
});

test("tag cues are found by their words, whatever the case and punctuation", () => {
  const said = spokenIn(narration().words, 0, 3);
  near(cueAt(said, "Vote PASSED"), 0.2);
  near(cueAt(said, "sued"), 2.0);
  assert.equal(cueAt(said, "never said"), null);
  assert.equal(cueAt(said, ""), null);
});

test("numbers are found as said: digits at any scale, words, and nothing", () => {
  const words = ["Amazon", "got", "113", "million", "dollars,", "12.7", "percent,", "quadrupled,", "and", "not", "a", "cent"].map((text, i) => ({ text, start: i, end: i + 0.5 }));
  const said = spokenIn(words, 0, 99);
  near(numberAt(said, 113_000_000), 2);
  near(numberAt(said, 12.7), 5);
  near(numberAt(said, 4), 7);
  near(numberAt(said, 0), 9);
  assert.equal(numberAt(said, 326), null);
});

test("sentences split at full stops but not after abbreviations", () => {
  const sentences = splitSentences([{ part: "Hook", text: "The U.S. Census counted 954 people in St. Louis. Then it closed." }]);
  assert.deepEqual(
    sentences.map((s) => s.text),
    ["The U.S. Census counted 954 people in St. Louis.", "Then it closed."],
  );
  assert.deepEqual(
    sentences.map((s) => s.id),
    [1, 2],
  );
});

test("scenes are fitted to cover every sentence once, in order", () => {
  const { scenes, repaired } = fitToSentences(
    [
      { first: 1, last: 2 },
      { first: 2, last: 4 },
      { first: 6, last: 7 },
    ],
    7,
  );
  assert.deepEqual(
    scenes.map((s) => [s.first, s.last]),
    [
      [1, 2],
      [3, 4],
      [5, 7],
    ],
  );
  assert.equal(repaired, 2);
});

test("the script's notes are skipped, parts named, and [pause] kept as a beat", () => {
  const paragraphs = parseScript("### Hook\n> A note for the owner\nFirst line.\n\n[pause] Second line.\n### The Vote\nThird line.");
  assert.deepEqual(
    paragraphs.map((p) => [p.part, p.text, p.beat ?? null]),
    [
      ["Hook", "First line.", null],
      ["Hook", "Second line.", "pause"],
      ["The Vote", "Third line.", null],
    ],
  );
});

test("checks after upload are labeled by the video's age", () => {
  assert.deepEqual(
    [0.7, 2, 4, 7, 12, 28, 40].map(labelFor),
    ["day-1", "48h", "day-4", "7d", "day-12", "28d", "day-40"],
  );
});
