// Wikimedia Commons: a refusal is never taken for an empty answer.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { api, cached, photoURL, savedSearch, searchCommons, searchCommonsVideos } from "../src/commons.mjs";
import { joinCredits } from "../src/credits.mjs";

const reply = (body) => new Response(JSON.stringify(body), { status: 200 });
async function withReplies(replies, run) {
  const real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = async () => reply(replies[Math.min(asked++, replies.length - 1)]);
  try {
    return { result: await run(), asked };
  } finally {
    globalThis.fetch = real;
  }
}
const busy = { error: { code: "cirrussearch-too-busy-error", info: "Search is currently too busy. Please try again later." } };

test("a busy search is asked again until it answers", async () => {
  const { result, asked } = await withReplies([busy, busy, { query: { pages: [{ title: "File:Jet.jpg" }] } }], () => api({}, { wait: 0 }));
  assert.equal(result.query.pages.length, 1);
  assert.equal(asked, 3);
});

test("a search that stays busy, or fails, stops the run rather than finding nothing", async () => {
  await assert.rejects(withReplies([busy], () => api({}, { wait: 0 })), /too busy/);
  await assert.rejects(withReplies([{ error: { code: "badvalue", info: "Unrecognized value" } }], () => api({}, { wait: 0 })), /Unrecognized/);
});

test("searches go to Wikimedia one at a time, and one that fails doesn't hold up the next", async () => {
  const real = globalThis.fetch;
  let [open, most] = [0, 0];
  globalThis.fetch = async (url) => {
    most = Math.max(most, ++open);
    await new Promise((r) => setTimeout(r, 2300));
    open--;
    return reply(url.includes("bad") ? { error: { code: "badvalue", info: "Unrecognized value" } } : { query: {} });
  };
  try {
    const all = await Promise.allSettled([api({ q: "bad" }), api({ q: "a" })]);
    assert.deepEqual(all.map((r) => r.status), ["rejected", "fulfilled"]);
    assert.equal(most, 1);
  } finally {
    globalThis.fetch = real;
  }
});

test("a photo is downloaded at a size Wikimedia keeps ready, not as the original", async () => {
  const photo = (width) => ({ query: { pages: [{ imageinfo: [{ width, url: "original", thumburl: "copy" }] }] } });
  assert.equal((await withReplies([photo(6000)], () => photoURL("Jet.jpg"))).result, "copy");
  const mid = await withReplies([photo(2048)], () => photoURL("Jet.jpg"));
  assert.deepEqual([mid.result, mid.asked], ["copy", 2]);
  assert.equal((await withReplies([photo(1200)], () => photoURL("Portrait.jpg"))).result, "original");
});

// A description's credits: one line per author and license, each link once.
test("credits by the same author and license share a line, and say what was changed", () => {
  assert.deepEqual(
    joinCredits([
      "Photo: Ana, CC BY 4.0: https://w.wiki/a",
      "Photo: Ben (BenPhotos), CC BY-SA 2.0: https://w.wiki/b",
      "Photo: Ana, CC BY 4.0 (cropped): https://w.wiki/a",
      "Photo: Ana, CC BY-SA 4.0 (sky extended): https://w.wiki/c",
      "Photo: Ana, CC BY 4.0: https://w.wiki/d",
      "Video: Coverr, Coverr License, Coverr: https://coverr.co/videos/x",
      "Aerial imagery: USDA NAIP, via USGS The National Map (public domain)",
    ]),
    [
      "Photos: Ana, CC BY 4.0: https://w.wiki/a (cropped), https://w.wiki/d",
      "Photo: Ben (BenPhotos), CC BY-SA 2.0: https://w.wiki/b",
      "Photo: Ana, CC BY-SA 4.0: https://w.wiki/c (sky extended)",
      "Video: Coverr, Coverr License, Coverr: https://coverr.co/videos/x",
      "Aerial imagery: USDA NAIP, via USGS The National Map (public domain)",
    ],
  );
});

test("an author's name from Commons comes without HTML", async () => {
  const { decodeEntities, plainText } = await import("../src/commons.mjs");
  assert.equal(decodeEntities("Peter &amp; Joyce Grace"), "Peter & Joyce Grace");
  assert.equal(decodeEntities("O&#39;Brien &#x2014; &quot;Doc&quot;"), "O'Brien — \"Doc\"");
  assert.equal(decodeEntities("AT&T &unknown;"), "AT&T &unknown;");
  assert.equal(plainText('<a href="//x">Harris &amp; Ewing</a>, photographer'), "Harris & Ewing, photographer");
});

test("a saved search is read without asking Commons, and a missing one is null", () => {
  const dir = mkdtempSync(join(tmpdir(), "commons-"));
  cached(dir, "photos", "a store").save([{ title: "A store.jpg" }]);
  assert.deepEqual(savedSearch(searchCommons, "a store", dir), [{ title: "A store.jpg" }]);
  assert.equal(savedSearch(searchCommonsVideos, "a store", dir), null);
});
