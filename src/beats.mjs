// Beats: the small things that come up over a shot as the narrator speaks, so
// something new is on screen every two or three seconds. Called by
// src/render.mjs once the shots are known:
//   - tag: a number the narrator says, big over the picture as it's said, counting up
//   - label: what a photo shows, named at the top left
//   - logo: a company's logo or a city's seal sliding in as it's named
//   - graphic: one from the graphics library (src/graphics-catalog.mjs) drawn over
//     the shot or full screen: a counter, a money stack, a timeline, a quote card...
// Claude picks them (src/prompts/beats.md, about $0.20). Every one is checked
// against the narration: a tag's number must be said in its shot, a cue must be
// words the narrator really says, and a label goes only on a photo whose source
// title names it. A tag over a map never covers a name drawn on it (a pin, an
// area, a nearby city): it moves to the top of the frame, or is left out. No time
// phrases ("5 DAYS LATER"), no number a page already shows, and the same tag at
// most twice a video. A graphic shows only numbers said in its shot (years said
// anywhere), names the narration has named and quotes in its own words, its sums
// add up, and while it's up no other beat comes in. Kept in media/<slug>/beats.json and planned again only when
// the shots or the narration change (or with npm run render -- <video> --beats);
// beats added or taken out of its `raw` by hand stay that way in the new plan.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, prompt } from "./claude.mjs";
import { directionFor } from "./direction.mjs";
import { catalogText, GRAPHICS, landingParts, PLACES, specProblem, truthProblem } from "./graphics-catalog.mjs";
import { prepareLogos } from "./logos.mjs";
import { clock } from "./parts.mjs";
import { groundNames, overlaps, siteMark, tagBox, W } from "../remotion/screen.js";
import { workingTitle } from "./paths.mjs";

const Plan = z.object({
  beats: z.array(
    z.object({
      shot: z.number().int(),
      kind: z.enum(["tag", "label", "logo", "graphic"]),
      text: z.string().nullable().describe("tag: the number as shown; label: the name; logo: null"),
      note: z.string().nullable().describe("tag: what it counts; label: the town and state, or null; logo: null"),
      brand: z.string().nullable().describe("logo: the English Wikipedia article title; otherwise null"),
      cue: z.string().nullable().describe("tag, logo and graphic: two to four words copied exactly from the shot's narration; label: null"),
      graphic: z.enum(Object.keys(GRAPHICS)).nullable().describe("graphic: its name in the library; otherwise null"),
      place: z.enum(PLACES).nullable().describe("graphic: where it goes; otherwise null"),
      spec: z.string().nullable().describe("graphic: its fields as one JSON object, as the library lists them; otherwise null"),
    }),
  ),
});

const FPS = 30;
// No two tags closer than this, and the most beats one shot gets.
const TAG_GAP = 1.5;
// A number stays up at most this long, so the picture gets the screen back.
const TAG_SECONDS = 4.5;
const MAX_PER_SHOT = 3;
// A label comes in just after the cut.
const LABEL_AT = 0.35;
// A graphic stays up at most this long, and needs at least the second figure
// to play its move and be read.
const GRAPHIC_SECONDS = 5.5;
const GRAPHIC_MIN = 2.6;
// One that carries on from the shot before is there already, so it needs less.
const GRAPHIC_CARRIED = 1.8;
// A full graphic hides its shot. The shot never shows for less than this before
// it or after it: a page that flashes for half a second reads as a glitch (Six
// Flags, 4:45 and 10:44, 2026-12-14). The graphic starts with the shot or holds
// to its end instead.
const GRAPHIC_LEAD = 1.5;
const GRAPHIC_TAIL = 2;

/**
 * When a graphic is up, in seconds from its shot's start: from its cue for
 * GRAPHIC_SECONDS, before the shot's end and its key line (`lineAt`). A full one
 * starts with the shot when its cue comes in the first moments, and a graphic
 * that would leave just before the shot ends holds to the cut (a little past it,
 * so its fade never shows the shot underneath).
 */
export function graphicSpan({ at, place, lastSaid = null }, length, lineAt = Infinity) {
  const end = Math.min(length, lineAt - 0.1);
  const from = place === "full" && at < GRAPHIC_LEAD ? 0 : at;
  // Up until its last number has been said, when that's later (Spirit's "1.9 billion
  // emails" left while its files were still being counted, 2026-12-16).
  let until = Math.min(Math.max(from + GRAPHIC_SECONDS, lastSaid == null ? 0 : lastSaid + 1.5), end);
  if (end - until < GRAPHIC_TAIL) until = end === length ? length + 0.25 : end;
  return { at: from, until };
}

const plainWord = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

// The words said in a scene, in seconds from its start.
export const spokenIn = (words, start, end) =>
  words.filter((w) => w.start >= start - 0.05 && w.start < end).map((w) => ({ at: Math.max(0, w.start - start), text: w.text, word: plainWord(w.text) }));

// When a cue (a few words copied from the narration) is said, or null.
export function cueAt(said, cue) {
  const want = (cue ?? "").split(/\s+/).map(plainWord).filter(Boolean);
  if (!want.length) return null;
  const i = said.findIndex((_, k) => want.every((c, j) => said[k + j]?.word === c));
  return i >= 0 ? said[i].at : null;
}

// The first number written in a tag ("$113 MILLION" → 113, "1,154" → 1154).
const numberIn = (text) => {
  const m = (text ?? "").match(/\d[\d,]*(\.\d+)?/);
  return m ? Number(m[0].replace(/,/g, "")) : null;
};

// Numbers the narrator says in words, and what multiplying words mean ("4X"
// for "quadrupled").
const SPELLED = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
  double: 2, doubled: 2, twice: 2, triple: 3, tripled: 3, quadruple: 4, quadrupled: 4, half: 0.5,
};

// Words that can stand for nothing ("$0" for "won't see a single dollar") or one.
const ZERO_WORDS = new Set(["zero", "nothing", "none", "no", "not", "never", "single"]);
const ONE_WORDS = new Set(["one", "a", "an", "single", "once", "only"]);

// A number said in several words: "forty-two", "four hundred thousand",
// "eight hundred fifty thousand". Each word may follow only the kinds that can
// come before it, so "twenty twenty-six" (a year) reads as 20, not 46. Only runs
// of two words or more; single words are SPELLED's. The Buc-ee's video's 42 STORES,
// 47 DAYS and $400K tags were dropped as unsaid without this (fixes.md, 2026-12-10).
const UNITS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES = { thousand: 1e3, million: 1e6, billion: 1e9 };
const NEXT = { start: ["unit", "teen", "tens"], unit: ["hundred", "scale"], teen: ["hundred", "scale"], tens: ["unit", "scale"], hundred: ["unit", "teen", "tens", "scale"], scale: ["unit", "teen", "tens"] };
const kindOf = (t) => (t in UNITS ? "unit" : t in TEENS ? "teen" : t in TENS ? "tens" : t === "hundred" ? "hundred" : t in SCALES ? "scale" : null);
function spokenRun(said, i) {
  const parts = said.slice(i, i + 12).flatMap((w) => w.text.split(/[-\u2010-\u2014]/).map(plainWord).filter(Boolean));
  let [total, current, last, count] = [0, 0, "start", 0];
  for (const t of parts) {
    const kind = kindOf(t);
    if (!kind || !NEXT[last].includes(kind)) break;
    if (kind === "hundred") current *= 100;
    else if (kind === "scale") [total, current] = [total + current * SCALES[t], 0];
    else current += UNITS[t] ?? TEENS[t] ?? TENS[t];
    [last, count] = [kind, count + 1];
  }
  return count >= 2 ? total + current : null;
}
// A number said with its fraction: "five point eight", "eight point six two five",
// "sixty-eight and a half". The Six Flags video's 5.8X dial, 8.625% counter and
// 68.5% share were dropped as unsaid without this (fixes.md, 2026-12-14).
const DIGIT_WORDS = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
function spokenFraction(said, i) {
  const parts = said.slice(i, i + 14).flatMap((w) => w.text.split(/[-\u2010-\u2014]/).map(plainWord).filter(Boolean));
  let [whole, current, last, j] = [null, 0, "start", 0];
  if (/^\d+$/.test(parts[0] ?? "")) [whole, j] = [Number(parts[0]), 1];
  else {
    let total = 0;
    for (; j < parts.length; j++) {
      const kind = kindOf(parts[j]);
      if (!kind || !NEXT[last].includes(kind)) break;
      if (kind === "hundred") current *= 100;
      else if (kind === "scale") [total, current] = [total + current * SCALES[parts[j]], 0];
      else current += UNITS[parts[j]] ?? TEENS[parts[j]] ?? TENS[parts[j]];
      last = kind;
    }
    if (j) whole = total + current;
  }
  if (whole == null) return null;
  if (parts[j] === "point") {
    const digits = [];
    for (let d = j + 1; d < parts.length && parts[d] in DIGIT_WORDS; d++) digits.push(DIGIT_WORDS[parts[d]]);
    return digits.length ? Number(`${whole}.${digits.join("")}`) : null;
  }
  if (parts[j] === "and" && parts[j + 1] === "a" && parts[j + 2] === "half") return whole + 0.5;
  return null;
}
// Dollars and cents said in words: "a dollar forty-five" (1.45), "two dollars and
// thirty-five cents" (2.35), "ten cents" (0.10). A price's slices are said this way,
// and a "$1.45" tag was dropped as unsaid without it (Girl Scout cookies, 2026-12-17).
function spokenMoney(said, i) {
  const parts = said.slice(i, i + 10).flatMap((w) => w.text.split(/[-\u2010-\u2014]/).map(plainWord).filter(Boolean));
  // A number under a hundred from parts[j]: its value and where it ends.
  const small = (j) => {
    if (parts[j] in TEENS) return [TEENS[parts[j]], j + 1];
    if (parts[j] in TENS) return parts[j + 1] in UNITS ? [TENS[parts[j]] + UNITS[parts[j + 1]], j + 2] : [TENS[parts[j]], j + 1];
    if (parts[j] in UNITS) return [UNITS[parts[j]], j + 1];
    return null;
  };
  const first = ["a", "one"].includes(parts[0]) && parts[1] === "dollar" ? [1, 1] : small(0);
  if (!first) return null;
  const [n, j] = first;
  if (parts[j] === "cents" || parts[j] === "cent") return n / 100;
  if (parts[j] !== "dollar" && parts[j] !== "dollars") return null;
  const joined = parts[j + 1] === "and";
  const cents = small(joined ? j + 2 : j + 1);
  // "a dollar and ten people" isn't $1.10: with an "and", the cents are named.
  // Dollars alone: "a five-dollar box".
  if (!cents || (joined && parts[cents[1]] !== "cents") || /^(hundred|thousand|million|billion|percent)$/.test(parts[cents[1]] ?? "")) return n;
  // "a dollar five" is said "a dollar oh five": a bare unit after it is something else.
  return cents[0] >= 10 || parts[cents[1]] === "cents" ? n + cents[0] / 100 : n;
}
const sameAtScale = (value, n) => Number.isFinite(n) && n !== 0 && [1, 1e3, 1e6, 1e9].some((k) => Math.abs(Math.abs(value) / k - n) <= 0.005 * n);

// When the narrator says that number, at any scale ("12.7" in "12.7 million"),
// or in words; null if it isn't said.
export function numberAt(said, value) {
  if (value === 0) return said.find((w) => ZERO_WORDS.has(w.word))?.at ?? null;
  if (value === 1) return said.find((w) => ONE_WORDS.has(w.word))?.at ?? null;
  for (const [i, w] of said.entries()) {
    const n = /\d/.test(w.text) ? Number(w.text.replace(/^[^\d]+|[^\d]+$/g, "").replace(/,/g, "")) : (SPELLED[w.word] ?? SPELLED[w.word.replace(/fold$/, "")]);
    // A run is said whole ("four hundred thousand"), while a tag may be short ("$400K").
    const run = spokenRun(said, i);
    if (sameAtScale(value, n) || (run && (sameAtScale(value, run) || sameAtScale(run, value)))) return w.at;
    const money = spokenMoney(said, i);
    if (money != null && Math.abs(money - value) < 0.005) return w.at;
    const fraction = spokenFraction(said, i);
    if (fraction != null && (sameAtScale(value, fraction) || sameAtScale(fraction, value))) return w.at;
  }
  return null;
}

/**
 * The years said in `said` (spokenIn's words), as digits or in words: "twenty
 * eighteen", "nineteen ninety-five", "two thousand nine", "twenty twenty-six".
 * A graphic's dates are checked against these: the narration says its years in
 * words, and 2009 isn't 2011, though it's within a tag's half a percent.
 */
export function yearsSaid(said) {
  const years = new Set();
  for (const w of said) for (const m of w.text.match(/\b(1[89]\d\d|20\d\d)\b/g) ?? []) years.add(Number(m));
  const parts = said.flatMap((w) => w.text.split(/[-\u2010-\u2014]/).map(plainWord).filter(Boolean));
  // A two-digit number said from parts[i] ("eighteen", "ninety-five", "oh-nine").
  const two = (i) => {
    const [a, b] = [parts[i], parts[i + 1]];
    if (a in TEENS) return TEENS[a];
    if (a in TENS) return TENS[a] + (UNITS[b] ?? 0);
    if ((a === "oh" || a === "o") && b in UNITS) return UNITS[b];
    return null;
  };
  for (let i = 0; i < parts.length; i++) {
    const century = { eighteen: 1800, nineteen: 1900, twenty: 2000 }[parts[i]];
    if (century && two(i + 1) != null) years.add(century + two(i + 1));
    if (parts[i] === "two" && parts[i + 1] === "thousand") {
      const j = parts[i + 2] === "and" ? i + 3 : i + 2;
      years.add(2000 + (two(j) ?? UNITS[parts[j]] ?? 0));
    }
  }
  return years;
}

// A year on its own ("AROUND 2021") isn't worth a tag.
const isYear = (text, value) => Number.isInteger(value) && value >= 1900 && value <= 2100 && !/[$%,]/.test(text) && (text.match(/\d+/g) ?? []).length === 1;

// "5 DAYS LATER", "4 YEARS AGO": a time phrase isn't a quantity, and the narration
// says it anyway. As tags they sat over article text and photo captions, and the
// Chicago video's came back after every re-plan (fixes.md, 2026-12-04 and 12-05).
const TIME_PHRASE = /\b(SECONDS?|MINUTES?|HOURS?|DAYS?|WEEKS?|MONTHS?|YEARS?|DECADES?)\s+(LATER|AGO|BEFORE|AFTER|EARLIER|ON)\b/i;

// The same tag at most this many times in a video: a third "$882 MILLION" said
// nothing new (fixes.md, 2026-12-04).
const SAME_TAG_MAX = 2;

// Every number written in a text ("$219 MILLION BUDGET SURPLUS" → [219]).
const numbersIn = (text) => (text ?? "").match(/\d[\d,]*(\.\d+)?/g)?.map((m) => Number(m.replace(/,/g, ""))) ?? [];
const sameNumber = (value, n) => n > 0 && [1, 1e3, 1e6, 1e9].some((k) => Math.abs(Math.abs(value) / k - n) <= 0.005 * n);

/**
 * Why a planned tag can't go up, before its timing is checked, or null. `page` is
 * what a page or document shot already shows in words (its highlighted line,
 * quote and heading): a tag repeating it sits over the very line it repeats, as
 * "$219 MILLION" did over the press release's own highlight (fixes.md, 2026-12-05).
 */
export function tagProblem(text, page = "") {
  if (!text?.trim()) return "no text";
  if (TIME_PHRASE.test(text)) return "a time phrase, not a quantity";
  const value = numberIn(text);
  if (isYear(text, value)) return "a year on its own";
  if (value != null && value !== 0 && numbersIn(page).some((n) => sameNumber(value, n))) return "the page shows that number already";
  return null;
}

// One beat, as the plan names it: the shot, its kind and its words.
const beatKey = (b) => `${b.shot}|${b.kind}|${String(b.text ?? b.brand ?? b.graphic ?? "").trim().toUpperCase()}`;

/**
 * Hand edits survive a new plan. Beats.json keeps the plan Claude made
 * (`planned`) beside the curated one (`raw`), so a beat taken out of `raw` by hand
 * is remembered in `removed` and kept out of every later plan, and a beat added by
 * hand is carried into it. Before this, each re-plan (a new clip, a heading
 * changed) put back the tags dropped in review, three times in one video.
 * A planned beat changed by hand (its cue, note or spec) keeps the change too:
 * the Six Flags video's gauge lost its added `of`, and a logo its moved cue, to
 * the next plan (2026-12-14).
 * Returns { raw, removed } for a fresh plan, given the file as it was.
 */
export function carryHandEdits(before, fresh) {
  let removed = before?.removed ?? [];
  let added = [];
  const edited = new Map();
  if (before?.planned && before?.raw) {
    const was = new Map(before.planned.map((b) => [beatKey(b), canonical(b)]));
    const now = new Set(before.raw.map(beatKey));
    removed = [...new Set([...removed, ...[...was.keys()].filter((k) => !now.has(k))])];
    added = before.raw.filter((b) => !was.has(beatKey(b)));
    for (const b of before.raw) if (was.has(beatKey(b)) && was.get(beatKey(b)) !== canonical(b)) edited.set(beatKey(b), b);
  }
  const gone = new Set(removed);
  const planned = new Set(fresh.map(beatKey));
  // A beat added by hand that the new plan also makes keeps the hand's version (Six
  // Flags: the plan re-made a hand-cued logo with the cue that got it dropped).
  for (const b of added) if (planned.has(beatKey(b))) edited.set(beatKey(b), b);
  const kept = fresh.filter((b) => !gone.has(beatKey(b))).map((b) => edited.get(beatKey(b)) ?? b);
  // An edited beat the new plan no longer has stays, as one added by hand (scene 36's
  // label, its note corrected, vanished when the next plan left the shot bare).
  const orphans = [...edited.values()].filter((b) => !planned.has(beatKey(b)));
  return { raw: [...kept, ...added.filter((b) => !planned.has(beatKey(b))), ...orphans], removed };
}
/**
 * Which shots to plan beats for again: [] when none (the plan is reused), "all", or
 * the ids of the shots whose own listing changed. A changed picture or line on one
 * shot used to plan all of them again, and the new plan swapped reviewed labels for
 * others and lost graphics (Six Flags, 2026-12-14; the mall video, 2026-12-05).
 * Everything is planned again with --beats, a new direction or new instructions
 * (`base`), and for a file from before per-shot inputs were kept.
 */
export function shotsToPlan(before, { input, base, shotInputs, force = false }) {
  if (!before || force) return "all";
  // `locked: true`, set by hand in beats.json, keeps a finished plan as it is: a new
  // kind of graphic or two more shots had the whole video planned again, over its
  // hand edits (Amazon Fresh and Go, 2026-12-28). --force still plans it again.
  if (before.locked && before.raw) return [];
  if (before.input === input) return [];
  if (!before.shotInputs || !before.planned || !before.raw || before.base !== base) return "all";
  return Object.keys(shotInputs)
    .filter((id) => before.shotInputs[id] !== shotInputs[id])
    .map(Number);
}

/**
 * Claude's own plan after planning only `changed` shots again: the earlier plan for
 * every other shot still in the video, and the new plan for the changed ones.
 */
export function mergePlan(planned, fresh, changed, current) {
  return [...planned.filter((b) => current.has(b.shot) && !changed.has(b.shot)), ...fresh.filter((b) => changed.has(b.shot))];
}

// A beat's fields in one order, so a hand edit is told from the same beat rewritten.
const canonical = (b) => JSON.stringify(Object.keys(b).sort().map((k) => [k, b[k]]));

// The map or aerial a shot draws names on (pins, areas, nearby cities), or null.
const groundOf = (scene) => scene.map?.sat ?? (scene.kind === "footage" && scene.media?.kind === "aerial" && !scene.media.earth ? scene.media : null);

/**
 * Where a tag can sit over a shot without covering a name drawn on its map, or
 * the site's own circle or outline: { place: "bottom" }, { place: "top" }, or
 * { place: null, covers } with what it would cover in both. `tag` has `at` and
 * `until` in seconds from the shot's start; `shot` its map or aerial (`ground`),
 * its before-and-after (`change`), its length in frames, whether it's a flyover
 * (`high`) and what sits in the top corners already (a place's name or a label
 * at the top left, true or the second it leaves; a logo at the top right), and
 * whether it's a set of prints with names under them (`captions`).
 */
export function tagPlace(tag, { ground, change = null, frames, high = false, topLeft = false, topRight = false, captions = false }) {
  // Two or three prints carry their names under them, where a tag would sit.
  if (captions) return { place: "top" };
  if (!ground && !change) return { place: "bottom" };
  // The camera keeps moving, so check a few moments while the tag is up.
  const names = [0, 0.25, 0.5, 0.75, 1].flatMap((k) => {
    const seconds = tag.at + (tag.until - tag.at) * k;
    const t = Math.min(1, (seconds * FPS) / Math.max(1, frames - 1));
    return [...(ground ? groundNames(ground, t, frames) : []), siteMark(ground ?? change, t, frames, FPS)].filter(Boolean);
  });
  const covered = (box) => names.find((n) => overlaps(box, n));
  const bottom = covered(tagBox(tag, "bottom", high));
  if (!bottom) return { place: "bottom" };
  const top = tagBox(tag, "top");
  const leftTaken = typeof topLeft === "number" ? tag.at < topLeft : topLeft;
  const corners = [...(leftTaken ? [{ x0: 40, y0: 40, x1: 820, y1: 190, text: "the name at the top left" }] : []), ...(topRight ? [{ x0: W - 480, y0: 40, x1: W - 40, y1: 240, text: "the logo" }] : [])];
  if (!covered(top) && !corners.some((c) => overlaps(top, c))) return { place: "top" };
  return { place: null, covers: bottom.text };
}

// Words too common to show a name was said: "center", "city", "of".
const GENERIC = new Set("a an and the of for in on at to by inc corp co company companies center centers council international national american united states city county village town department association group shopping bank school schools district state ohio new".split(" "));

/**
 * Whether the narration has named `name` ("Amazon (company)", "International
 * Council of Shopping Centers") by `until` seconds: one of its own words, or its
 * initials ("ICSC"). `words` are timing words ({ word, start }).
 */
export function namedBy(words, name, until) {
  const clean = (w) => String(w ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const parts = name.replace(/\s*\(.*\)$/, "").split(/[\s,&/-]+/).map(clean).filter(Boolean);
  const own = parts.filter((p) => p.length >= 3 && !GENERIC.has(p));
  const initials = parts.filter((p) => !["of", "the", "and", "for"].includes(p)).map((p) => p[0]).join("");
  const said = new Set(words.filter((w) => w.start <= until).map((w) => clean(w.word ?? w.text)));
  return own.some((p) => said.has(p)) || (initials.length >= 2 && parts.length >= 2 && said.has(initials)) ||
    // A name that is only two letters ("AI", "GE") counts when it's said as itself.
    (parts.length === 1 && parts[0].length === 2 && said.has(parts[0]));
}

// A split shot's description says where it cuts, so a label is only planned for the first picture.
/**
 * The labels a shot's pictures carry by hand (`named` on a pick: { text, note }), for
 * a stand-in that would pass for the place the line is about. Always shown: only a
 * full-screen graphic over the whole picture leaves one out (never one at the side), and one that starts
 * under a graphic waits for it to go. `parts`: [{ named, from, to }] in seconds.
 */
export function namedLabels(parts, graphic = null) {
  if (graphic?.g && graphic.g.place !== "full") graphic = null;
  return parts.flatMap(({ named, from, to }) => {
    if (!named?.text) return [];
    let at = from + LABEL_AT;
    let until = to;
    if (graphic && graphic.at < to && graphic.until > at) {
      if (graphic.at - 0.15 - at >= 1.2) until = graphic.at - 0.15;
      else at = graphic.until + 0.15;
    }
    return until - at >= 0.8 ? [{ kind: "label", text: named.text.toUpperCase(), note: named.note ?? null, ...(named.low ? { low: true } : {}), at, until, hand: true }] : [];
  });
}

const told = (d, splitAt) => (splitAt ? { ...d, what: `${d.what}; at ${splitAt.toFixed(1)} s it cuts to a second picture, so a label names only the first` } : d);

// What's in a shot, for the prompt, and whether a label may name it.
function describe(scene, pick) {
  // Real photos as prints, each already named by its own caption: tags only.
  if (scene.kind === "photos") return { what: `${scene.photos.shots.length > 1 ? `${scene.photos.shots.length} real photos` : "a real photo"} as prints, each already named on screen (${scene.photos.shots.map((x) => x.person ?? x.label ?? x.title ?? "").filter(Boolean).join("; ")}); numbers only`, labelable: false, tagsOnly: true };
  if (scene.kind === "document") return { what: `a news article or record shown on screen: "${scene.document.heading}" (${scene.document.source}); numbers only`, labelable: false, tagsOnly: true };
  if (scene.kind === "website") return { what: `a web page in a browser window: ${scene.website.url}; numbers only`, labelable: false, tagsOnly: true };
  if (scene.kind === "map") {
    const sat = scene.map.sat;
    const names = [...(sat?.pins ?? []).map((p) => `${p.label}${p.note ? ` (marked "${p.note}")` : ""}`), ...(sat?.areas ?? []).map((a) => a.label)];
    return { what: `a satellite map of the real place${names.length ? `, showing ${names.join(", ")}` : ""}; numbers only, and none the map already shows`, labelable: false, tagsOnly: true };
  }
  const m = scene.media;
  // A photo made 3D is a clip by the time it renders, but still the same photo: called
  // a clip here, 41 shots were planned again after the storyboard was checked (Rite Aid,
  // 2026-12-27).
  const clip = m?.kind === "video" && !m.parallax;
  // A shot held on from the scene before was labeled there already.
  if (scene.held) return { what: `the previous shot, held on (${pick?.source === "Pixabay" || !pick ? "stock footage" : `"${(pick.title ?? "").replace(/^File:/, "")}"`})`, labelable: false };
  if (m.earth) return { what: `a 3D flyover of ${[m.label, m.sublabel].filter(Boolean).join(", ")} (it names the place on screen already)`, labelable: false };
  if (m.kind === "aerial") return { what: `an aerial zoom onto ${[m.label, m.sublabel].filter(Boolean).join(", ")} (it names the place on screen already)`, labelable: false };
  if (m.kind === "change" && m.build) return { what: `${[m.label, m.sublabel].filter(Boolean).join(", ")} from above, the camera tilting as the building ${{ rise: "rises out of the ground", sink: "sinks into the ground", ghost: "that was never built rises as a see-through frame" }[m.build]} (it names the place on screen already)`, labelable: false };
  if (m.kind === "change") return { what: `${[m.label, m.sublabel].filter(Boolean).join(", ")} from above in ${m.before.year} and then ${m.after.year} (it names the place on screen already)`, labelable: false };
  if (m.named) return { what: `${clip ? "a clip" : "a photo"} titled "${(pick?.title ?? "").replace(/^(File:|Title: )/, "")}" (it's named on screen already: ${m.named.text})`, labelable: false };
  if (!pick || pick.source === "Pixabay") return { what: `stock footage${pick?.about ? `: ${pick.about}` : ""}`, labelable: false };
  const kind = pick.kind === "video" ? "a clip" : "a photo";
  return { what: `${kind} from ${pick.source} titled "${(pick.title ?? pick.about ?? "").replace(/^(File:|Title: )/, "")}" (can be labeled)`, labelable: true };
}

/**
 * Plans (or reuses) the beats for the footage scenes of a render. `scenes` are
 * render.mjs's scenes (kind, media, line), `plan` the scene plan (narration, part),
 * `pickOf(id)` the footage pick a scene shows. Returns a Map of scene id → beats,
 * each with `at` and `until` in seconds from the scene's start, and a logo where
 * it has one.
 */
export async function planBeats({ video, dir, plan, timing, scenes, pickOf, cut = [], force = false }) {
  const times = new Map(timing.scenes.map((s) => [s.id, s]));
  const planned = new Map(plan.scenes.map((s) => [s.id, s]));
  // The stretches edits.json cut, each as words the cue check reads.
  const cutLines = cut.map((words) => words.map((text) => ({ at: 0, text, word: plainWord(text) })));
  const hook = plan.sentences[0]?.part;
  const shots = scenes
    // Maps of real places too (a tally map has its own count).
    .filter((s) => ["footage", "document", "website", "photos"].includes(s.kind) || (s.kind === "map" && s.map.sat))
    .map((s) => {
      const { start, end } = times.get(s.id);
      const p = planned.get(s.id);
      const ground = groundOf(s);
      // An aerial's own name sits at the top left while it plays (Aerial.jsx's PlaceLabel).
      const placeLabel = Boolean(ground && s.media === ground && ground.label && ground.intro !== false);
      // A before-and-after: its circle, and its name at the top left (Change.jsx): the
      // whole shot when it's shown first, and in a scene that holds it, until 4.1 s
      // after the wipe started, on the shot's own clock.
      const change = s.kind === "footage" && s.media?.kind === "change" ? s.media : null;
      const changeLabel = !change ? false : change.intro !== false ? true : change.elapsed != null ? Math.max(0, (change.wipeAt + 4.1 * FPS - change.elapsed) / FPS) || false : false;
      // What a page or document already says in words on screen.
      const page = ["document", "website"].includes(s.kind) ? [p.website?.highlight, p.document?.highlight, p.document?.quote, p.document?.heading].filter(Boolean).join(" ") : "";
      return { id: s.id, start, end, part: p.part, narration: p.narration, line: s.line, ground, change, captions: s.kind === "photos" && s.photos.layout === "prints" && s.photos.shots.length > 1 && s.photos.shots.some((x) => x.label || x.person), frames: s.frames, high: Boolean(s.media?.earth), placeLabel: placeLabel || changeLabel, page, ...told(describe(s, pickOf(s.id)), s.media?.then ? s.media.then.at / FPS : null), splitAt: s.media?.then ? s.media.then.at / FPS : null, parts: s.held ? [] : [{ named: s.media?.named, from: 0, to: s.media?.then ? s.media.then.at / FPS - 0.2 : end - start }, { named: s.media?.then?.media?.named, from: (s.media?.then?.at ?? 0) / FPS, to: end - start }].filter((x) => x.named) };
    });
  if (!shots.length) return new Map();

  const entry = (s, times = true) => {
    const line = s.line ? ` Its key line "${s.line.text}" comes in partway, so tags go before it.` : "";
    return `[${s.id}] ${times ? `${clock(s.start)}-${clock(s.end)} ` : ""}(${s.part === hook ? "Hook" : s.part}) ${s.what}.${line}\n${s.narration}`;
  };
  const listing = shots.map((s) => entry(s)).join("\n\n");
  // Planned again when the direction or the instructions change; otherwise only the
  // shots whose picture or narration changed are (their times alone don't count).
  const direction = directionFor(video.slug, "beats");
  const graphics = catalogText();
  const instructions = prompt("beats", { title: "", shots: "", direction, graphics }, { lessons: false });
  const sha = (text) => createHash("sha1").update(text).digest("hex");
  const input = sha(`${video.title}\n${listing}\n${instructions}`);
  const base = sha(`${video.title}\n${instructions}`);
  const shotInputs = Object.fromEntries(shots.map((s) => [s.id, sha(entry(s, false))]));
  const path = join(dir, "beats.json");
  const before = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;

  let raw;
  let ownPlan = before?.planned ?? null;
  let removed = before?.removed ?? [];
  const toPlan = shotsToPlan(before, { input, base, shotInputs, force });
  const reused = Array.isArray(toPlan) && !toPlan.length;
  if (reused) {
    raw = before.raw;
  } else {
    const some = Array.isArray(toPlan) ? new Set(toPlan) : null;
    const planning = some ? shots.filter((s) => some.has(s.id)) : shots;
    // The rest of the video's beats, so a partial plan doesn't repeat them.
    const others = some
      ? before.raw
          .filter((b) => !some.has(b.shot) && shots.some((s) => s.id === b.shot))
          .map((b) => `[${b.shot}] ${b.kind}: ${b.kind === "graphic" ? b.graphic : b.kind === "logo" ? b.brand : `"${b.text}"`}`)
          .join("\n")
      : "";
    const note = some
      ? `\n\n## Beats already on the video's other shots\n\nOnly the shots above are being planned; the rest of the video keeps the beats below. Count them toward the limits for the whole video: none of these graphics again, no number tagged a third time, and no logo right after the same one.\n\n${others || "None."}`
      : "";
    console.log(some ? `Planning the beats again over ${planning.length} changed shot(s) (${[...some].join(", ")}); the other ${shots.length - planning.length} keep theirs...` : `Planning the beats over ${shots.length} shots...`);
    const reply = await ask({
      label: "beats",
      effort: "medium",
      // With graphics to weigh it thinks longer, and 16,000 ran out (2026-12-11).
      maxTokens: 32000,
      system: prompt("channel"),
      user: prompt("beats", { title: workingTitle(video), shots: planning.map((s) => entry(s)).join("\n\n") + note, direction, graphics }),
      format: betaZodOutputFormat(Plan),
    });
    const fresh = Plan.parse(JSON.parse(reply)).beats;
    ownPlan = some ? mergePlan(before.planned, fresh, some, new Set(shots.map((s) => s.id))) : fresh;
    ({ raw, removed } = carryHandEdits(before, ownPlan));
    if (removed.length) console.log(`  Kept out ${removed.length} beat(s) taken out by hand before (beats.json "removed")`);
  }

  // Check each against the narration and time it.
  const byShot = new Map(shots.map((s) => [s.id, s]));
  const wholeSaid = spokenIn(timing.words, 0, Infinity);
  const years = yearsSaid(wholeSaid);
  const product = productPicture(dir);
  const kept = [];
  const dropped = [];
  for (const b of raw) {
    const shot = byShot.get(b.shot);
    const drop = (why) => dropped.push(`${b.kind} "${b.text ?? b.brand ?? b.graphic}" in scene ${b.shot}: ${why}`);
    if (!shot) {
      drop("not one of the shots");
      continue;
    }
    const said = spokenIn(timing.words, shot.start, shot.end);
    if ((b.kind === "label" || b.kind === "logo") && shot.tagsOnly) {
      drop("a page or document takes numbers only");
      continue;
    }
    if (b.kind === "graphic") {
      const checked = checkGraphic(b, shot, { said, wholeSaid, words: timing.words, years, product });
      if (checked.problem) {
        drop(checked.problem);
        continue;
      }
      kept.push({ shot: shot.id, kind: "graphic", graphic: b.graphic, g: checked.g, at: Math.max(0.2, checked.at - 0.1) });
    } else if (b.kind === "tag") {
      const problem = tagProblem(b.text, shot.page);
      if (problem) {
        drop(problem);
        continue;
      }
      const value = numberIn(b.text);
      const when = value != null ? numberAt(said, value) : null;
      if (value != null && when == null) {
        drop("its number isn't said in the shot");
        continue;
      }
      // A tag whose own line was cut (edits.json) goes with it, even when its number
      // is said again elsewhere in the shot ("ONLY 1 IN OHIO" stayed on the mall
      // video's school after the line naming Euclid was cut).
      if (b.cue && cueAt(said, b.cue) == null && cutLines.some((line) => cueAt(line, b.cue) != null)) {
        drop("its line was cut");
        continue;
      }
      const at = cueAt(said, b.cue) ?? when;
      if (at == null) {
        drop("its cue isn't in the narration");
        continue;
      }
      kept.push({ shot: shot.id, kind: "tag", text: b.text.trim().toUpperCase(), note: b.note?.trim() || null, at: Math.max(0.3, at - 0.1) });
    } else if (b.kind === "label") {
      if (!shot.labelable || !b.text?.trim()) {
        drop("the picture can't be labeled");
        continue;
      }
      kept.push({ shot: shot.id, kind: "label", text: b.text.trim().toUpperCase(), note: b.note?.trim() || null, at: LABEL_AT });
    } else {
      const brand = b.brand?.trim();
      const name = brand?.replace(/\s*\(.*\)$/, "");
      const at = cueAt(said, b.cue) ?? (name ? cueAt(said, name.split(/\s+/)[0]) : null);
      if (!brand || at == null) {
        drop("not named in the shot");
        continue;
      }
      // Never ahead of the story: the narration has said the name by then.
      if (!namedBy(timing.words, brand, shot.start + at)) {
        drop("the narration hasn't named it yet");
        continue;
      }
      kept.push({ shot: shot.id, kind: "logo", brand, at: Math.max(0.3, at - 0.1) });
    }
  }

  // Logos and seals (src/logos.mjs, the same lookup as the flow diagrams').
  const brands = [...new Set(kept.filter((b) => b.kind === "logo").map((b) => b.brand))];
  const logos = brands.length ? await prepareLogos(dir, [{ flow: { parties: brands.map((brand) => ({ brand, label: brand.replace(/\s*\(.*\)$/, "") })) } }], before?.logos ?? []) : [];
  const logoOf = new Map(logos.filter((l) => l.file).map((l) => [l.brand, l]));

  // Per shot: in order, tags apart, before any key line, and not too many.
  const result = new Map();
  const shown = new Map();
  let heldTo = null;
  const graphicsShown = new Set();
  for (const shot of [...shots].sort((a, b) => a.start - b.start)) {
    const length = shot.end - shot.start;
    let list = kept
      .filter((b) => b.shot === shot.id)
      .filter((b) => {
        if (b.kind === "logo" && !logoOf.has(b.brand)) {
          dropped.push(`logo "${b.brand}" in scene ${shot.id}: no logo or seal found`);
          return false;
        }
        return true;
      })
      .sort((a, b) => a.at - b.at);
    const lineAt = shot.line ? shot.line.at / FPS : Infinity;
    // As many graphics as fit, each with time to be read before the next, the shot's end
    // or its key line; while one is up no other beat comes in. The owner wants no limit
    // on how many a video has, as long as each adds something (2026-12-28). The same one
    // never comes twice, unless something on it has changed (a manifest, a queue).
    const words = spokenIn(timing.words, shot.start, shot.end);
    const sameAs = (b) => `${b.graphic}|${String(b.g.value ?? b.g.label ?? JSON.stringify(b.g)).toUpperCase()}|${GRAPHICS[b.graphic]?.state?.(b.g) ?? ""}`;
    // One already on screen as the shot starts needs less time than one coming in.
    const least = (b) => (carriesOn(heldTo, b, shot) ? GRAPHIC_CARRIED : GRAPHIC_MIN);
    const here = new Set();
    const planned = list.filter((b) => b.kind === "graphic").map((b) => {
      // A number waits for its words, unless that leaves it no time.
      const at = popAt(b.graphic, b.g, b.at, words);
      return length - at >= GRAPHIC_MIN && lineAt - at >= GRAPHIC_MIN ? { ...b, at } : b;
    });
    const { chosen: ups, left } = chooseGraphics(planned, {
      length, lineAt, least,
      refuse: (b) => {
        if (graphicsShown.has(sameAs(b)) || here.has(sameAs(b))) return "the same graphic as earlier in the video";
        here.add(sameAs(b));
        return null;
      },
    });
    for (const { b, why } of left) dropped.push(`graphic "${b.graphic}" in scene ${shot.id}: ${why}`);
    for (const b of ups) graphicsShown.add(sameAs(b));
    for (const [i, graphic] of ups.entries()) {
      // The last shot runs on after its last word, and its graphic with it.
      // `hold` (set by hand) keeps one up to the end of any shot, or the next graphic.
      const next = ups[i + 1];
      const shotEnd = Math.max(length, (shot.frames ?? 0) / FPS);
      const onScreen = next ? next.at : shotEnd;
      const said = words;
      const numbers = (GRAPHICS[graphic.graphic].said(graphic.g) ?? []).flatMap((t) => String(t ?? "").match(/\d[\d,]*(\.\d+)?/g) ?? []).concat(String(graphic.g.note ?? "").match(/\d[\d,]*(\.\d+)?/g) ?? []);
      const times = numbers.map((n) => numberAt(said, Number(n.replace(/,/g, "")))).filter((t) => t != null);
      // A product's slices each come out as they're named.
      const landing = graphic.graphic === "product" ? sliceTimes(graphic.g, said) : [];
      // So does every other graphic's part: a bar, a date, a line of a sum.
      const parts = partTimes(graphic.graphic, graphic.g, said, graphic.at);
      times.push(...landing.filter((t) => t != null), ...(parts ?? []));
      const span = graphicSpan({ at: graphic.at, place: graphic.g?.place ?? graphic.place, lastSaid: graphic.g.hold || GRAPHICS[graphic.graphic].holds ? onScreen : times.length ? Math.max(...times) : null }, onScreen, lineAt);
      // One after another keeps its own start, and gives way as the next comes in.
      Object.assign(graphic, { at: i ? graphic.at : span.at, until: next ? Math.min(span.until, next.at) : span.until });
      if (landing.length) graphic.g = { ...graphic.g, parts: graphic.g.parts.map((p, n) => (landing[n] == null ? p : { ...p, on: Math.max(0.2, landing[n] - graphic.at - 0.35) })) };
      graphic.g = withPartTimes(graphic.graphic, graphic.g, parts, graphic.at);
      // A number still to be said when its graphic is up rolls until it is.
      const lands = numberTime(graphic.graphic, graphic.g, said);
      if (graphic.g.seconds == null && lands != null && lands - graphic.at > 1.5) graphic.g = { ...graphic.g, seconds: Math.min(6, lands - graphic.at + 0.1) };
      // A drawn scene's steps each happen on their own words.
      if (graphic.g.steps) graphic.g = { ...graphic.g, steps: graphic.g.steps.map((s) => ({ ...s, on: cueAt(said, s.cue) - graphic.at })) };
      // Carrying straight on from the shot before: already there, no second entrance.
      const before = i ? null : heldTo;
      heldTo = GRAPHICS[graphic.graphic].follows && graphic.until >= length ? { kind: graphic.graphic, g: graphic.g, end: shot.end } : null;
      if (graphic.at === 0 && carriesOn(before, graphic, shot)) graphic.g = { ...graphic.g, held: true };
      // A full-screen graphic cued in its shot's first moments starts with the shot,
      // never after a flash of the picture under it (1.5 s of the box photo before a
      // counter, 2026-12-18); on the video's very first frame it's there already,
      // never fading in from empty ground.
      if (graphic.g.place === "full" && graphic.at < 0.6) Object.assign(graphic, { at: 0, ...(shot.start === 0 ? { g: { ...graphic.g, held: true } } : {}) });
    }
    if (!ups.length) heldTo = null;
    list = list.filter((b) => {
      if (b.kind === "graphic") return false;
      if (ups.some((g) => b.at >= g.at - 0.3 && b.at <= g.until)) {
        dropped.push(`${b.kind} "${b.text ?? b.brand}" in scene ${shot.id}: a graphic is up then`);
        return false;
      }
      return true;
    });
    const hand = namedLabels(shot.parts ?? [], ups.find((g) => g.g.place === "full") ?? null);
    if (shot.parts?.length) list = list.filter((b) => b.kind !== "label");
    const out = [];
    for (const b of list) {
      // One label a shot: two land on the same corner, one over the other (Six Flags,
      // 15:08: "WILD ONE" over "SIX FLAGS AMERICA · CLOSED", 2026-12-14).
      if (b.kind === "label" && out.some((x) => x.kind === "label")) {
        dropped.push(`label "${b.text}" in scene ${shot.id}: the shot is labeled already`);
        continue;
      }
      const lastTag = out.findLast((x) => x.kind === "tag");
      if (b.kind === "tag" && (b.at > lineAt - 0.4 || (lastTag && b.at - lastTag.at < TAG_GAP) || b.at > length - 0.8)) {
        dropped.push(`tag "${b.text}" in scene ${shot.id}: too close to another beat or the end`);
        continue;
      }
      if (out.length >= MAX_PER_SHOT - (ups.length ? 1 : 0)) {
        dropped.push(`${b.kind} "${b.text ?? b.brand}" in scene ${shot.id}: the shot has ${MAX_PER_SHOT} already`);
        continue;
      }
      if (b.kind === "tag" && (shown.get(b.text) ?? 0) >= SAME_TAG_MAX) {
        dropped.push(`tag "${b.text}" in scene ${shot.id}: shown ${SAME_TAG_MAX} times already`);
        continue;
      }
      out.push(b);
      if (b.kind === "tag") shown.set(b.text, (shown.get(b.text) ?? 0) + 1);
    }
    // Each tag stays up until the next one, or the key line, comes in.
    for (const [i, b] of out.entries()) {
      const nextTag = out.slice(i + 1).find((x) => x.kind === "tag");
      // A label names the first picture of a split shot only (src/splits.mjs).
      b.until = b.kind === "label" && shot.splitAt ? Math.min(length, shot.splitAt - 0.2) : b.kind === "tag" ? Math.min(nextTag ? nextTag.at - 0.15 : length, b.at + TAG_SECONDS, lineAt - 0.1, length) : length;
      if (b.kind === "logo") {
        const l = logoOf.get(b.brand);
        b.logo = { src: l.file, width: l.width, height: l.height, light: Boolean(l.light) };
      }
      // Anything up when the graphic comes in leaves for it.
      const next = ups.find((g) => b.at < g.at);
      if (next) b.until = Math.min(b.until, next.at - 0.15);
    }
    // Never over a name on the map: at the top instead, or left out.
    out.push(...hand);
    const corners = { topLeft: out.some((x) => x.kind === "label") || shot.placeLabel, topRight: out.some((x) => x.kind === "logo") };
    for (const b of out.filter((x) => x.kind === "tag")) {
      const where = tagPlace(b, { ...shot, ...corners });
      if (where.place === "top") b.place = "top";
      if (where.place) continue;
      dropped.push(`tag "${b.text}" in scene ${shot.id}: it would cover "${where.covers}" on the map, and the top is taken`);
      out.splice(out.indexOf(b), 1);
      shown.set(b.text, shown.get(b.text) - 1);
    }
    out.push(...ups);
    out.sort((a, b) => a.at - b.at);
    if (out.length) result.set(shot.id, out);
  }

  // `planned` is Claude's own plan and `removed` the beats taken out by hand, so
  // hand edits to `raw` survive the next plan (carryHandEdits).
  writeFileSync(path, `${JSON.stringify({ title: video.title, input, base, shotInputs, plannedAt: reused ? before.plannedAt : new Date().toISOString(), raw, beats: [...result.values()].flat(), dropped, logos, planned: ownPlan, removed, ...(before?.locked ? { locked: true } : {}) }, null, 2)}\n`);
  const all = [...result.values()].flat();
  const count = (k) => all.filter((b) => b.kind === k).length;
  console.log(`  Beats: ${count("tag")} numbers, ${count("label")} labels, ${count("logo")} logos, ${count("graphic")} graphics over ${result.size} of ${shots.length} shots${dropped.length ? ` (${dropped.length} left out, listed in beats.json)` : ""}`);
  return result;
}

/**
 * A planned graphic checked against its shot: { g, at } (its fields with its kind
 * and place, and when its cue is said, in seconds from the shot's start), or
 * { problem }. On a page, document, map or photo set it can only go full screen,
 * so it never covers the words or names the shot shows. `said` is the shot's
 * words, `wholeSaid` the whole video's, `words` the timing words.
 */
export function checkGraphic(b, shot, { said, wholeSaid, words, years = yearsSaid(wholeSaid), product = null }) {
  let g;
  try {
    g = typeof b.spec === "string" ? JSON.parse(b.spec) : b.spec;
  } catch {
    return { problem: "its fields aren't JSON" };
  }
  // A drawing's `before` written as plain step names means the same steps: two drawn
  // scenes were dropped for it (Party City, 2026-12-29).
  if (Array.isArray(g?.before)) g.before = g.before.map((s) => (typeof s === "string" ? { do: s } : s));
  if (shot.tagsOnly && b.place !== "full") return { problem: "on a page, document, map or photo set a graphic goes full screen" };
  const problem =
    specProblem(b.graphic, b.place, g) ??
    truthProblem(b.graphic, g, {
      // At any scale either way: "$400K" for a "$400,000" said.
      numberSaid: (n) => [1, 1e3, 1e6, 1e9].some((k) => numberAt(said, n * k) != null),
      numberSaidSoFar: (n) => [1, 1e3, 1e6, 1e9].some((k) => numberAt(wholeSaid.filter((w) => w.at < shot.end), n * k) != null),
      yearSaid: (n) => years.has(n),
      named: (name) => namedBy(words, name, shot.end),
      text: `${shot.narration ?? ""} ${shot.page ?? ""}`,
    });
  if (problem) return { problem };
  const at = cueAt(said, b.cue);
  if (at == null) return { problem: "its cue isn't in the narration" };
  const mute = (g.steps ?? []).find((s) => cueAt(said, s.cue) == null);
  if (mute) return { problem: `its step "${mute.do}" has no cue in the narration` };
  // The planner's own fields, with nothing the renderer would take from elsewhere (a photo file).
  const { photo, image, ratio, credit, held, ...own } = g;
  if (!GRAPHICS[b.graphic].picture) return { g: { ...own, kind: b.graphic, place: b.place }, at };
  if (!product) return { problem: "the video has no product photo (an entry with `front` in photos/sources.json, then npm run library)" };
  return { g: { ...own, kind: b.graphic, place: b.place, ...product }, at };
}

// Whether a graphic goes straight on from the same one in the shot before (`held`:
// its kind, its fields and when its shot ended): the same thing, cut the same way.
function carriesOn(held, b, shot) {
  if (!held || held.kind !== b.graphic || held.g.place !== b.g.place || Math.abs(held.end - shot.start) > 0.1) return false;
  const shares = (g) => (g.parts ?? []).map((p) => p.share).join();
  return (held.g.label ?? "") === (b.g.label ?? "") && shares(held.g) === shares(b.g);
}

// When each slice of a product is named, in seconds from the shot's start: at its
// cue, else when its amount is said; null for one that doesn't land in this shot.
// The graphics made of parts that land one at a time, and where each keeps them.
const PARTS = {
  timeline: (g) => g.items, versus: (g) => g.items, streams: (g) => g.items, checklist: (g) => g.items, web: (g) => g.items, queue: (g) => g.items,
  manifest: (g) => (g.items ?? []).filter((it) => (it.to || it.open) && (it.now || !g.items.some((x) => x.now))),
  sum: (g) => [...(g.lines ?? []), g.result].filter(Boolean),
  fees: (g) => [...(g.lines ?? []), g.total].filter(Boolean),
  radius: (g) => g.rings, dollar: (g) => g.parts,
};
// The ones that are a single number, and what they count to.
const ONE_NUMBER = new Set(["counter", "money", "share", "gauge", "clock", "calendar", "icons", "arrow", "ticket"]);
const TWO_NUMBERS = new Set(["trend", "price"]);

// When a year is said, in digits or words, or null.
export function yearAt(said, year) {
  const from = (i) => yearsSaid(said.slice(i, i + 4)).has(year);
  let i = said.findIndex((_, k) => from(k));
  if (i < 0) return null;
  while (i + 1 < said.length && from(i + 1)) i++;
  return said[i].at;
}

// When one part of a graphic is said: on its own cue, else its number or its year,
// else its name, or null.
function partAt(p, said) {
  if (p.cue) {
    const at = cueAt(said, p.cue);
    if (at != null) return at;
  }
  const year = String(p.when ?? "").match(/\b(1[89]\d\d|20\d\d)\b/);
  if (year) {
    const at = yearAt(said, Number(year[1]));
    if (at != null) return at;
  }
  // "One" and "no" are said too often to be a number's own moment.
  const n = [p.value, p.amount, p.share == null ? null : String(p.share), p.distance].map((t) => numberIn(t)).find((v) => v != null && v > 1);
  if (n != null) {
    const at = numberAt(said, n);
    if (at != null) return at;
  }
  const name = String(p.name ?? p.text ?? p.what ?? "").split(/\s+/).filter(Boolean);
  for (const words of [name, name.slice(0, 2), name.filter((w) => plainWord(w).length > 4).slice(0, 1)]) {
    const at = words.length ? cueAt(said, words.join(" ")) : null;
    if (at != null) return at;
  }
  return null;
}

/**
 * When each part of a graphic is said, in seconds from the shot's start, in the order
 * PARTS lists them; null when none is (or it has no parts), so it keeps its own rhythm.
 * A part that isn't heard lands just after the one before it, and never after the next.
 */
export function partTimes(name, g, said, at = 0) {
  const parts = PARTS[name]?.(g) ?? [];
  if (!parts.length) return null;
  const heard = [];
  for (const p of parts) {
    const before = heard.findLast((t) => t != null) ?? at;
    // The next time it's said, or else any: two bars can say the same number, and the
    // narration can name them in another order.
    heard.push(partAt(p, said.filter((w) => w.at > before + 0.01)) ?? partAt(p, said.filter((w) => w.at >= at - 0.2)));
  }
  if (heard.every((t) => t == null)) return null;
  return heard.reduce((out, t, i) => {
    const next = heard.slice(i + 1).find((x) => x != null) ?? Infinity;
    const before = out.at(-1) ?? null;
    const fill = before == null ? at + 0.2 : before + 0.5;
    return [...out, t ?? Math.max(before ?? at, Math.min(fill, next - 0.15))];
  }, []);
}

/** The graphic with each part's own time on it (`on`, seconds from when it comes in). */
export function withPartTimes(name, g, times, at) {
  if (!times) return g;
  const on = new Map(PARTS[name](g).map((p, i) => [p, Math.max(0, times[i] - at)]));
  const timed = (p) => (on.has(p) ? { ...p, on: on.get(p) } : p);
  const out = { ...g };
  for (const k of ["items", "lines", "rings", "parts"]) if (Array.isArray(g[k])) out[k] = g[k].map(timed);
  for (const k of ["result", "total"]) if (g[k] && typeof g[k] === "object") out[k] = timed(g[k]);
  return out;
}

// When a single number's own words come, for a graphic that is that number.
const numberTime = (name, g, said) => {
  const n = ONE_NUMBER.has(name) || TWO_NUMBERS.has(name) ? numberIn(g.value) : null;
  return n == null || n <= 1 ? null : numberAt(said, n);
};

/** When a graphic comes in: a single number waits for its number, so it pops as it's said. */
export function popAt(name, g, at, said) {
  const t = ONE_NUMBER.has(name) ? numberTime(name, g, said) : null;
  return t != null && t - at > 0.9 ? t - 0.35 : at;
}

/**
 * The graphics a shot has room for, in order: as many as fit, each on screen long
 * enough to read (`least`) before the next, the shot's end or its key line.
 * `refuse(b)` gives a reason to leave one out, or null.
 */
export function chooseGraphics(list, { length, lineAt = Infinity, least = () => GRAPHIC_MIN, refuse = () => null }) {
  const chosen = [];
  const left = [];
  for (const b of [...list].sort((a, c) => a.at - c.at)) {
    const before = chosen.at(-1);
    const why =
      length - b.at < least(b) || lineAt - b.at < least(b) ? "too close to the end of its shot or its key line"
      : before && b.at - before.at < least(before) ? "too close to the graphic before it"
      : refuse(b);
    if (why) left.push({ b, why });
    else chosen.push(b);
  }
  return { chosen, left };
}

export function sliceTimes(g, said) {
  const landing = landingParts(g);
  return g.parts.map((p) => {
    if (!landing.includes(p)) return null;
    const n = numberIn(p.value);
    return cueAt(said, p.cue) ?? (n == null ? null : numberAt(said, n));
  });
}

// The video's product photo for the `product` graphic: the first in the photo
// library with its front straightened (src/library.mjs), and its credit.
export function productPicture(dir) {
  const path = join(dir, "photos", "library.json");
  const r = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")).find((e) => e.frontFile) : null;
  return r ? { image: r.frontFile, ratio: r.frontRatio, ...(r.credit ? { credit: r.credit } : {}) } : null;
}

// The logos the beats show, for the description's credits (src/credits.mjs).
export function beatLogos(dir) {
  const path = join(dir, "beats.json");
  if (!existsSync(path)) return [];
  const { beats = [], logos = [] } = JSON.parse(readFileSync(path, "utf8"));
  return beats.filter((b) => b.kind === "logo").map((b) => ({ scene: b.shot, logo: logos.find((l) => l.brand === b.brand) })).filter((x) => x.logo?.file);
}

// The photos the graphics draw (a product cut into its price), for the credits too.
export function beatPictures(dir) {
  const path = join(dir, "beats.json");
  if (!existsSync(path)) return [];
  return (JSON.parse(readFileSync(path, "utf8")).beats ?? []).filter((b) => b.kind === "graphic" && b.g?.image).map((b) => ({ scene: b.shot, image: b.g.image }));
}
