// Checks for the timing code that has broken quietly before: where meeting clips
// sit and what moves after them, cuts, tag cues, sentences and scenes, and the
// labels of the checks after upload. Also the checks the channel reviews asked
// for: a script that strays from its main place, a tag over a name on a map, and
// how the performance report reads drops and reach. Plain code, no network, no Claude:
//
//   npm test
//
// After a change to anything visual, also run npm run test:render (a 20-second
// render compared frame by frame with a saved reference).
import assert from "node:assert/strict";
import { test } from "node:test";
import { cueAt, numberAt, spokenIn, tagPlace } from "../src/beats.mjs";
import { labelFor } from "../src/checkup.mjs";
import { fitClips } from "../src/inserts.mjs";
import { mapRetention, reachCoverage } from "../src/performance.mjs";
import { fitToSentences, parseScript, placeGaps, splitSentences, WORDS_PER_SECOND } from "../src/script.mjs";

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

// A paragraph of n words with no place in it.
const filler = (n) => Array.from({ length: n }, (_, i) => (i % 10 === 9 ? "away." : "away")).join(" ");

test("a script that goes more than two minutes without its main place is caught, and one that doesn't isn't", () => {
  const minute = Math.round(60 * WORDS_PER_SECOND);
  const away = parseScript(`### Hook\nHarwood said yes.\n\n${filler(3 * minute)}\n\nBack in Harwood, it was done.`);
  const gaps = placeGaps(away, ["Harwood"]);
  assert.equal(gaps.length, 1);
  assert.ok(gaps[0].seconds > 170 && gaps[0].seconds < 190, `about three minutes, got ${gaps[0].seconds}`);
  assert.equal(gaps[0].first.text.split(" ")[0], "away");
  const near = parseScript(`Harwood said yes.\n\n${filler(minute)}\n\nHarwood's school, the Harwood site.\n\n${filler(minute)}\n\nIn Harwood, done.`);
  assert.deepEqual(placeGaps(near, ["Harwood"]), []);
  // Another name for it counts too.
  assert.deepEqual(placeGaps(parseScript(`${filler(3 * minute)} the site.`), ["Harwood", "the site"]).length, 0);
});

// A flat satellite map (no zoom, no tilt room to spare) with one pin.
const satMap = (pin) => ({
  move: "map",
  startMpp: 10,
  endMpp: 10,
  levels: [{ mpp: 10, width: 3840, height: 2160 }],
  pins: [{ label: "Harwood Elementary", note: null, x: 0, y: 0, ...pin }],
  areas: [],
  context: [],
});

test("a tag that would cover a name on the map moves to the top, or is left out", () => {
  const tag = { text: "1 YES", note: "one town", at: 2, until: 4 };
  const frames = 150;
  // A pin well above the middle: the tag stays at the bottom.
  assert.deepEqual(tagPlace(tag, { ground: satMap({ y: 2000 }), frames }), { place: "bottom" });
  // A pin low in the frame, where the tag goes: it moves to the top.
  assert.deepEqual(tagPlace(tag, { ground: satMap({ y: -2400 }), frames }), { place: "top" });
  // ...unless the top is taken (a place's name at the top left, a logo at the top right).
  assert.deepEqual(tagPlace(tag, { ground: satMap({ y: -2400 }), frames, topLeft: true, topRight: true }), { place: null, covers: "Harwood Elementary" });
  // Not a map: nothing to cover.
  assert.deepEqual(tagPlace(tag, { ground: null, frames }), { place: "bottom" });
});

test("a drop over two steps of the retention curve is one drop", () => {
  // 100 viewers; 15 leave from 0:10 to 0:20 and 22 more by 0:30, then a slow leak.
  const watch = [1, 1, 0.85, 0.63, 0.6, 0.57, 0.54, 0.51, 0.48, 0.45, 0.42];
  const curve = watch.map((w, i) => ({ ratio: i / 10, watch: w }));
  const { drops, still } = mapRetention(curve, 100, null);
  near(drops[0].from, 10);
  near(drops[0].to, 30);
  assert.ok(Math.abs(drops[0].lost - 0.37) < 1e-9, `lost ${drops[0].lost}`);
  assert.equal(still["0:30"], 0.63);
});

test("reach days count the video's full Pacific days the reports cover", () => {
  // Up on Nov 24 (Pacific), seen on the morning of Dec 3: Nov 24 to Dec 2 is 9 days.
  assert.deepEqual(reachCoverage("2026-11-24T15:00:00Z", ["2026-11-29", "2026-12-02"], new Date("2026-12-03T18:00:00Z")), { covered: 2, of: 9 });
  // Up yesterday afternoon: its one day so far.
  assert.deepEqual(reachCoverage("2026-12-02T18:00:00Z", ["2026-12-02"], new Date("2026-12-03T18:00:00Z")), { covered: 1, of: 1 });
  // Up today: nothing to cover yet.
  assert.deepEqual(reachCoverage("2026-12-03T17:00:00Z", ["2026-12-02"], new Date("2026-12-03T18:00:00Z")), { covered: 0, of: 0 });
});
