import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { REASONS, TRANSITIONS, applyTransitions, cutReasons, loadBrand, loadLook, lookIds, lookProp } from "../src/looks.mjs";

const plan = [
  { id: 1, part: "Hook", narration: "In 2008 the mall was still open.", place: "North Randall, Ohio" },
  { id: 2, part: "Hook", narration: "Shoppers still came on weekends.", place: "North Randall, Ohio" },
  { id: 3, part: "Hook", narration: "By 2015 it was empty.", place: "North Randall, Ohio" },
  { id: 4, part: "The deal", narration: "The village made a deal.", place: "North Randall, Ohio" },
  { id: 5, part: "The deal", narration: "Across town, Warrensville Heights watched.", place: "Warrensville Heights, Ohio" },
  { id: 6, part: "The deal", narration: "It cost $9 million.", place: null },
  { id: 7, part: "The deal", narration: "That was the price.", place: null },
];
const scenes = () => [
  { id: 1, kind: "footage", cut: false },
  { id: 2, kind: "footage", cut: true },
  { id: 3, kind: "footage", cut: true },
  { id: 4, kind: "footage", cut: true },
  { id: 5, kind: "footage", cut: true },
  { id: 6, kind: "number", cut: true },
  { id: 7, kind: "footage", cut: false, held: true },
];

test("each cut gets its reason: part, time, place, reveal, next", () => {
  const r = cutReasons(scenes(), plan);
  assert.deepEqual(Object.fromEntries(r), { 2: "next", 3: "time", 4: "part", 5: "place", 6: "reveal" });
});

test("a map before a shot makes it a change of place", () => {
  const list = scenes();
  list[1].lead = { frames: 60, map: {} };
  assert.equal(cutReasons(list, plan).get(2), "place");
});

test("a look sets each cut's transition, and a map before a shot comes in with a zoom or a cut", () => {
  const list = scenes();
  list[1].lead = { frames: 60, map: {} };
  const counts = applyTransitions(loadLook("archive"), list, plan);
  assert.equal(list[2].transition, "dissolve");
  assert.equal(list[3].transition, "wipe");
  assert.equal(list[0].transition, undefined);
  assert.equal(list[1].lead.transition, "cut");
  assert.deepEqual(counts, { dissolve: 3, wipe: 1, cut: 1 });
});

test("the standing look varies its cuts by reason, and a map before a shot comes in with its zoom", () => {
  const list = scenes();
  list[1].lead = { frames: 60, map: {} };
  const counts = applyTransitions(loadLook("desk"), list, plan);
  assert.deepEqual(
    list.filter((s) => s.transition).map((s) => [s.id, s.transition]),
    [[2, "zoom"], [3, "dissolve"], [4, "wipe"], [5, "zoom"], [6, "cut"]],
  );
  assert.equal(list[1].lead.transition, "zoom");
  assert.ok(Object.keys(counts).length >= 3, "at least three kinds of cut");
  assert.deepEqual(lookProp(loadLook("desk")), { id: "desk" });
});

test("every look file is complete, and changes only what the brand lets it", () => {
  const brand = loadBrand();
  const theme = readFileSync(new URL("../remotion/theme.js", import.meta.url), "utf8");
  const loadable = [...theme.matchAll(/^\s+"?([A-Z][\w ]+?)"?: \[load/gm)].map((m) => m[1]);
  for (const name of Object.values(brand.fonts)) assert.ok(loadable.includes(name), `the brand's ${name} isn't loaded in remotion/theme.js`);
  const baseColors = [...theme.slice(theme.indexOf("export const colors")).matchAll(/^\s+(\w+): /gm)].map((m) => m[1]);
  for (const key of brand.looksMayChange.colors) assert.ok(baseColors.includes(key), `looksMayChange names ${key}, which the theme doesn't have`);
  const kinds = new Set();
  for (const id of lookIds()) {
    const look = loadLook(id);
    assert.equal(look.id, id);
    assert.ok(look.name && look.for && look.about, `${id}: name, for and about`);
    for (const reason of REASONS) assert.ok(TRANSITIONS.includes(look.transitions?.[reason]), `${id}: a transition for ${reason}`);
    assert.ok(new Set(Object.values(look.transitions)).size >= 3, `${id}: at least three kinds of cut`);
    assert.equal(look.fonts, undefined, `${id} sets fonts`);
    // A look that tints the ground tints all of it, so nothing is left in the standing look's navy.
    if (look.colors) assert.deepEqual(Object.keys(look.colors).sort(), [...brand.looksMayChange.colors].sort(), `${id}: every colour it may tint`);
    if (look.label) assert.ok(["bar", "box", "typed", "survey"].includes(look.label));
    if (look.tag) assert.ok(["big", "box", "stamp", "receipt"].includes(look.tag));
    if (look.ground) assert.ok(["dots", "grid", "ruled", "grain", "plain"].includes(look.ground));
    if (look.layouts?.photo) assert.ok(["full", "print"].includes(look.layouts.photo));
    if (look.layouts?.number) assert.ok(["center", "receipt", "split"].includes(look.layouts.number));
    kinds.add(JSON.stringify([look.label ?? "bar", look.tag ?? "big", look.ground ?? "dots"]));
  }
  assert.equal(kinds.size, lookIds().length, "no two looks set labels, tags and the ground alike");
});

// WCAG contrast between two #RRGGBB colours.
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("every look keeps the brand: a dark ground, the light text and the amber read on it", () => {
  const brand = loadBrand();
  assert.ok(brand.colors.accent && brand.fonts.figure && brand.keeps.length);
  const theme = readFileSync(new URL("../remotion/theme.js", import.meta.url), "utf8");
  assert.match(theme, /\.\.\.look\.colors,\s*\.\.\.brand\.colors,/, "the brand's colours come after the look's");
  assert.doesNotMatch(theme, /look\.fonts|look\.caps/, "a look can't set the type or the capitals");
  const text = theme.match(/^\s+text: "(#\w{6})"/m)[1];
  const paper = theme.match(/^\s+paper: "(#\w{6})"/m)[1];
  // The stamp is amber on paper: the darker amber, big, so 3:1.
  assert.ok(contrast(brand.colors.accentOnPaper, paper) >= 3, `the stamp ${brand.colors.accentOnPaper} on ${paper}`);
  for (const id of lookIds()) {
    const look = loadLook(id);
    const ground = look.colors?.background ?? theme.match(/^\s+background: "(#\w{6})"/m)[1];
    const panel = look.colors?.panel ?? theme.match(/^\s+panel: "(#\w{6})"/m)[1];
    assert.ok(luminance(ground) < 0.03 && luminance(panel) < 0.05, `${id}: the ground ${ground} is dark`);
    // Body text, so 7:1 (WCAG AAA); amber is big type, so 3:1.
    assert.ok(contrast(text, ground) >= 7, `${id}: text on ${ground} at ${contrast(text, ground).toFixed(2)}:1`);
    assert.ok(contrast(brand.colors.accent, panel) >= 3, `${id}: amber on ${panel} at ${contrast(brand.colors.accent, panel).toFixed(2)}:1`);
    if (look.colors?.accent2) assert.ok(contrast(look.colors.accent2, ground) >= 4.5, `${id}: the second colour on its ground`);
  }
});
