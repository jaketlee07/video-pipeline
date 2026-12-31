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
import { respell } from "../src/say.mjs";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { changeNames } from "../src/aerial.mjs";
import { carryHandEdits, cueAt, graphicSpan, mergePlan, namedBy, namedLabels, numberAt, shotsToPlan, spokenIn, tagPlace, tagProblem } from "../src/beats.mjs";
import { labelFor, testDue } from "../src/checkup.mjs";
import { fitClips } from "../src/inserts.mjs";
import { launchDay, launchText, mapRetention, reachCoverage, timelineOf, topTraffic, viewsText } from "../src/performance.mjs";
import { asPicture, drawable } from "../src/scenes.mjs";
import { fitToSentences, parseScript, placeGaps, splitSentences, WORDS_PER_SECOND } from "../src/script.mjs";
import { planSplits, repeatedLibrary } from "../src/splits.mjs";
import { creditsAt } from "../remotion/photoCredits.js";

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

test("a cut of a sentence's last clause keeps the pause before the next sentence", () => {
  const base = narration();
  base.words.splice(2, 1, { text: "passed,", start: 0.5, end: 0.8 }, { text: "barely.", start: 0.85, end: 1.0 });
  const { timing } = fitClips(base, [], quiet, [{ from: "barely", through: "barely" }]);
  assert.deepEqual(timing.words.map((w) => w.text), ["The", "vote", "passed,", "Then", "they", "sued."]);
  // The comma's 0.05 s and the sentence's 0.5 s both stay before "Then".
  near(timing.words[3].start - timing.words[2].end, 0.05 + 0.5);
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

test("numbers said in several words are read whole, and a year isn't summed", () => {
  const words = ["a", "chain", "of", "forty-two", "stores,", "four", "hundred", "thousand", "dollars,", "eight", "hundred", "fifty", "thousand,", "in", "twenty", "twenty-six"].map((text, i) => ({ text, start: i, end: i + 0.5 }));
  const said = spokenIn(words, 0, 99);
  near(numberAt(said, 42), 3);
  near(numberAt(said, 400), 5);
  near(numberAt(said, 400_000), 5);
  near(numberAt(said, 850_000), 9);
  near(numberAt(said, 20), 14);
  assert.equal(numberAt(said, 46), null);
});

test("a full graphic never leaves its shot showing for a split second", () => {
  // Six Flags 4:45: a 13 s card, the graphic in at 7 s, out at 12.5 s, the card back for half a second.
  assert.deepEqual(graphicSpan({ at: 7.04, place: "full" }, 13.04), { at: 7.04, until: 13.29 });
  // Six Flags 10:44: the page for 0.6 s, then the graphic: it starts with the shot.
  assert.deepEqual(graphicSpan({ at: 0.6, place: "full" }, 12), { at: 0, until: 5.5 });
  // Room on both sides: as cued, for 5.5 s.
  assert.deepEqual(graphicSpan({ at: 3, place: "full" }, 14), { at: 3, until: 8.5 });
  // Up until its last number has been said.
  assert.deepEqual(graphicSpan({ at: 3, place: "full", lastSaid: 9 }, 14), { at: 3, until: 10.5 });
  // A side graphic keeps its cue (the shot shows beside it), and holds to a key line close after it.
  assert.deepEqual(graphicSpan({ at: 0.6, place: "side" }, 20, 7.5), { at: 0.6, until: 7.4 });
});

test("numbers said with a fraction: point and digits, and a half", () => {
  const words = ["leverage", "of", "five", "point", "eight", "times,", "eight", "point", "six", "two", "five", "percent,", "sixty-eight", "and", "a", "half", "percent,", "six", "point", "one", "billion"].map((text, i) => ({ text, start: i, end: i + 0.5 }));
  const said = spokenIn(words, 0, 99);
  near(numberAt(said, 5.8), 2);
  near(numberAt(said, 8.625), 6);
  near(numberAt(said, 68.5), 12);
  near(numberAt(said, 6.1e9), 17);
  assert.equal(numberAt(said, 5.9), null);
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
  // Over named prints, whose names are along the bottom, it goes to the top.
  assert.deepEqual(tagPlace(tag, { ground: null, frames, captions: true }), { place: "top" });
});

test("a building shown in 3D keeps tags off it once its outline is drawn", () => {
  const frames = 300;
  const change = { kind: "change", build: "rise", site: { x0: 0.25, x1: 0.75, y0: 0.33, y1: 0.67 }, wipeAt: 90, intro: true };
  // Before the outline draws, nothing to cover.
  assert.deepEqual(tagPlace({ text: "~3,500", note: "jobs", at: 0.2, until: 1 }, { change, frames }), { place: "bottom" });
  // Once it stands, the building fills the middle and reaches down to where a tag
  // goes: the tag can't go at the bottom.
  const later = tagPlace({ text: "~3,500", note: "jobs", at: 5, until: 7 }, { change, frames });
  assert.notEqual(later.place, "bottom");
  // A plain before-and-after of the same site circles it, later.
  assert.equal(tagPlace({ text: "~3,500", note: "jobs", at: 0.2, until: 1 }, { change: { ...change, build: null, circle: true }, frames }).place, "bottom");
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

test("the report quotes the narration as cut for the upload, not as voiced", () => {
  const media = mkdtempSync(join(tmpdir(), "media-"));
  const words = (list) => ({ duration: 10, words: list.map(([sentence, text, start]) => ({ sentence, text, start, end: start + 1 })) });
  const said = () => timelineOf("v", media).sentences.map((s) => `${s.text}@${s.start}`);
  try {
    mkdirSync(join(media, "v", "render"), { recursive: true });
    writeFileSync(join(media, "v", "timing.json"), JSON.stringify(words([[1, "One.", 0], [2, "Cut.", 2], [3, "Three.", 4]])));
    // A render from before render/timing.json was kept: the voiced narration is all there is.
    assert.deepEqual(said(), ["One.@0", "Cut.@2", "Three.@4"]);
    writeFileSync(join(media, "v", "render", "timing.json"), JSON.stringify(words([[1, "One.", 0], [3, "Three.", 2]])));
    assert.deepEqual(said(), ["One.@0", "Three.@2"]);
  } finally {
    rmSync(media, { recursive: true, force: true });
  }
});

test("a test is due while it's open, and again at the later check its result names", () => {
  assert.ok(testDue({ result: "open", "grade at": "48h and 7d" }, "7d"));
  assert.ok(testDue({ "grade at": "7d (Studio: ask the owner)" }, "7d"));
  assert.ok(testDue({ result: "inconclusive at 7d (2026-12-16); graded again at 28d (Jan 5)", "grade at": "7d and 28d" }, "28d"));
  assert.ok(!testDue({ result: "inconclusive at 7d (2026-12-16); graded again at 28d (Jan 5)", "grade at": "7d and 28d" }, "7d"));
  assert.ok(!testDue({ result: "not supported (the cold opening)", "grade at": "7d and 28d" }, "28d"));
  assert.ok(!testDue({ result: "open", "grade at": "28d" }, "7d"));
});

test("views come with the engaged ones beside them, and traffic is ranked by them", () => {
  assert.equal(viewsText({ views: 111, engagedViews: 29 }), "111 (29 engaged)");
  // A snapshot from before engaged views were read.
  assert.equal(viewsText({ views: 111 }), "111");
  // Most plays started in the feed, but most people who stayed came from suggested videos.
  const traffic = [{ source: "home", views: 90, engagedViews: 5 }, { source: "suggested videos", views: 20, engagedViews: 15 }];
  assert.equal(topTraffic(traffic), "suggested videos (75%)");
  assert.equal(topTraffic([{ source: "home", views: 3 }, { source: "search", views: 1 }]), "home (75%)");
  assert.equal(topTraffic([]), "?");
});

test("a diagram, chart or document with nothing to draw becomes a picture", () => {
  const parties = [{ id: "fan" }, { id: "seller" }];
  assert.ok(drawable({ type: "flow", flow: { parties, moves: [{ from: "fan", to: "seller" }] } }));
  assert.ok(!drawable({ type: "flow", flow: null }));
  assert.ok(!drawable({ type: "flow", flow: { parties, moves: [{ from: "fan", to: "nobody" }] } }));
  assert.ok(drawable({ type: "chart", chart: { kind: "bar", points: [{}, {}] } }));
  assert.ok(!drawable({ type: "chart", chart: { kind: "bar", points: [{}] } }));
  assert.ok(drawable({ type: "chart", chart: { kind: "ladder", points: [{}] } }));
  assert.ok(!drawable({ type: "document", document: null }));
  assert.ok(drawable({ type: "stock" }));

  const scene = { first: 3, last: 4, type: "chart", visual: "Bar chart of the gap", search: ["city budget"], chart: { kind: "bar", points: [] } };
  asPicture(scene, { visual: "Chicago City Hall", search: ["chicago street"] }, "The gap grew.");
  assert.deepEqual(scene, { first: 3, last: 4, type: "image", visual: "Chicago City Hall", search: ["chicago street"], flow: null, chart: null, document: null });
  // No picture came back for it: the narration says what to look for.
  const left = asPicture({ type: "flow", visual: "A diagram", search: ["office"], flow: null }, undefined, "The city sued.");
  assert.equal(left.type, "image");
  assert.match(left.visual, /The city sued\./);
  assert.deepEqual(left.search, ["office"]);
});

test("a photo sequence credits only the photo on screen; prints keep theirs", () => {
  const shots = [{ at: 0, credit: "A" }, { at: 60, credit: "B" }, { at: 120, credit: null }];
  assert.deepEqual(creditsAt(shots, "sequence", 30), ["A"]);
  assert.deepEqual(creditsAt(shots, "sequence", 60), ["B"]);
  assert.deepEqual(creditsAt(shots, "sequence", 130), []);
  assert.deepEqual(creditsAt(shots, "prints", 130), ["A", "B"]);
  assert.deepEqual(creditsAt([{ at: 0, credit: "A" }, { at: 9, credit: "A" }], "pair", 10), ["A"]);
});

test("reach days count the video's full Pacific days the reports cover", () => {
  // Up on Nov 24 (Pacific), seen on the morning of Dec 3: Nov 24 to Dec 2 is 9 days.
  assert.deepEqual(reachCoverage("2026-11-24T15:00:00Z", ["2026-11-29", "2026-12-02"], new Date("2026-12-03T18:00:00Z")), { covered: 2, of: 9 });
  // Up yesterday afternoon: its one day so far.
  assert.deepEqual(reachCoverage("2026-12-02T18:00:00Z", ["2026-12-02"], new Date("2026-12-03T18:00:00Z")), { covered: 1, of: 1 });
  // Up today: nothing to cover yet.
  assert.deepEqual(reachCoverage("2026-12-03T17:00:00Z", ["2026-12-02"], new Date("2026-12-03T18:00:00Z")), { covered: 0, of: 0 });
});

test("time phrases, lone years and numbers the page shows already aren't tags", () => {
  assert.equal(tagProblem("5 DAYS LATER"), "a time phrase, not a quantity");
  assert.equal(tagProblem("4 YEARS AGO"), "a time phrase, not a quantity");
  assert.equal(tagProblem("AROUND 2021"), "a year on its own");
  assert.equal(tagProblem("$219 MILLION", "$219 MILLION BUDGET SURPLUS"), "the page shows that number already");
  assert.equal(tagProblem("$219 MILLION", "2027 Budget Forecast"), null);
  assert.equal(tagProblem("2,274 JOBS"), null);
  assert.equal(tagProblem("3 YEARS"), null);
});

test("beats taken out or added by hand survive a new plan", () => {
  const tag = (shot, text) => ({ shot, kind: "tag", text, note: null, brand: null, cue: null });
  const before = { planned: [tag(3, "5 DAYS LATER"), tag(4, "$882 MILLION")], raw: [tag(4, "$882 MILLION"), tag(9, "28%")] };
  const fresh = [tag(3, "5 days later"), tag(4, "$882 MILLION"), tag(7, "$45.7 MILLION")];
  const { raw, removed } = carryHandEdits(before, fresh);
  assert.deepEqual(removed, ["3|tag|5 DAYS LATER"]);
  assert.deepEqual(raw.map((b) => `${b.shot} ${b.text}`), ["4 $882 MILLION", "7 $45.7 MILLION", "9 28%"]);
  // Remembered from then on, even once the plan no longer has it.
  const again = carryHandEdits({ planned: fresh, raw, removed }, [tag(3, "5 DAYS LATER")]);
  assert.deepEqual(again.raw.map((b) => `${b.shot} ${b.text}`), ["9 28%"]);
  // A file from before this change has no plan to compare with: the fresh plan stands.
  assert.deepEqual(carryHandEdits({ raw: [tag(4, "$882 MILLION")] }, fresh).raw, fresh);
});

test("a changed shot is planned again on its own; the rest keep their reviewed beats", () => {
  const label = (shot, text) => ({ shot, kind: "label", text, note: null, brand: null, cue: null, graphic: null, place: null, spec: null });
  const before = {
    input: "whole-1",
    base: "base-1",
    shotInputs: { 1: "a", 2: "b", 3: "c" },
    planned: [label(1, "SUPERMAN"), label(2, "BATMAN THE RIDE"), label(3, "TITAN"), label(9, "GONE SHOT")],
    // By hand: 2's label renamed, 3's taken out.
    raw: [label(1, "SUPERMAN"), label(2, "CATWOMAN WHIP")],
    removed: [],
  };
  const now = { input: "whole-2", base: "base-1", shotInputs: { 1: "a2", 2: "b", 3: "c" } };
  // Only the shot whose picture changed.
  assert.deepEqual(shotsToPlan(before, now), [1]);
  // The same shots (only their times moved): nothing to plan.
  assert.deepEqual(shotsToPlan(before, { ...now, shotInputs: before.shotInputs }), []);
  assert.deepEqual(shotsToPlan(before, { ...now, input: "whole-1" }), []);
  // New instructions or direction, --beats, an older file, or none: everything.
  assert.equal(shotsToPlan(before, { ...now, base: "base-2" }), "all");
  assert.equal(shotsToPlan(before, { ...now, force: true }), "all");
  assert.equal(shotsToPlan({ ...before, shotInputs: undefined }, now), "all");
  assert.equal(shotsToPlan(null, now), "all");
  // A plan locked by hand is kept whatever changed, unless it's forced.
  assert.deepEqual(shotsToPlan({ ...before, locked: true }, { ...now, base: "base-2" }), []);
  assert.equal(shotsToPlan({ ...before, locked: true }, { ...now, force: true }), "all");
  // The new plan for 1 (even what it says about other shots is left out), the old for 2 and 3; 9 has left the video.
  const fresh = [label(1, "SUPERMAN RIDE OF STEEL"), label(2, "SIX FLAGS OVER TEXAS")];
  const merged = mergePlan(before.planned, fresh, new Set([1]), new Set([1, 2, 3]));
  assert.deepEqual(merged.map((b) => `${b.shot} ${b.text}`), ["2 BATMAN THE RIDE", "3 TITAN", "1 SUPERMAN RIDE OF STEEL"]);
  // The hand's rename on 2 and removal on 3 hold; 1 takes the new plan's label.
  const { raw } = carryHandEdits(before, merged);
  assert.deepEqual(raw.map((b) => `${b.shot} ${b.text}`).sort(), ["1 SUPERMAN RIDE OF STEEL", "2 CATWOMAN WHIP"]);
});

test("a planned beat changed by hand keeps the change through a new plan", () => {
  const gauge = (spec, cue = "five point eight times") => ({ shot: 48, kind: "graphic", text: null, graphic: "gauge", cue, spec });
  const logo = (cue) => ({ shot: 5, kind: "logo", text: null, brand: "Six Flags", cue });
  const before = { planned: [gauge('{"value":"5.8X"}'), logo("that's Six Flags")], raw: [{ ...gauge('{"value":"5.8X","of":8}') }, { cue: "And now it's", shot: 5, kind: "logo", text: null, brand: "Six Flags" }] };
  const fresh = [gauge('{"value":"5.8X"}'), logo("that's Six Flags")];
  const { raw } = carryHandEdits(before, fresh);
  assert.deepEqual(raw.map((b) => b.spec ?? b.cue), ['{"value":"5.8X","of":8}', "And now it's"]);
  // An edited beat the new plan leaves out is kept all the same.
  assert.deepEqual(carryHandEdits(before, [gauge('{"value":"5.8X"}')]).raw.map((b) => b.spec ?? b.cue), ['{"value":"5.8X","of":8}', "And now it's"]);
  // A beat added by hand that the next plan also makes keeps the hand's fields.
  const added = { planned: [], raw: [logo("In November 2025, Moody's")] };
  assert.deepEqual(carryHandEdits(added, [logo("a warning from Moody's")]).raw.map((b) => b.cue), ["In November 2025, Moody's"]);
  // An untouched beat takes the fresh plan's version.
  assert.equal(carryHandEdits({ planned: fresh, raw: fresh }, [logo("that's Six Flags.")]).raw[0].cue, "that's Six Flags.");
});

test("the launch day is the video's first Pacific day, shown as a rate only on enough impressions", () => {
  // Made-up numbers: the channel's own figures stay out of this public repo.
  const days = { "2026-12-05": { impressions: 400, clicks: 6 }, "2026-12-06": { impressions: 40, clicks: 1 } };
  // 22:00 UTC on Dec 5 is 14:00 on Dec 5 in California.
  const launch = launchDay("2026-12-05T22:00:00Z", days);
  assert.equal(launch.day, "2026-12-05");
  assert.equal(launchText(launch), "1.5% of 400");
  // 03:00 UTC on Dec 6 is still Dec 5 in California.
  assert.equal(launchDay("2026-12-06T03:00:00Z", days).day, "2026-12-05");
  assert.equal(launchText(launchDay("2026-12-06T09:00:00Z", days)), "1 of 40");
  assert.equal(launchDay("2026-12-08T12:00:00Z", days), null);
  assert.equal(launchText(null), "?");
});

test("a before-and-after names what stood there in each year, and keeps a reveal for later", () => {
  const amazon = "Amazon Fulfillment Center";
  const mall = { was: "Randall Park Mall", gone: 2015, opened: 2019, hidden: false };
  // The dead mall, then the warehouse.
  assert.deepEqual(changeNames(amazon, mall, 2013, 2025), { was: "Randall Park Mall", label: amazon });
  // Cleared ground is the former site, never the warehouse (the mall video, 5:53).
  assert.deepEqual(changeNames(amazon, mall, 2013, 2017), { was: "Randall Park Mall", label: "Former Randall Park Mall site" });
  assert.deepEqual(changeNames(amazon, mall, 2017, 2025), { was: "Former Randall Park Mall site", label: amazon });
  // Before the narration says who moved in (Akron), the after side is the former site.
  assert.deepEqual(changeNames(amazon, { ...mall, hidden: true }, 2013, 2025), { was: "Randall Park Mall", label: "Former Randall Park Mall site" });
  assert.deepEqual(changeNames("Amazon BHM1", { was: null, gone: null, opened: 2020, hidden: true }, 2017, 2023), { was: null, label: "The site" });
  // Woods that became a warehouse.
  assert.deepEqual(changeNames("Amazon BHM1", { was: null, gone: null, opened: 2020, hidden: false }, 2017, 2023), { was: "Future Amazon BHM1 site", label: "Amazon BHM1" });
  // Without the years, as before: the old name, then the new.
  assert.deepEqual(changeNames(amazon, { was: "Randall Park Mall" }, 2013, 2025), { was: "Randall Park Mall", label: amazon });
  assert.deepEqual(changeNames(amazon, null, 2013, 2025), { was: null, label: amazon });
});

test("a tag keeps off a before-and-after's circle once it's drawn", () => {
  const tag = { text: "3,500+", note: null, at: 5, until: 8 };
  // A site low in the frame, circled 1.9 s after the wipe starts at 1.4 s.
  const low = { kind: "change", circle: true, site: { x0: 0.4, x1: 0.6, y0: 0.7, y1: 0.9 }, wipeAt: 42 };
  assert.deepEqual(tagPlace(tag, { ground: null, change: low, frames: 300 }), { place: "top" });
  // Before the circle is drawn, the bottom is free.
  assert.deepEqual(tagPlace({ ...tag, at: 0.5, until: 2.5 }, { ground: null, change: low, frames: 300 }), { place: "bottom" });
  // A site high in the frame leaves the bottom free.
  assert.deepEqual(tagPlace(tag, { ground: null, change: { ...low, site: { x0: 0.4, x1: 0.6, y0: 0.1, y1: 0.25 } }, frames: 300 }), { place: "bottom" });
  // The name at the top left until 4 s: the top is free after it, not before.
  assert.deepEqual(tagPlace(tag, { ground: null, change: low, frames: 300, topLeft: 4 }), { place: "top" });
  assert.equal(tagPlace(tag, { ground: null, change: low, frames: 300, topLeft: 6, topRight: true }).place, null);
});

test("a logo or name waits until the narration has said it", () => {
  const words = [
    ["Akron", 0],
    ["sold", 0.4],
    ["the", 0.7],
    ["site.", 0.8],
    ["It", 40],
    ["was", 40.2],
    ["Amazon.", 40.4],
    ["The", 42],
    ["ICSC", 42.3],
    ["counts", 42.8],
  ].map(([text, start]) => ({ text, start, end: start + 0.3 }));
  assert.equal(namedBy(words, "Amazon (company)", 2), false);
  assert.equal(namedBy(words, "Amazon (company)", 41), true);
  // Initials count, and the generic words of a long name don't.
  assert.equal(namedBy(words, "International Council of Shopping Centers", 43), true);
  assert.equal(namedBy(words, "International Council of Shopping Centers", 41), false);
  // A two-letter name counts when it's said as itself, never as part of another word.
  const ai = [{ text: "said", start: 1 }, { text: "AI?", start: 5 }];
  assert.equal(namedBy(ai, "AI", 6), true);
  assert.equal(namedBy(ai, "AI", 2), false);
  assert.equal(namedBy(words, "Akron City Council", 1), true);
});

test("one picture never stays up much past 8 s: a second picture, a stand-in, or nothing that doesn't fit", () => {
  const photo = (file, title, extra = {}) => ({ id: `l-${file}`, kind: "photo", file: `photos/${file}.jpg`, title, local: true, source: "Wikimedia Commons", ...extra });
  const exterior = photo("exterior", "The exterior of the closed Randall Park Mall, North Randall, Ohio, July 25, 2013");
  const interior = photo("interior", "The mostly empty interior of Randall Park Mall, North Randall, Ohio, June 24, 2008");
  const court = photo("court", "The closed food court entrance of Randall Park Mall, North Randall, Ohio, July 25, 2013");
  const scenes = [
    { id: 1, type: "image", visual: "Randall Park Mall from outside", narration: "Randall Park Mall opened in 1976." },
    { id: 2, type: "image", visual: "an empty mall corridor", narration: "By 2009, Randall Park Mall was empty." },
    { id: 3, type: "number", narration: "Twenty stores." },
    { id: 4, type: "stock", visual: "shoppers in a mall", narration: "Shoppers left for newer malls." },
    { id: 5, type: "stock", visual: "trucks on a highway", narration: "Trucks came instead." },
  ];
  const entries = new Map([
    [1, { id: 1, type: "image", seconds: 10, pick: exterior }],
    [2, { id: 2, type: "image", seconds: 6, pick: null }],
    [4, { id: 4, type: "stock", seconds: 9, pick: { id: "px-1", kind: "video", file: "footage/4-px-1.mp4", title: "Shoppers in a Randall Park mall", source: "Pixabay" } }],
    [5, { id: 5, type: "stock", seconds: 7, pick: null }],
  ]);
  const startOf = new Map([[1, 0], [2, 10], [3, 16], [4, 20], [5, 29]]);
  const done = planSplits(scenes, entries, startOf, [exterior, interior, court]);
  // The 10 s photo cuts to the 2008 interior, the best fit after itself.
  assert.equal(entries.get(1).then.file, "photos/interior.jpg");
  // The empty scene after it would hold the interior 11 s: it gets the food court,
  // since the exterior and the interior were both just on screen.
  assert.equal(entries.get(2).standIn.file, "photos/court.jpg");
  // Stock is never a stand-in, and a scene its words don't fit gets nothing.
  assert.equal(entries.get(4).then, undefined);
  assert.equal(entries.get(5).standIn, undefined);
  assert.deepEqual(done.map((d) => `${d.id}:${d.kind}`), ["1:then", "2:standIn"]);
  // A second run starts over rather than piling up.
  planSplits(scenes, entries, startOf, []);
  assert.equal(entries.get(1).then, undefined);
});

test("a second picture comes from the approved library only, never another scene's pick", () => {
  // Every line of a story shares its name ("Girl Scout"), so another scene's photo
  // always fit: a 2009 day camp went under 1948 and Navy sailors under a DC girl.
  const exterior = { id: "wm-1", kind: "photo", file: "footage/1-wm.jpg", title: "Randall Park Mall, North Randall, Ohio, 2013", source: "Wikimedia Commons" };
  const sign = { id: "wm-9", kind: "photo", file: "footage/9-wm.jpg", title: "The Randall Park Mall sign, North Randall, Ohio, 1976", source: "Wikimedia Commons" };
  const interior = { id: "l-interior", kind: "photo", file: "photos/interior.jpg", title: "The interior of Randall Park Mall, North Randall, Ohio, 1976", local: true, source: "Wikimedia Commons" };
  const scenes = [
    { id: 1, type: "image", visual: "Randall Park Mall from outside", narration: "Randall Park Mall opened in 1976." },
    { id: 9, type: "image", visual: "the mall's sign", narration: "The sign came down in 2015." },
  ];
  const fresh = () => new Map([
    [1, { id: 1, type: "image", seconds: 10, pick: exterior }],
    [9, { id: 9, type: "image", seconds: 5, pick: sign }],
  ]);
  const startOf = new Map([[1, 0], [9, 200]]);
  const without = fresh();
  assert.deepEqual(planSplits(scenes, without, startOf, []), []);
  assert.equal(without.get(1).then, undefined);
  const withLibrary = fresh();
  planSplits(scenes, withLibrary, startOf, [interior]);
  assert.equal(withLibrary.get(1).then.file, "photos/interior.jpg");
});

test("a library photo picked twice close together stays with the first", () => {
  const pick = { local: true, file: "photos/a.jpg" };
  const picks = [
    { id: 1, start: 0, pick },
    { id: 2, start: 20, pick },
    { id: 3, start: 30, pick: { local: false, file: "footage/x.mp4" } },
    { id: 4, start: 80, pick },
  ];
  assert.deepEqual(repeatedLibrary(picks), [2]);
});

test("a word respelled for the voice keeps its real spelling and its time", () => {
  const text = "Bakers in Louisville, Kentucky. Louisvillers too.";
  const { sent, restore } = respell(text, { Louisville: "Looey-ville" });
  assert.equal(sent, "Bakers in Looey-ville, Kentucky. Louisvillers too.");
  const at = [...sent].map((_, i) => i / 10);
  const back = restore({ characters: [...sent], character_start_times_seconds: at, character_end_times_seconds: at.map((t) => t + 0.1) });
  assert.equal(back.characters.join(""), text);
  const starts = back.character_start_times_seconds;
  assert.ok(Math.abs(starts[text.indexOf("Louisville")] - 1) < 1e-9);
  assert.ok(Math.abs(starts[text.indexOf(", Kentucky")] - sent.indexOf(", Kentucky") / 10) < 1e-9);
  assert.ok(starts.every((t, i) => !i || t >= starts[i - 1]));
  assert.equal(respell(text, {}).sent, text);
});

test("a stand-in's own name always shows, on both halves of a split shot, clear of a graphic", () => {
  const parts = [{ named: { text: "Hoquiam, Washington", note: "File photo" }, from: 0, to: 4.8 }, { named: { text: "Yelm, Washington" }, from: 5, to: 10 }];
  const plain = namedLabels(parts);
  assert.deepEqual(plain.map((b) => [b.text, b.at, b.until]), [["HOQUIAM, WASHINGTON", 0.35, 4.8], ["YELM, WASHINGTON", 5.35, 10]]);
  // A graphic from 2 s to 6 s: the first leaves for it, the second waits for it to go.
  const around = namedLabels(parts, { at: 2, until: 6 });
  assert.deepEqual(around.map((b) => [Math.round(b.at * 100) / 100, Math.round(b.until * 100) / 100]), [[0.35, 1.85], [6.15, 10]]);
  // One at the side leaves the photo, and its label, on screen.
  assert.deepEqual(namedLabels(parts, { at: 2, until: 6, g: { place: "side" } }), plain);
  assert.deepEqual(namedLabels([{ named: null, from: 0, to: 5 }]), []);
});

test("a second picture set by hand survives the next footage run", () => {
  const photo = (id) => ({ id, kind: "photo", file: `photos/${id}.jpg`, title: id, source: "Wikimedia Commons" });
  const entries = new Map([[1, { type: "image", seconds: 12, pick: photo("a"), then: { ...photo("b"), hand: true } }], [2, { type: "image", seconds: 5, pick: photo("c"), then: photo("d") }]]);
  planSplits([{ id: 1 }, { id: 2 }], entries, new Map([[1, 0], [2, 12]]), []);
  assert.equal(entries.get(1).then.id, "b");
  assert.equal(entries.get(2).then, undefined);
});
