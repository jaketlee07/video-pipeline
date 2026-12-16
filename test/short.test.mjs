// A Short's plan: words to times, ready-made shots to what's drawn, and the checks
// made before rendering (src/short-plan.mjs).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isShort, reportMarkdown } from "../src/performance.mjs";
import { ffmpeg, thumbnailOf } from "../src/short-build.mjs";
import { KINDS, buildShot, captionsOf, cropRound, cueAt, filesOf, problemsOf, srtOf, timeShots, viewsOf, wantsOf } from "../src/short-plan.mjs";
import { boxFrom } from "../src/subjects.mjs";

// Half a second a word, unless a pause is asked for.
const say = (text) => text.split(" ").map((t, i) => ({ text: t, start: i * 0.5, end: i * 0.5 + 0.4 }));
const size = { w: 2000, h: 1500 };
const tools = { find: () => [0.4, 0.3, 0.6, 0.6], sizeOf: () => size, creditOf: () => "Photo: Someone" };
const near = (a, b, by = 0.002) => assert.ok(Math.abs(a - b) <= by, `${a} isn't near ${b}`);

test("a cue is found by its words, punctuation aside, and by its turn", () => {
  const words = say('The dog sued. "The dog," he said, won 75% of it.');
  assert.equal(cueAt(words, "the dog"), 0);
  assert.equal(cueAt(words, "the dog#2"), 1.5);
  assert.equal(cueAt(words, "dog", 1), 2);
  assert.equal(cueAt(words, "75%"), 4);
  assert.throws(() => cueAt(words, "cat"), /isn't said/);
});

test("captions break where the picture changes, and none outlasts the next", () => {
  const words = say("one two three four five six");
  assert.deepEqual(captionsOf(words, [0.95]).map((l) => l.words.map((w) => w.text).join(" ")), ["one two", "three four five", "six"]);
  const lines = captionsOf(words);
  for (const [i, l] of lines.entries()) if (lines[i + 1]) assert.ok(l.end <= lines[i + 1].start);
});

test("the captions file runs in order with no overlaps", () => {
  const srt = srtOf(say("Amazon should be the villain of this story. Instead, it got the land."));
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:0/);
  const times = [...srt.matchAll(/(\d\d):(\d\d):(\d\d),(\d{3})/g)].map((m) => m[1] * 3600 + m[2] * 60 + +m[3] + m[4] / 1000);
  for (const [i, t] of times.entries()) if (i) assert.ok(t >= times[i - 1]);
});

test("a circle's crop is square in pixels and stays in the picture when it fits", () => {
  const [x0, y0, x1, y1] = cropRound([0.9, 0.4, 1, 0.6], size, { square: true });
  near((x1 - x0) * size.w, (y1 - y0) * size.h, 1);
  assert.ok(x0 >= 0 && x1 <= 1 && y0 >= 0 && y1 <= 1);
});

test("a full picture never shows past its photo, whichever way it moves", () => {
  const area = [0.1, 0.2, 0.9, 0.9];
  for (const move of ["in", "out", "hold"]) {
    for (const box of [[0.1, 0.2, 0.2, 0.3], [0.8, 0.8, 0.9, 0.9], [0.1, 0.2, 0.9, 0.9]]) {
      const views = viewsOf(box, size, { move, area });
      for (const [cx, cy, share] of [views.from, views.to]) {
        const tall = (share * size.w * (1920 / 1080)) / size.h;
        assert.ok(cx - share / 2 >= area[0] - 0.001 && cx + share / 2 <= area[2] + 0.001, `${move} across`);
        assert.ok(cy - tall / 2 >= area[1] - 0.001 && cy + tall / 2 <= area[3] + 0.001, `${move} down`);
      }
    }
  }
});

test("a thumbnail is everything at once, with no voice, and takes no share-alike photo", async () => {
  const base = mkdtempSync(join(tmpdir(), "short-thumb-"));
  try {
    const dir = join(base, "shorts/one");
    for (const d of [dir, join(base, "photos")]) mkdirSync(d, { recursive: true });
    ffmpeg("-f", "lavfi", "-i", "color=gray:s=400x800", "-frames:v", "1", join(base, "photos/a.jpg"));
    const photo = (license) => writeFileSync(join(base, "photos/library.json"), JSON.stringify([{ file: "photos/a.jpg", author: "Someone", license, source: "https://example.com" }]));
    writeFileSync(join(dir, "thumbnail.json"), JSON.stringify({ file: "photos/a.jpg", from: [0.5, 0.5, 1], to: [0.5, 0.5, 1], parts: [{ type: "stamp", text: "SUED", box: [540, 900] }] }));
    photo("CC BY 2.0");
    const { timed, files, pictures } = await thumbnailOf(dir, base);
    assert.deepEqual([timed.shots.length, timed.sfx, files, pictures.length], [1, [], ["photos/a.jpg"], 1]);
    assert.equal(timed.shots[0].still, true);
    assert.equal(timed.shots[0].parts[0].at, 0);
    photo("CC BY-SA 4.0");
    await assert.rejects(thumbnailOf(dir, base), /CC BY-SA 4.0/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("every ready-made shot builds, with its credit and cue kept", () => {
  const p = { picture: "photos/a.jpg", of: "the sign" };
  const extra = {
    pair: { left: p, right: { ...p, cue: "two" }, between: "VS", loser: "right", loses: "three" },
    board: { places: [p, null, p] },
    steps: { ...p, steps: [{ text: "ONE", cue: "one", ring: "the mouth" }, { text: "TWO", cue: "two", ring: "all" }] },
    quote: { picture: "photos/a.jpg", lines: [{ text: "agrees that", cue: "two" }], ring: { text: "agrees", cue: "three" } },
    share: { picture: "photos/a.jpg", lit: 4, counts: "two", title: "SPENT ONLINE" },
    number: { ...p, value: 177, prefix: "$", suffix: " MILLION", counts: "two", label: { text: "FOR THE WAREHOUSE", cue: "three" } },
  };
  for (const kind of Object.keys(KINDS)) {
    const shot = { kind, cue: "one", ...(extra[kind] ?? p) };
    const built = buildShot(shot, 1, tools);
    assert.equal(built.cue, "one", kind);
    assert.equal(built.credit, "Photo: Someone", kind);
    assert.ok(built.file && Array.isArray(built.parts), kind);
    const timed = timeShots([{ parts: [] }, built], { words: say("zero one two three four"), duration: 2.5 });
    assert.ok(timed.shots[1].parts.every((x) => Number.isFinite(x.at)), kind);
  }
  assert.throws(() => buildShot({ kind: "spin" }, 0, tools), /there's no "spin" shot/);
});

test("the plan lists what to look up, once written by name", () => {
  const shots = [
    { kind: "full", picture: "a.jpg", of: "the moose" },
    { kind: "full", picture: "b.png", box: [0, 0, 1, 1] },
    { kind: "quote", picture: "c.jpg", lines: ["agrees that"], ring: { text: "agrees" } },
  ];
  assert.deepEqual(wantsOf(shots), [{ file: "a.jpg", what: "the moose" }, { file: "c.jpg", text: "agrees that" }, { file: "c.jpg", text: "agrees" }]);
  assert.equal(wantsOf(shots, (f) => f === "b.png").filter((w) => w.file === "b.png").length, 1);
  assert.deepEqual(filesOf({ file: "x.jpg", parts: [{ file: "y.jpg" }, { file: "x.jpg" }] }), ["x.jpg", "y.jpg"]);
});

test("a shot out of order, or a cue past its shot's end, is refused", () => {
  const timing = { words: say("one two three four five"), duration: 3 };
  assert.throws(() => timeShots([{}, { cue: "two" }, { cue: "two" }], timing), /before the one ahead/);
  assert.throws(() => timeShots([{ parts: [{ type: "text", text: "X", y: 300, size: 100, cue: "four" }] }, { cue: "three" }], timing), /after the shot has ended/);
});

test("captions go as the picture takes over the words", () => {
  const { captions } = timeShots([{ parts: [], captionsUntil: "three" }], { words: say("one two three four"), duration: 2 });
  assert.ok(captions.every((c) => c.end <= 1.001 && c.start < 1));
});

test("the checks catch overlaps, repeats, soft pictures and long stills", () => {
  const words = say("one two three four five six seven eight nine ten eleven twelve");
  const check = (shot) => problemsOf(timeShots([shot], { words, duration: 6 })).join("\n");
  assert.match(check({ parts: [{ type: "text", text: "ON THE CAPTION", y: 1130, size: 100 }] }), /sits on the caption/);
  assert.match(check({ parts: [{ type: "text", text: "A", y: 300, size: 150 }, { type: "text", text: "B", y: 320, size: 150 }] }), /overlap/);
  assert.match(check({ parts: [{ type: "text", text: "FAR TOO MANY WORDS FOR ONE LINE", y: 300, size: 150 }] }), /too wide/);
  assert.match(check({ file: "a.jpg", w: 500, h: 400, parts: [] }), /look soft/);
  assert.match(check({ parts: [] }), /Nothing new for/);
  assert.match(check({ parts: [{ type: "text", text: "ONE TWO THREE FOUR", y: 300, size: 100 }] }), /repeats the caption/);
});

test("Gemini's boxes become shares, and nonsense becomes nothing", () => {
  assert.deepEqual(boxFrom([100, 200, 300, 400]), [0.2, 0.1, 0.4, 0.3]);
  assert.equal(boxFrom([]), null);
  assert.equal(boxFrom([100, 200, 100, 200]), null);
});

test("Shorts are told apart from videos by length, or by having been noted", () => {
  assert.equal(isShort({ id: "a", seconds: 53 }), true);
  assert.equal(isShort({ id: "b", seconds: 900 }), false);
  assert.equal(isShort({ id: "c", seconds: 900 }, new Map([["c", {}]])), true);
});

test("the performance report lists Shorts apart from the videos", () => {
  const one = (id, title, seconds, views, engagedViews) => ({ id, title, url: `https://youtu.be/${id}`, seconds, views, published: "2026-12-10T12:00:00Z", traffic: null, analytics: { views, engagedViews, minutesWatched: 40, averageViewSeconds: 30, averageViewPercent: 0.6 } });
  const snapshot = { date: "2026-12-20", takenAt: "2026-12-20T12:00:00Z", source: "analytics", channel: null, missing: [], videos: [one("a", "A Full Video", 900, 100, 40)], shorts: [{ ...one("b", "A Short", 53, 1000, 700), from: "the-video" }] };
  const report = reportMarkdown(snapshot, []);
  const [videos, shorts] = [report.split("## Videos")[1].split("\n## ")[0], report.split("## Shorts")[1]];
  assert.ok(videos.includes("A Full Video") && !videos.includes("A Short"));
  assert.match(shorts, /\| \[A Short\].*the-video.*\| 1,000 \| 700 \(70%\) \| 0:30 \(60%\)/);
  assert.ok(!reportMarkdown({ ...snapshot, shorts: undefined }, []).includes("## Shorts"));
});

test("a figure starts counting ahead of its word, but never ahead of its shot", () => {
  const words = say("zero one two three four");
  const number = (cue, counts) => buildShot({ kind: "number", cue, picture: "photos/a.jpg", of: "the sign", value: 11, counts }, 1, tools);
  const late = timeShots([{ parts: [] }, number("one", "four")], { words, duration: 2.5 }).shots[1];
  near(late.parts[0].at, cueAt(words, "four") - 0.4, 0.01);
  const early = timeShots([{ parts: [] }, number("one", "one")], { words, duration: 2.5 }).shots[1];
  assert.equal(early.parts[0].at, early.at);
});
