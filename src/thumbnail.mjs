// Thumbnails: what each idea from the package step can hold, the pictures it can
// use, how it's laid out on the 1280×720 frame (remotion/stills/Thumbnail.jsx
// draws it), and the check that every bold claim on it is one the narration makes.
//
// An idea is a headline over one or two real pictures from the video, with a
// callout, plus at most two bold devices: a face-off (two sides, VS between), a
// company's own logo or mascot cut out beside the subject, a person or thing lifted
// out of one of the photos (src/cutout.mjs), a stamped word, a ban
// circle or X, a hand-drawn arrow, one huge number, the video's own chart, a
// person's quoted words, or a red glow of heat. src/package.mjs asks Claude for
// the ideas and renders them; this file holds what's shared and testable.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { z } from "zod";

// Real photos a thumbnail can use without a share-alike or no-derivatives license
// attaching to it. Stock photos aren't of the real place, so they're left out.
export const FREE_TO_ADAPT = /^(public domain|cc0|cc by [\d.]+)$/i;
// How much a photo is enlarged past filling the frame (or its half of it), to
// bring its subject closer, and at most, to move the subject clear of the words;
// and how far past its own pixels it may be blown up.
const ZOOM = 1.4;
const MAX_ZOOM = 1.9;
const MAX_UPSCALE = 1.25;
export const MAX_IMAGES = 16;
// Logos offered beside the photos, at most.
const MAX_LOGOS = 4;
// How big the pen loop around a site is on the thumbnail, in pixels across.
export const CIRCLE_RADIUS = 190;
// How far the split between two pictures leans, as in remotion/stills/Thumbnail.jsx.
const LEAN = 70;
const [W, H] = [1280, 720];
// Where YouTube puts the video's length: nothing that matters goes there.
export const LENGTH_BADGE = [1100, 630, 180, 90];
// Marks a thumbnail may carry besides its headline; past this it stops reading
// at a glance, and the extras are dropped (the prompt asks for two at most).
const MAX_MARKS = 3;

const Target = z.enum(["first", "second", "logo"]).describe("What it goes on: the first picture, the second picture, or the logo or cut-out beside the subject");
const Backing = z.string().describe("The narration's own words that say it, copied exactly, a few words to a sentence");

export const Picture = z.object({
  image: z.number().int().describe("Image number"),
  subject: z
    .object({ x: z.number(), y: z.number() })
    .describe("For a photo: where its subject is, as fractions of its width and height from the top left (0.5, 0.5 is the middle)"),
  label: z
    .object({
      big: z.string().describe("A number or one or two words, at most 8 characters"),
      small: z.string().describe("Empty, unless the number would mislead without it; then what it is in about three words, at most 26 characters"),
      tone: z.enum(["amber", "red", "light"]).describe("amber for the number that matters, red for a loss, light for the plain side of a contrast"),
    })
    .nullable()
    .describe("A tag on this picture, or null"),
  lift: z.boolean().describe("For a photo of a person or a thing: lift its subject out of the background as a cut-out with a white edge, in a face-off or as the only picture; false otherwise"),
});

export const Idea = z.object({
  kicker: z.string().describe("Leave empty: no small words above the headline"),
  headline: z.string().describe("Two to four words that hook (a twist, a conflict or a stake) and name the subject, at most 22 characters; empty with the style none"),
  accent: z.string().describe("The one headline word to color: the one carrying the twist"),
  style: z.enum(["top", "block", "none"]).describe("top: the headline across the top. block: two or three short lines at the bottom left, the key word on a solid block. none: no headline, when a stamp, number or quote says it all. With a number and the only picture lifted, the number goes huge across the top and the cut-out stands big below it on a dark ground, running off the bottom edge"),
  pictures: z.array(Picture).describe("One picture filling the frame, or two: side by side, or a face-off"),
  versus: z.boolean().describe("With two pictures: a face-off, the first filling the frame and the second on a tilted card, VS between"),
  logo: z.object({ image: z.number().int().describe("A LOGO image's number") }).nullable().describe("A company's or group's own logo or mascot, cut out and set big on the side away from the subject; or null"),
  cutout: z
    .object({
      image: z.number().int().describe("A photo's number"),
      x: z.number().describe("Where the person or thing to lift is, as a fraction of the photo's width from the left"),
      y: z.number().describe("And of its height from the top"),
    })
    .nullable()
    .describe("A person or thing lifted out of another photo, set big beside the subject with a white edge, standing on the frame's bottom; or null"),
  stamp: z
    .object({ word: z.string().describe("One word, at most 9 letters: SUED, BANNED, CLOSED, DENIED, FINED"), on: Target, backing: Backing })
    .nullable()
    .describe("A word stamped in red across a picture or the logo, saying what happened to it; or null"),
  strike: z
    .object({ shape: z.enum(["ban", "x"]), on: Target, backing: Backing })
    .nullable()
    .describe("A red ban circle or X over a picture or the logo, for what was barred, closed, cancelled or lost; or null"),
  arrow: z
    .object({
      on: Target,
      x: z.number().describe("Where it points, as a fraction of that picture's width from the left"),
      y: z.number().describe("And of its height from the top"),
      words: z.string().describe("Empty, or one to three words at its tail, at most 14 characters"),
    })
    .nullable()
    .describe("A thick hand-drawn arrow at the one thing in a picture to look at; or null"),
  number: z
    .object({
      text: z.string().describe("The number, at most 7 characters, like -97% or $400K"),
      small: z.string().describe("Empty, or what it is in about three words, at most 24 characters"),
      tone: z.enum(["red", "green", "amber"]).describe("red for a loss or fall, green for a gain or rise, amber otherwise"),
      trend: z.enum(["down", "up", "none"]),
      backing: Backing,
    })
    .nullable()
    .describe("One huge number as the callout, in place of a tag; or null. With style none and the only picture lifted, it becomes the headline: a market-crash look, best when the cut-out carries the subject's name (a sign, a storefront, a building)"),
  chart: z
    .object({
      chart: z.number().int().describe("Chart number, from the list"),
      point: z.number().int().describe("The point to tag, from 1"),
      tone: z.enum(["red", "green", "amber"]),
    })
    .nullable()
    .describe("One of the video's charts, drawn big and bold beside the subject; or null"),
  quote: z
    .object({ words: z.string().describe("Their words exactly as the narration quotes them, at most about 40 characters"), who: z.string().describe("Who said it, in two to four words") })
    .nullable()
    .describe("A real person's quoted words over their photo, in place of the headline; or null"),
  heat: z.boolean().describe("A red-orange glow rising from the bottom, for a story of collapse, loss or danger"),
  receipt: z
    .object({
      title: z.string().describe("What the receipt is, at most 16 characters"),
      item: z.string().describe("The circled line's item, at most 10 characters"),
      value: z.string().describe("Its value, at most 8 characters"),
      stamp: z.string().describe("An optional stamp across it, one word, or empty"),
    })
    .nullable()
    .describe("With one picture only: a receipt with one line circled, or null"),
  why: z.string(),
});

// The words on a thumbnail, for the summary and the upload sheet.
export const thumbnailWords = (t) =>
  [
    [t.kicker, t.style === "none" ? "" : t.headline].filter(Boolean).join(" "),
    ...t.pictures.filter((p) => p.label).map((p) => `${p.label.big} ${p.label.small}`.trim()),
    t.receipt && `receipt: ${t.receipt.item} ${t.receipt.value}`,
    t.number && `number: ${t.number.text}${t.number.small ? ` ${t.number.small}` : ""}`,
    t.stamp && `stamp: ${t.stamp.word}`,
    t.strike && `${t.strike.shape === "x" ? "an X" : "a ban circle"} over the ${t.strike.on === "logo" ? "logo" : `${t.strike.on} picture`}`,
    t.quote && `quote: "${t.quote.words}" (${t.quote.who})`,
    t.arrow?.words && `arrow: ${t.arrow.words}`,
    t.versus && "face-off",
    t.cutout && "a cut-out beside it",
    t.pictures.some((p) => p.lift) && "lifted out of its photo",
    t.chart && `chart ${t.chart.chart}`,
    t.heat && "heat",
  ]
    .filter(Boolean)
    .join(" / ");

// The video's charts a thumbnail can draw, numbered for the prompt.
export const chartsOf = (plan) =>
  plan.scenes
    .filter((s) => ["bar", "line"].includes(s.chart?.kind) && s.chart.points?.length >= 2)
    .map((s, i) => ({ n: i + 1, scene: s.id, kind: s.chart.kind, headline: s.chart.headline, title: s.chart.title, unit: s.chart.unit, points: s.chart.points }));

export const chartList = (charts) =>
  charts.length
    ? charts.map((c) => `Chart ${c.n} (${c.kind}, scene ${c.scene}): ${c.title} (${c.unit}): ${c.points.map((p, i) => `${i + 1}. ${p.label}: ${p.display ?? p.value}`).join("; ")}`).join("\n")
    : "The video has no chart a thumbnail could draw.";

// Whether a picture has no background of its own (its corners are clear), so it
// can be cut out as a sticker.
async function clearEdged(path) {
  try {
    const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = info;
    const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((p) => data[p * 4 + 3]);
    return corners.every((a) => a < 16);
  } catch {
    return false;
  }
}

// Photos and aerial views from the video that a thumbnail can use, each with what
// the narration says over it, and the logos of the companies in the story. A site
// from above before and after comes first, as two images in a row, since side by
// side they make the strongest contrast.
export async function backgrounds(plan, footage, dir) {
  const narration = new Map(plan.scenes.map((s) => [s.id, s.narration]));
  const seen = new Set();
  const pairs = [];
  const found = [];
  for (const { id, pick } of footage.scenes) {
    if (!pick) continue;
    if (pick.kind === "change") {
      if (seen.has(pick.before.file)) continue;
      seen.add(pick.before.file);
      const site = [pick.label, pick.sublabel].filter(Boolean).join(", ");
      const shot = (s, about) => ({ kind: "change", file: s.file, width: pick.width, height: pick.height, pick, scene: id, about });
      pairs.push(
        shot(pick.before, `aerial photo of ${site} in ${pick.before.year}, BEFORE (the next image is the same view in ${pick.after.year}), the site circled`),
        shot(pick.after, `aerial photo of ${site} in ${pick.after.year}, AFTER (the image before is the same view in ${pick.before.year}), the site circled`),
      );
      continue;
    }
    if (pick.kind === "photo" && pick.source !== "Pixabay" && FREE_TO_ADAPT.test(pick.license ?? "")) {
      if (seen.has(pick.id)) continue;
      seen.add(pick.id);
      const what = pick.title ? `"${pick.title}" from ${pick.source}` : `a ${pick.source} photo tagged ${pick.about.replace(/^Tags: /, "")}`;
      found.push({ kind: "photo", file: pick.file, width: pick.width, height: pick.height, pick, scene: id, about: `photo, ${what}` });
    } else if (pick.kind === "aerial" && pick.circle && pick.box) {
      const key = pick.center.join();
      if (seen.has(key)) continue;
      seen.add(key);
      // The finest image where the site still fits, circled at CIRCLE_RADIUS.
      const level = [...pick.levels].reverse().find((l) => CIRCLE_RADIUS / siteRadius(pick, l)[0] >= 720 / l.height) ?? pick.levels[0];
      found.push({ kind: "aerial", file: level.file, width: level.width, height: level.height, level, pick, scene: id, about: `aerial view of ${[pick.label, pick.sublabel].filter(Boolean).join(", ")}, the site circled` });
    }
  }
  // Logos: the story's own, downloaded with the owner's yes (photos/library.json,
  // kind logo), then the brands' marks the footage step found on Wikimedia Commons.
  const logos = [];
  const libraryPath = join(dir, "photos", "library.json");
  const library = existsSync(libraryPath) ? JSON.parse(readFileSync(libraryPath, "utf8")) : [];
  for (const e of library.filter((e) => e.kind === "logo" && e.file && existsSync(join(dir, e.file)))) {
    logos.push({ kind: "logo", file: e.file, width: e.width, height: e.height, cutout: await clearEdged(join(dir, e.file)), light: Boolean(e.light), about: `LOGO: ${e.shows} (from ${e.source})` });
  }
  for (const l of footage.logos ?? []) {
    if (!l.file || !existsSync(join(dir, l.file)) || !FREE_TO_ADAPT.test(l.license ?? "") || logos.some((o) => o.file === l.file)) continue;
    logos.push({ kind: "logo", file: l.file, width: l.width, height: l.height, cutout: await clearEdged(join(dir, l.file)), light: Boolean(l.light), about: `LOGO: ${l.name}'s logo${l.light ? " (light, for a dark ground)" : ""}` });
  }
  return [...pairs, ...logos.slice(0, MAX_LOGOS), ...found]
    .slice(0, MAX_IMAGES)
    .map((b) => ({ ...b, about: b.scene ? `${b.about}; in the video under: "${narration.get(b.scene)?.slice(0, 160) ?? ""}"` : b.about }));
}

/**
 * A free-licensed photo from the video's library (photos/library.json), for a
 * thumbnail changed by hand in package.json: the list above stops at MAX_IMAGES, and
 * the best storefront can be past it (Rite Aid, 2026-12-27). Null for any other file.
 */
export function libraryPhoto(file, dir) {
  const path = join(dir, "photos", "library.json");
  const e = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")).find((x) => x.file === file) : null;
  if (!e || e.kind === "logo" || e.person || !FREE_TO_ADAPT.test(e.license ?? "") || !existsSync(join(dir, file))) return null;
  return { kind: "photo", file, width: e.width, height: e.height, pick: e, scene: null, about: `photo, "${e.shows}" from ${e.source}` };
}

// The site's radius on an aerial image, in its pixels (as remotion/scenes/Aerial.jsx
// draws it, a little outside the site's box).
function siteRadius(pick, level) {
  const [x0, y0, x1, y1] = pick.box;
  return [Math.max(40, ((x1 - x0) / 2 / level.mpp) * 1.3), Math.max(30, ((y1 - y0) / 2 / level.mpp) * 1.3)];
}

// Where a background sits on the 1280×720 thumbnail: covering `box` ([x, y, w, h]),
// with its subject (a photo's, as Claude placed it, or an aerial view's site) as
// near `want` as the picture reaches.
function placement(bg, box, want, subject, radius = CIRCLE_RADIUS) {
  const [bx, by, bw, bh] = box;
  const fitted = (w, h, focus, scale) => {
    const left = Math.min(bx, Math.max(bx + bw - w * scale, want[0] - focus[0] * scale));
    const top = Math.min(by, Math.max(by + bh - h * scale, want[1] - focus[1] * scale));
    return [left + focus[0] * scale, top + focus[1] * scale];
  };
  if (bg.kind === "photo") {
    const { width: w, height: h } = bg;
    const sx = Math.min(0.95, Math.max(0.05, subject?.x ?? 0.5));
    const sy = Math.min(0.95, Math.max(0.05, subject?.y ?? 0.5));
    const cover = Math.max(bw / w, bh / h);
    // Big enough for the subject to reach its spot with no gap at the edges.
    const needed = Math.max((want[0] - bx) / (sx * w), (bx + bw - want[0]) / ((1 - sx) * w), (want[1] - by) / (sy * h), (by + bh - want[1]) / ((1 - sy) * h));
    // Closer than the photo was taken, so its subject reads at a glance, but not
    // blown up much past its own pixels.
    const scale = Math.max(cover, Math.min(cover * MAX_ZOOM, MAX_UPSCALE, Math.max(cover * ZOOM, needed)));
    const focus = [sx * w, sy * h];
    return { focus, at: fitted(w, h, focus, scale), scale, circle: null };
  }
  if (bg.kind === "change") {
    // The site's outline is kept as shares of the picture (src/naip.mjs).
    const { x0, x1, y0, y1 } = bg.pick.site;
    const site = [((x0 + x1) / 2) * bg.width, ((y0 + y1) / 2) * bg.height];
    const circle = [Math.max(40, ((x1 - x0) / 2) * bg.width * 1.2), Math.max(30, ((y1 - y0) / 2) * bg.height * 1.2)];
    const scale = Math.max(radius / circle[0], bw / bg.width, bh / bg.height);
    return { focus: site, at: fitted(bg.width, bg.height, site, scale), scale, circle };
  }
  const { level, pick } = bg;
  const [rx, ry] = siteRadius(pick, level);
  const site = [level.width / 2 + (pick.box[0] + pick.box[2]) / 2 / level.mpp, level.height / 2 - (pick.box[1] + pick.box[3]) / 2 / level.mpp];
  const scale = Math.max(radius / rx, bw / level.width, bh / level.height);
  return { focus: site, at: fitted(level.width, level.height, site, scale), scale, circle: [rx, ry] };
}

// Words compared loosely: case, quote marks, dashes and spacing aside.
export const loose = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[‘’“”"]/g, "'")
    .replace(/[–—-]/g, " ")
    .replace(/[^a-z0-9$%.,' ]+/g, " ")
    .replace(/[.,']+(\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Each bold claim checked against the narration: a quote must be word for word,
// and a stamp, strike or big number must carry the narration's own words that say
// it. One that doesn't is taken off, with a note saying why. Returns the notes.
export function checkClaims(t, narration) {
  const said = loose(narration);
  const notes = [];
  const backed = (text) => loose(text).length >= 3 && said.includes(loose(text));
  if (t.quote && !backed(t.quote.words)) {
    notes.push(`quote dropped: "${t.quote.words}" isn't word for word in the narration`);
    t.quote = null;
  }
  for (const [key, name] of [
    ["stamp", (d) => `stamp ${d.word}`],
    ["strike", (d) => `${d.shape === "x" ? "X" : "ban circle"}`],
    ["number", (d) => `number ${d.text}`],
  ]) {
    const d = t[key];
    if (d && !backed(d.backing ?? "")) {
      notes.push(`${name(d)} dropped: its backing ("${d.backing ?? ""}") isn't in the narration`);
      t[key] = null;
    }
  }
  return notes;
}

// The marks an idea carries besides its headline, in the order they're kept.
const MARKS = ["versus", "logo", "cutout", "chart", "number", "receipt", "label", "quote", "stamp", "strike", "arrow"];
const has = (t, mark) => (mark === "label" ? t.pictures.some((p) => p.label) : Boolean(t[mark]));
const drop = (t, mark) => {
  if (mark === "label") for (const p of t.pictures) p.label = null;
  else t[mark] = mark === "versus" ? false : null;
};

// Makes an idea consistent before it's laid out: two pictures with a logo among
// them are a face-off; a face-off or a quote leaves no room for another callout;
// one callout on the open side at most; marks past MAX_MARKS go. Returns notes on
// what was dropped and why.
export function settle(t, images, charts = []) {
  const notes = [];
  const bgOf = (p) => images.find((b) => b.file === (p.cut ?? p.file));
  const isMark = (p) => ["logo", "cutout"].includes(bgOf(p)?.kind);
  t.style ??= "top";
  t.versus ??= false;
  t.heat ??= false;
  for (const key of ["logo", "cutout", "stamp", "strike", "arrow", "number", "chart", "quote"]) t[key] ??= null;
  t.pictures = t.pictures.slice(0, 2);
  for (const p of t.pictures) p.lift ??= false;
  const say = (mark, why) => {
    if (has(t, mark)) notes.push(`${mark} dropped: ${why}`);
    drop(t, mark);
  };
  if (t.logo && bgOf({ file: t.logo.file })?.kind !== "logo") say("logo", "its image isn't a logo");
  if (t.cutout && !t.cutout.cut) say("cutout", "nothing was lifted from its photo");
  if (t.chart && !charts.find((c) => c.n === t.chart.chart)) say("chart", `there's no chart ${t.chart.chart}`);
  if (t.pictures.length === 2) {
    if (t.pictures.some(isMark)) t.versus = true;
    if (t.versus) for (const mark of ["logo", "cutout", "chart", "number", "receipt", "label", "quote"]) say(mark, "a face-off has no room for it");
    else for (const mark of ["logo", "cutout", "chart", "number", "receipt", "quote"]) say(mark, "two pictures side by side have no room for it");
  } else {
    t.versus = false;
    if (t.quote || t.style === "block") {
      for (const mark of ["logo", "cutout", "chart", "number", "receipt", "label"]) say(mark, t.quote ? "the quote takes the words' place" : "the block headline takes the bottom");
    }
    // One callout on the open side.
    const callouts = ["logo", "cutout", "chart", "number", "receipt", "label"].filter((m) => has(t, m));
    for (const mark of callouts.slice(1)) say(mark, `one callout at a time (keeping the ${callouts[0]})`);
  }
  if (t.quote) t.style = "none";
  // A mark on something that isn't there moves to the first picture.
  const cards = t.versus ? ["first", "second"] : t.logo || t.cutout ? ["first", "logo"] : t.pictures.length === 2 ? ["first", "second"] : ["first"];
  for (const key of ["stamp", "strike", "arrow"]) if (t[key] && !cards.includes(t[key].on)) t[key].on = cards.at(-1);
  const kept = MARKS.filter((m) => has(t, m));
  for (const mark of kept.slice(MAX_MARKS).reverse()) say(mark, `more than ${MAX_MARKS} marks don't read at a glance`);
  return notes;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// The thumbnail's layout, for remotion/stills/Thumbnail.jsx. One picture fills the
// frame, its subject on the side away from the callout; two split it, each
// labelled, or face off. The headline takes the top (or the bottom left, as a
// block), and the bottom-right corner, where YouTube shows the video's length,
// is kept clear. `t` should be settled first.
export function layout(t, images, charts = []) {
  const bgOf = (p) => images.find((b) => b.file === (p.cut ?? p.file));
  // A logo or a cut-out: a mark with no background of its own.
  const isLogo = (p) => ["logo", "cutout"].includes(bgOf(p)?.kind);
  const style = t.style ?? "top";
  const headline = style === "none" ? "" : t.headline;
  // Where the room below a top headline starts.
  const top = headline && style === "top" ? 168 : 24;
  const mid = (top + H - 60) / 2;
  // Words at the bottom left (a block headline or a quote) want the subject on the right.
  const wordsLeft = t.pictures.length === 1 && Boolean(t.quote || (headline && style === "block"));
  const props = { kicker: t.kicker ?? "", headline, accent: t.accent ?? "", style, panels: [], ground: false, receipt: null, cards: [], versus: null, stamp: null, strike: null, arrow: null, number: null, chart: null, quote: null, heat: Boolean(t.heat) };
  const image = (p, box, want, radius) => {
    const bg = bgOf(p);
    return { src: bg.file, width: bg.width, height: bg.height, ...placement(bg, box, want, p.subject, radius) };
  };
  // Each picture's or card's spot on the frame, for the marks that go on one.
  const targets = {};
  const onPicture = (img) => ({ at: img.at, r: img.circle ? Math.max(...img.circle) * img.scale : 190, img });
  const cardTarget = (c) => ({ at: c.at, r: Math.max(c.w, c.h) / 2, card: c });
  const card = (p, at, w, h, tilt, as) => {
    const bg = bgOf(p);
    const logo = bg.kind === "logo" || bg.kind === "cutout";
    const look = logo && bg.cutout && as === "sticker" ? "sticker" : "card";
    // A person lifted out of a photo stands on the frame's bottom, taller.
    const standing = bg.kind === "cutout" && look === "sticker";
    if (standing) h = Math.max(h, H - Math.max(top, 40) + 10);
    // A sticker is the mark's own shape, as big as its box allows, blown up at
    // most 1.8 times its pixels.
    if (look === "sticker") {
      const k = Math.min(w / bg.width, h / bg.height, 1.8);
      [w, h] = [Math.round(bg.width * k), Math.round(bg.height * k)];
    }
    // A photo on a card fills it, cropped around its subject.
    const position = `${Math.round((p.subject?.x ?? 0.5) * 100)}% ${Math.round((p.subject?.y ?? 0.5) * 100)}%`;
    if (standing) at = [at[0], H - h / 2 + 12];
    return { image: { src: bg.file, width: bg.width, height: bg.height, position }, at, w, h, tilt: look === "sticker" ? 0 : tilt, look, fill: !logo, light: logo && bg.light && look === "card", glow: false, bottom: standing };
  };

  const [a, b] = t.pictures;
  let open = "right";
  // A card with a stamp on it shrinks and rises, so the stamp crosses its bottom
  // edge and the face above stays clear.
  const room = (on, k = 0.76) => (t.stamp?.on === on ? { k, lift: 46 } : { k: 1, lift: 0 });
  // The mark beside the subject: a logo, or a cut-out.
  const beside = t.logo ? { file: t.logo.file } : t.cutout?.cut ? { file: t.cutout.cut, cut: t.cutout.cut } : null;
  if (t.pictures.length === 2 && t.versus) {
    if (isLogo(a)) {
      props.ground = true;
      const c = card(a, [W * 0.25, mid], 460, Math.min(440, H - top - 60), 0, "sticker");
      props.cards.push({ ...c, glow: true });
      targets.first = cardTarget(c);
    } else {
      const img = image(a, [0, 0, W, H], [W * 0.27, mid + 10]);
      props.panels.push({ clip: "full", image: img, label: null });
      targets.first = onPicture(img);
    }
    // A logo cut out faces the first side at the same size; a photo goes on a card.
    const r2 = room("second", 0.88);
    const second = isLogo(b)
      ? card(b, [W * 0.77, mid - r2.lift], 460 * r2.k, Math.min(440, H - top - 60) * r2.k, 4, "sticker")
      : card(b, [W * 0.76, mid - r2.lift], 470 * r2.k, Math.min(390, H - top - 90) * r2.k, 4, "card");
    if (props.ground && second.look === "sticker") second.glow = true;
    props.cards.push(second);
    targets.second = cardTarget(second);
    props.versus = { at: [W * 0.535, mid + 20] };
  } else if (t.pictures.length === 2) {
    const half = W / 2 + LEAN / 2;
    const left = image(a, [0, 0, half, H], [W * 0.25, H * 0.45], 120);
    const right = image(b, [W - half, 0, half, H], [W * 0.75, H * 0.45], 120);
    props.panels.push(
      { clip: "left", image: left, label: a.label && { ...a.label, at: [W * 0.25, 470], width: 520 } },
      { clip: "right", image: right, label: b.label && { ...b.label, at: [W * 0.74, 470], width: 500 } },
    );
    targets.first = onPicture(left);
    targets.second = onPicture(right);
  } else {
    const callout = Boolean(a.label || t.receipt || beside || t.chart || t.number);
    const subjectLeft = wordsLeft ? false : (a.subject?.x ?? 0.5) <= 0.5 || ["aerial", "change"].includes(bgOf(a).kind);
    open = subjectLeft ? "right" : "left";
    const calloutX = subjectLeft ? W * 0.74 : W * 0.26;
    const want = [callout || wordsLeft ? (subjectLeft ? W * 0.32 : W * 0.68) : W * 0.5, wordsLeft ? H * 0.45 : H * 0.58];
    // No headline, a big number and the subject lifted out of its photo: the number
    // takes the top, huge, and the subject stands big below it, running off the
    // bottom edge, on the dark ground. A logo with no background of its own sits
    // whole in the room below the number instead.
    const hero = style === "none" && t.number && !beside && !t.receipt && !t.chart && (bgOf(a)?.kind === "cutout" || (bgOf(a)?.kind === "logo" && bgOf(a).cutout));
    if (hero) {
      props.ground = "night";
      if (props.heat) props.heat = "corners";
      if (t.number.trend !== "none") props.backdrop = { trend: t.number.trend, tone: t.number.tone };
      const bg = bgOf(a);
      const from = 155;
      const logo = bg.kind === "logo";
      const k = Math.min((logo ? 900 : 1000) / bg.width, (logo ? 240 : H * 0.97) / bg.height, 1.8);
      const [w, h] = [Math.round(bg.width * k), Math.round(bg.height * k)];
      const at = logo ? [W / 2, t.stamp ? 408 : 490] : [W / 2, Math.max(from + h / 2, H - h / 2 + 12)];
      const c = { image: { src: bg.file, width: bg.width, height: bg.height, position: "50% 50%" }, at, w, h, tilt: 0, look: "sticker", fill: false, light: false, glow: false, bottom: !logo };
      props.cards.push(c);
      targets.first = cardTarget(c);
      props.number = { ...t.number, at: [W / 2, 150], width: 1100, smallSize: 62 };
    } else if (isLogo(a)) {
      props.ground = true;
      const c = card(a, [want[0], Math.max(mid, want[1] - 20)], 520, Math.min(470, H - top - 60), 0, "sticker");
      props.cards.push({ ...c, glow: true });
      targets.first = cardTarget(c);
    } else {
      const img = image(a, [0, 0, W, H], want);
      props.panels.push({ clip: "full", image: img, label: a.label && !t.receipt ? { ...a.label, at: [calloutX, 340], width: 520 } : null });
      targets.first = onPicture(img);
    }
    props.receipt = t.receipt && { ...t.receipt, at: [calloutX, 440] };
    if (beside) {
      const r = t.cutout ? room("none") : room("logo");
      const c = card(beside, [calloutX, mid + 10 - r.lift], 500 * r.k, Math.min(440, H - top - 80) * r.k, 4, "sticker");
      props.cards.push(c);
      targets.logo = cardTarget(c);
    }
    if (t.number && !hero) props.number = { ...t.number, at: [calloutX, mid], width: 600 };
    if (t.chart) {
      const c = charts.find((x) => x.n === t.chart.chart);
      const box = subjectLeft ? [W * 0.5, top, W * 0.5 - 34, H - top - 110] : [34, top, W * 0.5 - 34, H - top - 110];
      props.chart = { kind: c.kind, points: c.points, highlight: clamp(t.chart.point - 1, 0, c.points.length - 1), tone: t.chart.tone, box, first: c.points[0].label, last: c.points.at(-1).label };
    }
  }
  if (t.quote) props.quote = { words: t.quote.words, who: t.quote.who };

  // Marks on a picture or a card.
  if (t.strike && targets[t.strike.on]) {
    const g = targets[t.strike.on];
    props.strike = { shape: t.strike.shape, at: g.at, r: clamp(g.r * 1.02, 140, 290) };
  }
  if (t.stamp && targets[t.stamp.on]) {
    const g = targets[t.stamp.on];
    const width = clamp(g.r * 2.1, 390, 520);
    // On a card, across its bottom edge, so the face above stays clear.
    // A wordmark is thinner than the stamp, which would cover the name it's about
    // (Ticketmaster, 2026-12-15): there it goes just under it.
    const thin = g.card && !g.card.bottom && g.card.h < 160;
    const below = g.card ? (g.card.bottom ? g.card.h * 0.12 : g.card.h * 0.5 + (thin ? 112 : 34)) : g.r * 0.55;
    let at = [clamp(g.at[0], width / 2 + 24, W - width / 2 - 24), clamp(g.at[1] + below, top + 70, H - 90)];
    // Clear of the video's length in the corner.
    if (at[0] + width / 2 > LENGTH_BADGE[0] && at[1] + 70 > LENGTH_BADGE[1]) at = [at[0], LENGTH_BADGE[1] - 80];
    props.stamp = { word: t.stamp.word, at, width, tilt: -10 };
  }
  if (t.arrow && targets[t.arrow.on]) {
    const g = targets[t.arrow.on];
    let to = g.at;
    if (g.img && !g.img.circle) {
      const { at, focus, scale } = g.img;
      to = [at[0] + (t.arrow.x * g.img.width - focus[0]) * scale, at[1] + (t.arrow.y * g.img.height - focus[1]) * scale];
    } else if (g.card) {
      // The arrow stops at the card's edge, facing it.
      to = [g.at[0] + (g.at[0] > W / 2 ? -1 : 1) * g.card.w * 0.5, g.at[1]];
    }
    to = [clamp(to[0], 40, W - 40), clamp(to[1], top + 20, H - 40)];
    // The tail starts across from what it points at, clear of the words, the
    // headline and the corner YouTube covers.
    const away = to[0] > W / 2 ? -1 : 1;
    const spot = ([x, y]) => [clamp(x, 170, W - 170), clamp(y, top + 70, H - 90)];
    const clear = ([x, y]) =>
      !(wordsLeft && x < 820 && y > H - 330) && !(x > LENGTH_BADGE[0] - 140 && y > LENGTH_BADGE[1] - 70) && Math.hypot(x - to[0], y - to[1]) > 220;
    const tries = [
      [to[0] + away * 330, to[1] + 150],
      [to[0] + away * 340, to[1]],
      [to[0] + away * 330, to[1] - 150],
      [to[0] - away * 330, to[1] + 150],
      [to[0], to[1] + 260],
    ].map(spot);
    props.arrow = { from: tries.find(clear) ?? tries[0], to, words: t.arrow.words ?? "" };
  }
  props.open = open;
  return props;
}

// What a laid-out thumbnail covers, as [x, y, w, h] boxes, roughly: the marks
// that must stay clear of the video's length in the corner.
export function boxes(props) {
  const out = [];
  if (props.stamp) out.push({ what: "stamp", box: [props.stamp.at[0] - props.stamp.width / 2, props.stamp.at[1] - 80, props.stamp.width, 160] });
  if (props.number) out.push({ what: "number", box: [props.number.at[0] - props.number.width / 2, props.number.at[1] - 130, props.number.width, 260] });
  if (props.chart) out.push({ what: "chart", box: props.chart.box });
  // A cut-out standing on the bottom may pass under the length badge: it's a picture, not words.
  for (const c of props.cards) if (!c.bottom) out.push({ what: "card", box: [c.at[0] - c.w / 2, c.at[1] - c.h / 2, c.w, c.h] });
  return out;
}
