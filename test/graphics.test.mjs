// The graphics library and its checks: the catalog the planners read matches what
// remotion/graphics/ draws, every sample passes, a planned graphic shows only what
// the narration says, and proposals for new ones are kept once each.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkGraphic, spokenIn, yearsSaid } from "../src/beats.mjs";
import { GRAPHICS, SAMPLES, specProblem, truthProblem } from "../src/graphics-catalog.mjs";
import { proposals, proposeGraphics, waitingGraphics } from "../src/graphics-proposals.mjs";

test("the catalog names exactly the graphics remotion/graphics/kinds.jsx draws", () => {
  const source = readFileSync(new URL("../remotion/graphics/kinds.jsx", import.meta.url), "utf8");
  const drawn = [...source.slice(source.indexOf("KINDS = {")).matchAll(/^\s+(\w+): \w+,$/gm)].map((m) => m[1]).sort();
  assert.deepEqual(Object.keys(GRAPHICS).sort(), drawn);
});

test("every graphic has a sample, and every sample passes its own checks", () => {
  for (const name of Object.keys(GRAPHICS)) assert.ok(SAMPLES.some((s) => s.g.kind === name), `${name} has no sample`);
  for (const s of SAMPLES) assert.equal(specProblem(s.g.kind, s.g.place, s.g), null, s.id);
});

test("a graphic's fields are checked before the narration is", () => {
  assert.match(specProblem("sparkline", "full", {}), /no graphic called/);
  assert.match(specProblem("stamp", "corner", { value: "SUED" }), /can't go corner/);
  assert.match(specProblem("counter", "lower", { label: "Stores" }), /no value/);
  assert.match(specProblem("stamp", "over", { value: "NEVER EVER APPROVED" }), /longer than 14/);
  assert.match(specProblem("sum", "side", { lines: [{ value: "$2,000" }, { op: "+", value: "$400" }], result: { value: "$2,500" } }), /doesn't add up/);
  assert.equal(specProblem("sum", "side", { lines: [{ value: "$2,000" }, { op: "+", value: "$400" }], result: { value: "$2,400" } }), null);
  assert.match(specProblem("dollar", "full", { parts: [{ name: "Wages", share: 60 }, { name: "Profit", share: 30 }] }), /90 cents/);
  assert.match(specProblem("redact", "full", { text: "Nothing hidden here." }), /double brackets/);
  assert.match(specProblem("fees", "side", { lines: [{ text: "Service", amount: "$14" }, { text: "Resale", amount: "$31" }], total: { amount: "$54" } }), /don't add up/);
  assert.match(specProblem("ticket", "side", { shape: "stack", label: "Tickets" }), /value or a limit/);
  assert.equal(specProblem("ticket", "side", { shape: "stack", limit: 8 }), null);
  assert.equal(specProblem("fees", "side", { lines: [{ text: "Service", amount: "$14" }, { text: "Resale", amount: "$31", struck: true }], total: { amount: "$14" } }), null);
});

// A shot's words, one a quarter second apart.
const wordsOf = (text, from = 0) => text.split(/\s+/).map((t, i) => ({ text: t, start: from + i * 0.25 }));

test("a planned graphic shows only numbers said in its shot, years said in the video, and its cue's time", () => {
  const words = [...wordsOf("Back in 2009 the two chains signed a deal."), ...wordsOf("By then Mickey's had 42 stores across Ohio and paid $400,000 in fees.", 10)];
  const shot = { start: 10, end: 20, narration: "By then Mickey's had 42 stores across Ohio and paid $400,000 in fees.", page: "", tagsOnly: false };
  const said = spokenIn(words, shot.start, shot.end);
  const wholeSaid = spokenIn(words, 0, Infinity);
  const plan = (graphic, place, spec, cue = "had 42 stores") => checkGraphic({ graphic, place, spec: JSON.stringify(spec), cue }, shot, { said, wholeSaid, words });

  const ok = plan("counter", "lower", { value: "42 STORES", label: "Mickey's in Ohio" });
  assert.equal(ok.problem, undefined);
  assert.equal(ok.g.kind, "counter");
  assert.equal(ok.g.place, "lower");
  assert.ok(Math.abs(ok.at - 0.75) < 0.01);

  assert.match(plan("counter", "lower", { value: "48 STORES" }).problem, /isn't said/);
  assert.match(plan("money", "corner", { value: "$400K", note: "Settled in 2011" }).problem, /isn't said/);
  assert.equal(plan("money", "corner", { value: "$400K", note: "Signed 2009" }).problem, undefined);
  assert.match(plan("counter", "lower", { value: "42 STORES" }, "had 43 stores").problem, /cue/);
  assert.match(plan("quote", "full", { quote: "We never agreed to that.", who: "A lawyer" }).problem, /own words/);
  assert.equal(plan("quote", "full", { quote: "paid $400,000 in fees", who: "The ruling" }).problem, undefined);
  assert.match(plan("web", "full", { items: [{ name: "Mickey's" }, { name: "Acme Holdings" }] }).problem, /isn't named/);
  assert.match(checkGraphic({ graphic: "counter", place: "lower", spec: "{not json", cue: "had 42 stores" }, shot, { said, wholeSaid, words }).problem, /JSON/);

  const page = { ...shot, tagsOnly: true };
  assert.match(checkGraphic({ graphic: "counter", place: "lower", spec: { value: "42 STORES" }, cue: "had 42 stores" }, page, { said, wholeSaid, words }).problem, /full screen/);
  assert.equal(checkGraphic({ graphic: "counter", place: "full", spec: { value: "42 STORES" }, cue: "had 42 stores" }, page, { said, wholeSaid, words }).problem, undefined);
});

test("the truth check reads every number a graphic shows, not just its value", () => {
  const said = new Set([10, 6.1, 2.2, 1.1]);
  const check = (g) => truthProblem("streams", g, { numberSaid: (n) => said.has(n), yearSaid: () => false, named: () => true, text: "" });
  const items = [{ name: "The company", value: "$6.1M" }, { name: "Roads", value: "$2.2M" }, { name: "Schools", value: "$1.1M" }];
  assert.equal(check({ value: "$10M", items }), null);
  assert.match(check({ value: "$10M", items: [...items, { name: "Fees", value: "$0.6M" }] }), /0\.6M/);
});

test("proposals are kept once each, never for a graphic the library has, and counted while they wait", () => {
  const path = join(mkdtempSync(join(tmpdir(), "proposals-")), "graphics-proposals.md");
  const first = proposeGraphics(
    [
      { name: "Seesaw", what: "Two weights tipping a beam", moment: "the two offers", why: "Nothing weighs one side against another", size: "small" },
      { name: "Counter", what: "A number rolling up" },
    ],
    { from: "the creative director", video: "A test video", path },
  );
  assert.deepEqual(first, ["Seesaw"]);
  assert.deepEqual(proposeGraphics([{ name: "seesaw", what: "again" }], { from: "Gemini's render review", path }), []);
  assert.equal(waitingGraphics(path).length, 1);
  assert.match(proposals(path)[0].line, /from the creative director/);
});

test("years are heard in words as well as digits, and exactly", () => {
  const years = yearsSaid(spokenIn(wordsOf("In twenty eighteen, then nineteen ninety-five, two thousand nine, twenty twenty-six and 2011, with twenty-eight stores."), 0, Infinity));
  assert.deepEqual([...years].sort(), [1995, 2009, 2011, 2018, 2026]);
});

test("a redaction keeps the passage around its hidden words", () => {
  assert.match(specProblem("redact", "full", { text: "[[no likelihood of confusion will result]]" }), /passage around/);
  assert.equal(specProblem("redact", "full", { text: "The parties agree that [[no likelihood of confusion]] will result." }), null);
});

test("a manifest fills a line only with a name the narration has said, and keeps an unsettled one open", () => {
  const check = (items) => truthProblem("manifest", { label: "What it left", items }, { numberSaid: () => false, yearSaid: () => false, named: (n) => /lenders|rival/i.test(n), text: "" });
  assert.equal(check([{ name: "Owned jets", to: "Its lenders" }, { name: "Slots" }]), null);
  assert.match(check([{ name: "Owned jets", to: "A hedge fund" }, { name: "Slots" }]), /isn't named/);
  assert.equal(check([{ name: "Owned jets", to: "Its lenders" }, { name: "Points", to: "No taker", open: true }]), null);
  assert.match(check([{ name: "48 owned jets" }, { name: "Slots" }]), /isn't said in the shot/);
  assert.match(specProblem("manifest", "full", { label: "What it left", items: [{ name: "Jets", now: true }, { name: "Slots" }] }), /nowhere to have gone/);
  assert.match(specProblem("manifest", "corner", { label: "What it left", items: [{ name: "Jets" }, { name: "Slots" }] }), /can't go corner/);
});

test("a manifest or a queue counts as new once something on it has changed", () => {
  const { manifest, queue } = GRAPHICS;
  const blank = { items: [{ name: "Jets" }, { name: "Slots" }] };
  assert.equal(manifest.state(blank), manifest.state({ items: [{ name: "Jets" }, { name: "Slots" }] }));
  assert.notEqual(manifest.state(blank), manifest.state({ items: [{ name: "Jets", to: "Their owners" }, { name: "Slots" }] }));
  assert.notEqual(queue.state({ items: [{ name: "Lender" }, { name: "Points" }] }), queue.state({ items: [{ name: "Lender", served: true }, { name: "Points" }] }));
  assert.notEqual(GRAPHICS.quote.state({ quote: "It is not for sale." }), GRAPHICS.quote.state({ quote: "It will not be shared." }));
});
