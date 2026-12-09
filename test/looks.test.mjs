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

test("the standing look zooms on every cut, as the renders before looks did", () => {
  const list = scenes();
  list[1].lead = { frames: 60, map: {} };
  applyTransitions(loadLook("desk"), list, plan);
  assert.ok(list.filter((s) => s.cut).every((s) => s.transition === "zoom"));
  assert.equal(list[1].lead.transition, "zoom");
  assert.deepEqual(lookProp(loadLook("desk")), { id: "desk" });
});

test("every look file is complete and uses fonts the renderer loads", () => {
  const theme = readFileSync(new URL("../remotion/theme.js", import.meta.url), "utf8");
  const loadable = [...theme.matchAll(/^\s+"?([A-Z][\w ]+?)"?: \[load/gm)].map((m) => m[1]);
  assert.ok(loadable.includes("Barlow Condensed"));
  const baseColors = [...theme.slice(theme.indexOf("export const colors")).matchAll(/^\s+(\w+): "/gm)].map((m) => m[1]);
  for (const id of lookIds()) {
    const look = loadLook(id);
    assert.equal(look.id, id);
    assert.ok(look.name && look.for && look.about, `${id}: name, for and about`);
    for (const reason of REASONS) assert.ok(TRANSITIONS.includes(look.transitions?.[reason]), `${id}: a transition for ${reason}`);
    for (const name of Object.values(look.fonts ?? {})) assert.ok(loadable.includes(name), `${id}: ${name} isn't loaded in remotion/theme.js`);
    // A look that changes the palette changes all of it, so nothing is left in the standing look's colours.
    // (Less the brand's amber, and accentInk, which a light look sets.)
    if (look.colors) assert.deepEqual(Object.keys(look.colors).filter((k) => k !== "accentInk").sort(), [...baseColors].sort(), `${id}: every colour`);
    if (look.label) assert.ok(["bar", "box", "typed"].includes(look.label));
    if (look.tag) assert.ok(["big", "box", "stamp"].includes(look.tag));
  }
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

test("every look keeps the brand, and its amber words can be read on its own ground", () => {
  const brand = loadBrand();
  assert.ok(brand.colors.accent && brand.fonts.figure && brand.keeps.length);
  const theme = readFileSync(new URL("../remotion/theme.js", import.meta.url), "utf8");
  assert.match(theme, /\.\.\.look\.colors,\s*\.\.\.brand\.colors,/, "the brand's colours come after the look's");
  assert.match(theme, /\.\.\.look\.fonts,[^}]*\.\.\.brand\.fonts,/, "the brand's fonts come after the look's");
  for (const id of lookIds()) {
    const look = loadLook(id);
    for (const key of Object.keys(brand.colors)) assert.equal(look.colors?.[key], undefined, `${id} sets the brand's ${key}`);
    for (const key of Object.keys(brand.fonts)) assert.equal(look.fonts?.[key], undefined, `${id} sets the brand's ${key}`);
    const ink = look.colors?.accentInk ?? brand.colors.accent;
    const ground = look.colors?.background ?? "#0E1420";
    const paper = look.colors?.paper ?? "#F4F0E6";
    // Big type, so 3:1 (WCAG's floor for large text).
    assert.ok(contrast(ink, ground) >= 3, `${id}: amber words ${ink} on ${ground} at ${contrast(ink, ground).toFixed(2)}:1`);
    if (look.tag === "stamp") assert.ok(contrast(ink, paper) >= 3, `${id}: the stamp ${ink} on ${paper}`);
  }
});
