// The parts of src/notion.mjs that need no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { youtubeLink } from "../src/notion.mjs";

test("a video's own link is its YouTube: line, never one that inspired it", () => {
  const inspired = 'Inspired by:\n- "A video" (A channel) https://youtu.be/aaaaaaaaaaa';
  assert.equal(youtubeLink(inspired), null);
  assert.equal(youtubeLink(`YouTube: https://youtu.be/bbbbbbbbbbb\n${inspired}`), "https://youtu.be/bbbbbbbbbbb");
  assert.equal(youtubeLink(""), null);
});
