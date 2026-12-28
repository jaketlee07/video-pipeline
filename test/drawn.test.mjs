// Graphics that pop as they're said, as many as a shot has room for, and the count of
// drawn scenes and repeated pictures (the owner's rules, 2026-12-28).
import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseGraphics, partTimes, popAt, withPartTimes, yearAt } from "../src/beats.mjs";
import { drawnSection } from "../src/direction.mjs";
import { drawnLines, drawnReport } from "../src/drawn.mjs";
import { withDrawings } from "../src/short-draw.mjs";

// A sentence as a shot hears it, a word every half second.
const hear = (text) => text.split(" ").map((t, i) => ({ at: i * 0.5, text: t, word: t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") }));

test("a timeline's dates land as their years are said, in words or digits", () => {
  const said = hear("It opened in twenty eighteen and closed in twenty twenty-six for good");
  assert.equal(yearAt(said, 2018), 1.5);
  assert.equal(yearAt(said, 2026), 4);
  const g = { items: [{ when: "2018", what: "opens" }, { when: "JAN 2026", what: "closes" }] };
  assert.deepEqual(partTimes("timeline", g, said), [1.5, 4]);
  assert.deepEqual(withPartTimes("timeline", g, [1.5, 4], 1).items.map((i) => i.on), [0.5, 3]);
});

test("bars land on their numbers, in whatever order they're said, and on a cue first", () => {
  const said = hear("Go had 15 stores while Fresh had 57 of them");
  assert.deepEqual(partTimes("versus", { items: [{ name: "Fresh", value: "57" }, { name: "Go", value: "15" }] }, said), [3.5, 1]);
  assert.deepEqual(partTimes("versus", { items: [{ name: "Fresh", value: "57", cue: "while Fresh" }, { name: "Go", value: "15" }] }, said), [2, 1]);
});

test("a part that isn't heard lands after the one before it and ahead of the next; none heard keeps its own rhythm", () => {
  const said = hear("They paid 20 dollars then a thing and 45 dollars in all");
  const g = { lines: [{ value: "$20" }, { op: "+", value: "$25", what: "mystery" }], result: { value: "$45" } };
  assert.deepEqual(partTimes("sum", g, said), [1, 1.5, 4]);
  assert.equal(withPartTimes("sum", g, [1, 1.5, 4], 0).result.on, 4);
  assert.equal(partTimes("versus", { items: [{ name: "Alpha", value: "7" }, { name: "Beta", value: "9" }] }, said), null);
  assert.equal(partTimes("counter", { value: "45" }, said), null);
});

test("a single number waits for its word, and a change keeps the time it starts from", () => {
  const said = hear("What it had at the very end was 72 stores");
  assert.equal(popAt("counter", { value: "72 STORES" }, 0, said), 3.65);
  assert.equal(popAt("counter", { value: "72 STORES" }, 3.5, said), 3.5);
  assert.equal(popAt("trend", { from: "10", value: "72" }, 0, said), 0);
});

test("a shot holds as many graphics as have time to be read", () => {
  const at = (...times) => times.map((t) => ({ at: t }));
  assert.deepEqual(chooseGraphics(at(0, 3, 6), { length: 9 }).chosen.map((b) => b.at), [0, 3, 6]);
  const tight = chooseGraphics(at(0, 1, 3, 8), { length: 9 });
  assert.deepEqual(tight.chosen.map((b) => b.at), [0, 3]);
  assert.match(tight.left[0].why, /graphic before it/);
  assert.match(tight.left[1].why, /end of its shot/);
});

test("the count of drawn scenes says what's thin, and which pictures keep coming back", () => {
  const drawing = { kind: "graphic", graphic: "drawing", g: { kind: "drawing" }, at: 0, until: 300 };
  const photo = (from) => ({ kind: "footage", from, frames: 300, media: { src: "a.jpg" } });
  const thin = drawnReport([photo(0), photo(300), photo(600), { ...photo(900), beats: [drawing] }, photo(1200 + 4500)]);
  assert.equal(thin.count, 1);
  assert.deepEqual(thin.repeats, [{ src: "a.jpg", at: ["0:00", "0:10", "0:20", "3:10"] }], "a drawing over a photo hides it");
  assert.match(drawnLines(thin).join(), /none from 0:40–3:20/);
  assert.match(drawnLines(drawnReport([photo(0)])).join(), /none in the first two minutes/);
});

test("the direction lists each drawn scene and which are new", () => {
  const s = { name: "A refill", moment: "they came back", what: "A person walks in.", size: "small" };
  assert.match(drawnSection([{ ...s, act: "new" }, { ...s, act: "shop" }]), /new, small[\s\S]*act "shop"[\s\S]*1 of these is new/);
});

test("a Short's drawings replace its earlier ones in the library, and nobody else's", () => {
  const got = withDrawings([{ id: "photo", file: "photos/a.jpg" }, { id: "short-x-old", file: "shorts/x/drawn/old.jpg" }], { name: "x", ids: ["new"], folder: "shorts/x/drawn" });
  assert.deepEqual(got.map((r) => r.id), ["photo", "short-x-new"]);
});
