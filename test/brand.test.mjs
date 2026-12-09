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
