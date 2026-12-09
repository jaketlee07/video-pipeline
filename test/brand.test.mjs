import assert from "node:assert/strict";
import { test } from "node:test";
import { loadBrand, nameTab } from "../src/looks.mjs";
import { sfxEvents } from "../src/sfx.mjs";

test("the name tab says the channel's name, with no number on it", () => {
  const { tab } = loadBrand();
  assert.deepEqual(tab.words, ["EVERYDAY", "CASE STUDY"]);
  assert.ok(!/\d/.test(tab.words.join(" ")));
});

test("the name tab lands with a pop, and a logo's swish next to it gives way", () => {
  const fps = 30;
  const tab = nameTab(fps);
  assert.ok(tab.in < tab.land && tab.land < tab.out);
  const scenes = [{ id: 1, kind: "footage", from: 0, frames: 150, cut: false, beats: [{ kind: "logo", at: tab.land + 4 }, { kind: "label", at: 60 }] }];
  const sounds = sfxEvents(scenes, fps, [], { tab });
  assert.ok(sounds.some((s) => s.sound.startsWith("pop") && s.from === tab.land), "the tab's pop");
  assert.ok(!sounds.some((s) => s.sound === "swish"), "the logo's swish gives way");
  assert.ok(sounds.some((s) => s.sound.startsWith("pop") && s.from === 60), "a label later still pops");
  assert.ok(sfxEvents(scenes, fps).some((s) => s.sound === "swish"), "without the tab, the logo keeps its swish");
});

test("sounds follow what's on screen: how a cut moves, a look's tags and labels, a building in 3D", () => {
  const fps = 30;
  const scenes = [
    { id: 1, kind: "footage", from: 0, frames: 150, cut: false, beats: [{ kind: "tag", text: "1 OF 3", at: 40 }, { kind: "label", at: 100 }] },
    { id: 2, kind: "footage", from: 150, frames: 150, cut: true, transition: "slide" },
    { id: 3, kind: "footage", from: 300, frames: 150, cut: true, transition: "iris" },
    { id: 4, kind: "footage", from: 450, frames: 200, cut: true, transition: "cut", media: { kind: "change", build: "sink", wipeAt: 84 } },
  ];
  const plain = sfxEvents(scenes, fps).map((s) => s.sound);
  assert.ok(plain.some((s) => s.startsWith("slide")) && plain.includes("shutter") && plain.includes("build-sink"));
  assert.ok(!plain.some((s) => s.startsWith("whoosh")), "no whoosh on a slide, an iris or a straight cut");
  const archive = sfxEvents(scenes, fps, [], { look: { tag: "stamp", label: "typed" } }).map((s) => s.sound);
  assert.ok(archive.includes("stamp") && archive.includes("typed"));
  assert.ok(sfxEvents(scenes, fps, [], { look: { tag: "receipt" } }).some((s) => s.sound === "receipt"));
});
