import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { workingTitle } from "../src/paths.mjs";

const slug = "test-working-title-0000";
const dir = fileURLToPath(new URL(`../media/${slug}/`, import.meta.url));

test("the pitch's title 1 is the title the steps write for", () => {
  mkdirSync(`${dir}pitch`, { recursive: true });
  try {
    writeFileSync(`${dir}pitch/pitch.json`, JSON.stringify({ titles: [{ title: "Is Six Flags Going Bankrupt Again?", why: "…" }, { title: "Second", why: "…" }] }));
    assert.equal(workingTitle({ slug, title: "Why Six Flags Is Getting Rid of Its Parks" }), "Is Six Flags Going Bankrupt Again?");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a pitch made of pairs: the best pair's title", () => {
  mkdirSync(`${dir}pitch`, { recursive: true });
  try {
    writeFileSync(`${dir}pitch/pitch.json`, JSON.stringify({ pairs: [{ title: "Best Pair Title", thumbnail: {} }, { title: "Alternative", thumbnail: {} }] }));
    assert.equal(workingTitle({ slug, title: "A Row Title" }), "Best Pair Title");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("without a pitch, the row's title", () => {
  assert.equal(workingTitle({ slug, title: "A Row Title" }), "A Row Title");
});
