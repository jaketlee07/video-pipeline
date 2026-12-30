import assert from "node:assert/strict";
import { test } from "node:test";
import { pitchForSteps } from "../src/notion.mjs";
import { pitchMarkdown, thumbnailLine } from "../src/pitch.mjs";

const pair = (title, extra = {}) => ({
  title,
  pattern: "a contradiction",
  thumbnail: { picture: "The store with its sign, from the material's photo", headline: "GONE", accent: "GONE", callout: "700 stores", bold: "" },
  glance: "A famous store, closed",
  why: "It names the brand",
  rests: "The auction results",
  status: "backed",
  ...extra,
});

const pitch = {
  angles: [
    { question: "First angle?", subFormat: "What happens when", case: "One case", story: "The story.", show: "A photo.", verdict: "strong", why: "Why." },
    { question: "Second angle?", subFormat: "Rise and fall", case: "Another case", story: "The story.", show: "A chart.", verdict: "possible", why: "Why." },
  ],
  pick: 1,
  ratings: { recordings: "thin", documents: "strong", people: "some", places: "strong" },
  patterns: [{ pattern: "an extreme", examples: ["The Only One"], why: "It pulls." }],
  pairs: [pair("The Best One"), pair("Second Choice", { status: "check first" }), pair("Third Choice")],
  opening: "Forty words of narration.",
  verdict: "strong",
  why: "People would click.",
  check: ["The lease count"],
};

test("the best pair comes first, then the alternatives, numbered from 2", () => {
  const md = pitchMarkdown(pitch, "### Angle 1\nThe material.");
  const best = md.indexOf("### Best title and thumbnail");
  const alternatives = md.indexOf("### Alternatives");
  assert.ok(best >= 0 && best < alternatives, "Best before Alternatives");
  assert.ok(md.indexOf('"The Best One"') > best && md.indexOf('"The Best One"') < alternatives);
  assert.match(md, /\*\*2\. "Second Choice"\*\* \(a contradiction; check first\)/);
  assert.match(md, /\*\*3\. "Third Choice"\*\*/);
  assert.ok(alternatives < md.indexOf("### Verdict on angle 1: First angle?"));
  assert.match(md, /### First 15 seconds \(for the best pair\)\n\n"The Best One"\n\nForty words/);
});

test("the later steps get the pairs and the patterns, not the other angles or the material", () => {
  const steps = pitchForSteps(pitchMarkdown(pitch, "### Angle 1\nThe material."));
  for (const kept of ["The Best One", "Second Choice", "### What's winning", "### First 15 seconds", "### Check before Go"]) assert.ok(steps.includes(kept), kept);
  assert.ok(!steps.includes("Second angle?"), "the other angles are dropped");
  assert.ok(!steps.includes("The material."), "the material is dropped");
  assert.ok(pitchForSteps(pitchMarkdown(pitch, "### Angle 1\nThe material."), { material: true }).includes("The material."));
});

test("a thumbnail with no headline, callout or device says so plainly", () => {
  assert.equal(thumbnailLine({ picture: "A jet cut in three, each piece tagged with a logo", headline: "", accent: "", callout: "", bold: "" }), "A jet cut in three, each piece tagged with a logo. No headline.");
  assert.equal(
    thumbnailLine({ picture: "The sign.", headline: "SOLD", accent: "SOLD", callout: "$20M for the name", bold: "a red stamp" }),
    'The sign. Headline **SOLD** (color "SOLD"). Callout: $20M for the name. Bold: a red stamp.',
  );
});
