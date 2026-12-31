// The graphics library and its checks: the catalog the planners read matches what
// remotion/graphics/ draws, every sample passes, a planned graphic shows only what
// the narration says, and proposals for new ones are kept once each.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkGraphic, numberAt, sliceTimes, spokenIn, yearsSaid } from "../src/beats.mjs";
import { closingMap } from "../src/graphics.mjs";
import { GRAPHICS, DRAWN, SAMPLES, specProblem, truthProblem } from "../src/graphics-catalog.mjs";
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
  // At their scale: millions times dollars makes billions, and "M" after a number is millions.
  assert.equal(specProblem("sum", "side", { lines: [{ value: "200 MILLION" }, { op: "×", value: "$6" }], result: { value: "$1.2 BILLION" } }), null);
  assert.equal(specProblem("sum", "side", { lines: [{ value: "$4.5M" }, { op: "÷", value: "4.4M PACKAGES" }], result: { value: "≈ $1" } }), null);
  assert.match(specProblem("sum", "side", { lines: [{ value: "200 MILLION" }, { op: "×", value: "$6" }], result: { value: "$1.2 MILLION" } }), /doesn't add up/);
  // A word that only starts with a scale letter isn't one: 12 MONTHS is twelve.
  assert.equal(specProblem("sum", "side", { lines: [{ value: "12 MONTHS" }, { op: "×", value: "$5" }], result: { value: "$60" } }), null);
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

  // A drawing's earlier steps written as plain names are read as steps; a step the act lacks still fails.
  const drawn = plan("drawing", "full", { act: "close", before: ["closed"], steps: [{ do: "closed", cue: "had 42 stores" }] });
  assert.equal(drawn.problem, undefined);
  assert.deepEqual(drawn.g.before, [{ do: "closed" }]);
  assert.match(plan("drawing", "full", { act: "close", before: ["piles"], steps: [{ do: "closed", cue: "had 42 stores" }] }).problem, /no step "piles"/);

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

test("dollars and cents are heard in words", () => {
  const said = (text) => spokenIn(wordsOf(text), 0, Infinity);
  const split = said("On a five-dollar box, a dollar forty-five went to the baker. A dollar ten went to troops. Ten cents went to operations. And two dollars and thirty-five cents went to services.");
  for (const n of [5, 1.45, 1.1, 0.1, 2.35]) assert.notEqual(numberAt(split, n), null, `$${n}`);
  for (const n of [1.35, 2.45, 0.45, 3.35]) assert.equal(numberAt(split, n), null, `$${n}`);
  assert.equal(numberAt(said("It took a dollar and ten people."), 1.1), null);
  assert.equal(numberAt(said("It cost two dollars thirty million times."), 2.3), null);
});

test("a product's slices add up, match their amounts, and come out as they're named", () => {
  const parts = [{ name: "Baker", value: "$1.45", share: 29 }, { name: "Troop", value: "$1.10", share: 22 }, { name: "Council", value: "$2.45", share: 49, key: true }];
  assert.equal(specProblem("product", "full", { total: "$5", parts }), null);
  assert.match(specProblem("product", "full", { parts: parts.slice(0, 2) }), /51 percent/);
  assert.match(specProblem("product", "full", { total: "$5", parts: [{ ...parts[0], share: 49 }, parts[1], { ...parts[2], share: 29 }] }), /isn't 49 percent/);
  assert.match(specProblem("product", "full", { parts: [{ name: "Troop", share: 20 }, { share: 80 }] }), /both who gets it/);
  assert.equal(specProblem("product", "full", { parts: [{ name: "Troop", value: "≈ $1", share: 20 }, { share: 80, open: true }, { name: "National", value: "$0", share: 0 }] }), null);

  const words = wordsOf("The baker got a dollar forty-five and the troop got a dollar ten.");
  const said = spokenIn(words, 0, Infinity);
  const shot = { start: 0, end: 10, narration: "The baker got a dollar forty-five and the troop got a dollar ten.", page: "", tagsOnly: false };
  const landing = { parts: [{ ...parts[0], now: true }, { ...parts[1], now: true, cue: "the troop got" }, { share: 49, open: true }] };
  assert.deepEqual(sliceTimes(landing, said), [0.75, 1.75, null]);
  const plan = { graphic: "product", place: "full", spec: JSON.stringify({ ...landing, image: "made-up.png" }), cue: "The baker got" };
  assert.match(checkGraphic(plan, shot, { said, wholeSaid: said, words }).problem, /no product photo/);
  assert.equal(checkGraphic(plan, shot, { said, wholeSaid: said, words, product: { image: "photos/box-front.png", ratio: 0.6 } }).g.image, "photos/box-front.png");
});

test("a product coming back may show what was said earlier, but not what's still to come", () => {
  const words = [...wordsOf("The baker got a dollar forty-five."), ...wordsOf("And two dollars and fifty-five cents went to the council.", 10), ...wordsOf("A dollar went to the troop.", 20)];
  const shot = { start: 10, end: 19, narration: "", page: "", tagsOnly: false };
  const said = spokenIn(words, shot.start, shot.end);
  const wholeSaid = spokenIn(words, 0, Infinity);
  const plan = (parts, more = {}) => checkGraphic({ graphic: "product", place: "full", spec: { parts, ...more }, cue: "two dollars" }, shot, { said, wholeSaid, words, product: { image: "x.png" } }).problem;
  const [baker, council] = [{ name: "Baker", value: "$1.45", share: 29 }, { name: "Council", value: "$2.55", share: 51 }];
  assert.equal(plan([baker, { ...council, now: true }, { share: 20 }]), undefined);
  assert.match(plan([{ ...baker, now: true }, council, { share: 20 }]), /"\$1.45" isn't said in the shot/);
  assert.match(plan([{ ...baker, value: "$1.95", share: 29 }, { ...council, now: true }, { share: 20 }]), /"\$1.95" isn't said by then/);
  assert.equal(plan([{ ...baker, key: true }, { share: 71, open: true }], { still: true }), undefined);
});

test("a product is new again once another slice is named", () => {
  const { state } = GRAPHICS.product;
  assert.notEqual(state({ parts: [{ share: 20 }, { share: 80, open: true }] }), state({ parts: [{ share: 20, name: "Troop", value: "$1" }, { share: 80, open: true }] }));
});

test("a record rewrites one field, and only to a name the narration has said", () => {
  const fields = [{ name: "Patient", value: "You" }, { name: "Pharmacy", value: "Rite Aid", to: "CVS" }];
  const check = (g) => truthProblem("record", g, { numberSaid: () => false, yearSaid: () => false, named: (n) => /cvs/i.test(n), text: "" });
  assert.equal(specProblem("record", "full", { fields }), null);
  assert.equal(check({ fields }), null);
  assert.match(check({ fields: [fields[0], { ...fields[1], to: "Walgreens" }] }), /isn't named/);
  assert.match(check({ fields: [...fields, { name: "Refill", value: "12 pills" }] }), /isn't said/);
  assert.match(specProblem("record", "full", { fields: fields.map((f) => ({ ...f, to: "CVS" })) }), /only one field/);
  assert.match(specProblem("record", "corner", { fields }), /can't go corner/);
});

test("a radius's rings run nearest first, and show only distances and shares that are said", () => {
  const rings = [{ distance: "2 miles", value: "2 in 3" }, { distance: "15 miles", value: "14 stores", beyond: true }];
  const check = (said) => truthProblem("radius", { rings }, { numberSaid: (n) => said.includes(n), yearSaid: () => false, named: () => true, text: "" });
  assert.equal(specProblem("radius", "full", { rings }), null);
  assert.match(specProblem("radius", "full", { rings: [...rings].reverse() }), /nearest first|only the last/);
  assert.equal(check([2, 3, 14, 15]), null);
  assert.match(check([2, 3, 15]), /isn't said/);
});

test("a closing map draws every store in its list, and names the last ones", async () => {
  const dir = mkdtempSync(join(tmpdir(), "closing-"));
  writeFileSync(join(dir, "stores.json"), JSON.stringify([[-122.52, 47.63], [-75.16, 39.95]]));
  const map = await closingMap({ dots: "stores.json", title: "Stores, January 2025", relight: true, stay: [{ label: "Bainbridge Island, WA", lat: 47.63, lon: -122.52, note: "Now a CVS" }] }, dir);
  assert.equal(map.dots.length, 2);
  assert.ok(map.dots[0][0] < map.dots[1][0], "west is left of east");
  assert.deepEqual([map.stay[0].x, map.stay[0].y], map.dots[0]);
  assert.equal(map.relight, true);
});

test("the catalog names exactly the drawn scenes remotion/graphics/ draws", () => {
  const read = (f) => readFileSync(new URL(`../remotion/graphics/${f}`, import.meta.url), "utf8");
  const more = read("drawing-acts.jsx").match(/export const MORE = \{(.+?)\}/s)[1];
  const opening = read("drawing-opening.jsx").match(/export const OPENING = \{(.+?)\}/s)[1];
  const deals = read("drawing-deals.jsx").match(/export const DEALS = \{(.+?)\}/s)[1];
  const grid = read("drawing-grid.jsx").match(/export const GRID = \{(.+?)\}/s)[1];
  const own = read("drawing.jsx").match(/const ACTS = \{(.+?)\}/s)[1];
  const drawn = [...`${own},${more},${opening},${deals},${grid}`.matchAll(/(\w+): \w+/g)].map((m) => m[1]).sort();
  assert.deepEqual(Object.keys(DRAWN).sort(), drawn);
});

test("a receipt's line can carry an amount said in an earlier shot; its total can't", () => {
  const check = (g) => truthProblem("fees", g, { numberSaid: (n) => [5, 21].includes(n), numberSaidSoFar: (n) => [16, 40].includes(n), yearSaid: () => false, named: () => true, text: "" });
  const lines = [{ text: "Auction price", amount: "+$16" }, { text: "Contracts", amount: "$5" }];
  assert.equal(check({ lines, total: { text: "A month", amount: "$21" } }), null);
  assert.match(check({ lines, total: { text: "A month", amount: "$40" } }), /isn't said in the shot/);
  assert.match(check({ lines: [{ text: "Other", amount: "$99" }] }), /isn't said by then/);
});
