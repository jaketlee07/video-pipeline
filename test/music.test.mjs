import assert from "node:assert/strict";
import { test } from "node:test";
import { library, placeTracks, playable } from "../src/music.mjs";

const tracks = ["1-paper-trail", "2-receipt", "3-main-street", "4-field-notes"].map((title) => ({ file: `curious/${title}.mp3`, mood: "curious", title, duration: 150 }));
const parts = [{ name: "Hook", start: 0, end: 100 }];

test("a stretch starts on the track picked for it, and otherwise on one the last two videos didn't play", () => {
  const named = placeTracks(parts, [{ mood: "curious", track: "3-main-street" }], tracks, 100, "seed");
  assert.equal(named[0].track.title, "3-main-street");
  const recent = new Map([["curious/1-paper-trail.mp3", 2], ["curious/2-receipt.mp3", 1], ["curious/3-main-street.mp3", 1]]);
  const fresh = placeTracks(parts, [{ mood: "curious" }], tracks, 100, "seed", recent);
  assert.equal(fresh[0].track.title, "4-field-notes");
  // A name that isn't one of the mood's tracks is let go.
  assert.ok(placeTracks(parts, [{ mood: "curious", track: "9-nothing" }], tracks, 100, "seed")[0].track);
});

test("the music library describes every track, each name once", () => {
  const { moods, seconds, underVoice } = library();
  assert.ok(seconds >= 45 && underVoice);
  for (const [mood, { for: use, tracks: list }] of Object.entries(moods)) {
    assert.ok(use, `${mood}: what it's for`);
    assert.ok(list.length >= 3, `${mood}: at least three tracks`);
    assert.equal(new Set(list.map((t) => t.name)).size, list.length, `${mood}: names repeat`);
    for (const t of list) assert.ok(/^[a-z-]+$/.test(t.name) && t.sound.length > 40, `${mood}/${t.name}`);
  }
});

test("tracks with drums are never played; a track the library doesn't describe is kept", () => {
  const kept = playable([...tracks, { file: "curious/9-hand-added.mp3", mood: "curious", title: "9-hand-added", duration: 150 }]).map((t) => t.title);
  assert.deepEqual(kept, ["1-paper-trail", "3-main-street", "9-hand-added"]);
});
