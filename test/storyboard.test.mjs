// The storyboard's key frames: the moments that matter, spread out, in time order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { keyFrames, saidAt, sceneFrames } from "../src/storyboard.mjs";

const fps = 30;
const sec = (s) => s * fps;
// Sixty scenes of 5 s: photos, with a chart at 2:00 and a map at 3:00; two parts.
const scenes = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, from: sec(i * 5), frames: sec(5), kind: i === 24 ? "chart" : i === 36 ? "map" : "photos", beats: i === 10 ? [{ kind: "tag", text: "47 DAYS", note: "", at: sec(1) }] : [] }));
scenes.push({ id: 61, from: sec(300), frames: sec(12), kind: "end" });
const plan = { scenes: scenes.map((s) => ({ id: s.id, part: s.id <= 30 ? "Hook" : "The fight" })), sentences: [{ id: 1, text: "First." }, { id: 2, text: "Second." }] };

test("key frames take the opening, each part, the first of each graphic, tags and the ending", () => {
  const frames = keyFrames({ scenes, plan, fps });
  const why = frames.map((f) => f.why);
  assert.equal(frames[0].frame, 15);
  assert.ok(why.includes("New part: The fight"));
  assert.ok(why.includes("First chart graphic") && why.includes("First map graphic"));
  assert.ok(why.some((w) => w.startsWith("Tag: 47 DAYS")));
  assert.equal(why.at(-1), "The ending");
  assert.ok(!frames.some((f) => f.kind === "end"), "never the end screen");
  for (const [i, f] of frames.entries()) {
    assert.equal(f.n, i + 1);
    if (i) assert.ok(f.frame - frames[i - 1].frame >= sec(3), "at least 3 s apart");
  }
});

test("no more than asked for, and a meeting clip gets its own frame", () => {
  const frames = keyFrames({ scenes, plan, fps, most: 6, clips: [{ from: sec(150), frames: sec(20), speaker: "Council member" }] });
  assert.equal(frames.length, 6);
  assert.ok(frames.some((f) => f.why === "Meeting clip: Council member"));
});

test("what's said at a moment is the sentence under it", () => {
  const timing = { sentences: [{ id: 1, start: 0, end: 2 }, { id: 2, start: 2.2, end: 5 }] };
  assert.equal(saidAt(plan, timing, 1), "First.");
  assert.equal(saidAt(plan, timing, 3), "Second.");
  // A quarter second before a sentence starts, it's the one coming.
  assert.equal(saidAt(plan, timing, 2.1), "Second.");
  assert.equal(saidAt(plan, timing, 1.9), "First.");
});

test("named scenes are drawn twice each, early and late, in order", () => {
  const frames = sceneFrames(scenes, [3, 5], fps);
  assert.deepEqual(frames.map((f) => f.scene), [3, 3, 5, 5]);
  assert.ok(frames.every((f) => f.frame >= sec((f.scene - 1) * 5) && f.frame < sec(f.scene * 5)));
});
