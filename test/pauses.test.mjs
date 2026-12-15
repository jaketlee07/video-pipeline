// Room after numbers in the narration (src/pauses.mjs): which words end a number,
// how much silence each gets, and how later times move. Plain code:
//
//   npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { NUMBER_ROOM, QUIET_LEVEL, numberEnding, numberPauses, quietMiddle, quietSpot, shiftAt } from "../src/pauses.mjs";

test("a number ends a phrase or a sentence only at punctuation", () => {
  assert.equal(numberEnding("2008,"), "phrase");
  assert.equal(numberEnding("2009."), "sentence");
  assert.equal(numberEnding("40%."), "sentence");
  assert.equal(numberEnding("$4.2"), null); // no punctuation after it: the figure goes on
  assert.equal(numberEnding("million,", "$4.2"), "phrase");
  assert.equal(numberEnding("percent.", "12"), "sentence");
  assert.equal(numberEnding("million,", "several"), null); // a scale word needs a digit before it
  assert.equal(numberEnding("largest."), null);
  assert.equal(numberEnding("1990s,”"), "phrase");
});

// "In 2008, the village's mayor announced the mall would close. It went dark in 2009. Eight years later…"
// with take B's gaps: 0.18 s after "2008," and 0.6 s after "2009.".
const words = [
  { text: "In", start: 0, end: 0.2 },
  { text: "2008,", start: 0.25, end: 0.97 },
  { text: "the", start: 1.15, end: 1.25 },
  { text: "close.", start: 3.0, end: 3.5 },
  { text: "It", start: 3.9, end: 4.0 },
  { text: "2009.", start: 5.0, end: 5.6 },
  { text: "Eight", start: 6.2, end: 6.5 },
];

test("short gaps after numbers are lengthened, long ones left alone", () => {
  const pauses = numberPauses(words);
  assert.equal(pauses.length, 1);
  assert.equal(pauses[0].add, Math.round((NUMBER_ROOM.phrase - 0.18) * 1000) / 1000);
  assert.ok(pauses[0].at > 0.97 && pauses[0].at < 1.15, "the silence goes in the gap, not inside a word");
});

test("later times move by the silence added before them", () => {
  const pauses = numberPauses(words);
  assert.equal(shiftAt(pauses, 0.5), 0);
  assert.equal(shiftAt(pauses, 1.15), pauses[0].add);
  assert.equal(shiftAt(pauses, 6.2), pauses[0].add);
});

test("the last word of a paragraph gets nothing here (the paragraph pause covers it)", () => {
  assert.deepEqual(numberPauses([{ text: "It", start: 0, end: 0.1 }, { text: "2009.", start: 0.2, end: 0.8 }]), []);
});

test("the comma inside a date gets no pause, but the one after the year does", () => {
  const date = [
    { text: "On", start: 0, end: 0.1 },
    { text: "January", start: 0.2, end: 0.6 },
    { text: "14th,", start: 0.65, end: 1.0 },
    { text: "2026,", start: 1.05, end: 1.9 },
    { text: "Six", start: 1.95, end: 2.1 },
  ];
  const pauses = numberPauses(date);
  assert.equal(pauses.length, 1);
  assert.ok(pauses[0].at > 1.9 && pauses[0].at < 1.95, "after the year, not between the day and the year");
});

// A second of 16-bit mono at 1,000 samples a second: loud speech, a quiet stretch
// from 0.40 to 0.46 s, then speech again.
const RATE = 1000;
const pcm = Buffer.alloc(RATE * 2);
for (let i = 0; i < RATE; i++) pcm.writeInt16LE(i >= 400 && i < 460 ? 3 : i % 2 ? 6000 : -6000, i * 2);

test("silence goes at the quietest moment near the gap", () => {
  const spot = quietSpot(pcm, RATE, 0.35, 0.5);
  assert.ok(spot.at >= 0.4 && spot.at <= 0.46, `quiet at ${spot.at}`);
  assert.ok(spot.level <= QUIET_LEVEL);
});

test("silence goes in the middle of the narrator's own pause, clear of both words", () => {
  const middle = quietMiddle(pcm, RATE, 0.3, 0.6);
  assert.ok(Math.abs(middle - 0.43) < 0.006, `middle at ${middle}`);
  assert.equal(quietMiddle(pcm, RATE, 0.1, 0.3), null);
  // The pause counts as the comma's, so it starts where the digits end.
  const [p] = numberPauses([
    { text: "2025,", start: 0, end: 0.45, voiced: 0.4 },
    { text: "a", start: 0.46, end: 0.5 },
  ]);
  assert.ok(p.voiced < 0.4 && p.voiced < p.from);
});

test("where the narrator runs straight on, there's no quiet moment to use", () => {
  const spot = quietSpot(pcm, RATE, 0.1, 0.3);
  assert.ok(spot.level > QUIET_LEVEL);
});
