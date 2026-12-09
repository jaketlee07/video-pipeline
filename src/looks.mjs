// Looks: what a video wears (palette, type, how photos, labels and numbers are
// styled, and how it cuts), kept as data in looks/<id>.json so a look can be
// added or changed without touching the renderer. The channel's standing look is
// "desk". A video's direction picks one (src/direction.mjs); src/render.mjs passes
// it to the renderer, where remotion/theme.js applies it to every scene.
//
// The brand (brand.json) is what every look keeps: the type, the capitals, light
// text on a dark ground, the amber. A look may only tint the colours the brand
// lists (looksMayChange), so the looks stay one channel.
//
// Each cut gets a reason, and the look says how it cuts for each:
//   part    the story moves to a new part
//   time    the narration jumps five years or more
//   place   a new place, or a map before the shot
//   reveal  to a number or words on screen
//   next    the next picture in the same thread
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const LOOKS_DIR = fileURLToPath(new URL("../looks/", import.meta.url));
export const BRAND_FILE = fileURLToPath(new URL("../brand.json", import.meta.url));
export const DEFAULT_LOOK = "desk";
export const REASONS = ["part", "time", "place", "reveal", "next"];
export const TRANSITIONS = ["zoom", "cut", "dissolve", "slide", "wipe", "iris"];
// The transitions that show the picture before underneath can't follow a map
// inside the same scene, so a map before a shot comes in with a zoom or a cut.
const IN_SCENE = new Set(["zoom", "cut"]);

export function lookIds() {
  return readdirSync(LOOKS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5))
    .sort((a, b) => (a === DEFAULT_LOOK ? -1 : b === DEFAULT_LOOK ? 1 : a.localeCompare(b)));
}

export const loadBrand = () => JSON.parse(readFileSync(BRAND_FILE, "utf8"));

// When the name tab is on screen at the top of the opening (remotion/NameTab.jsx),
// in frames: it drops in just after the first frame, lands (with a pop,
// src/sfx.mjs) and goes back up at 4.5 seconds, before the hook asks its question.
export const nameTab = (fps) => ({ in: 3, land: 10, out: Math.round(4.5 * fps) });

// What every video keeps, one line each, for the director.
export const brandKeeps = () => loadBrand().keeps.map((k) => `- ${k}`).join("\n");

export function loadLook(id = DEFAULT_LOOK) {
  const path = join(LOOKS_DIR, `${id}.json`);
  if (!existsSync(path)) throw new Error(`There's no look called "${id}". The looks: ${lookIds().join(", ")}.`);
  const look = JSON.parse(readFileSync(path, "utf8"));
  for (const reason of REASONS) {
    const kind = look.transitions?.[reason];
    if (kind && !TRANSITIONS.includes(kind)) throw new Error(`looks/${id}.json: "${kind}" for ${reason} isn't a transition (${TRANSITIONS.join(", ")}).`);
  }
  const brand = loadBrand();
  if (look.fonts) throw new Error(`looks/${id}.json sets fonts, which are the brand's (brand.json): every look keeps them.`);
  if (look.caps !== undefined) throw new Error(`looks/${id}.json sets caps, which is the brand's (brand.json).`);
  const may = brand.looksMayChange.colors;
  for (const key of Object.keys(look.colors ?? {}))
    if (!may.includes(key)) throw new Error(`looks/${id}.json sets colors.${key}; a look may only tint ${may.join(", ")} (brand.json, looksMayChange).`);
  return look;
}

// The look as the renderer gets it: only what's drawn, none of the descriptions.
export function lookProp(look) {
  const { id, colors, label, tag, ground, layouts, grade, gradeClips } = look;
  return Object.fromEntries(Object.entries({ id, colors, label, tag, ground, layouts, grade, gradeClips }).filter(([, v]) => v !== undefined));
}

// The menu the director picks from: one line a look.
export const lookMenu = () =>
  lookIds()
    .map((id) => loadLook(id))
    .map((l) => `- ${l.id} (${l.name}): for ${l.for}. ${l.about}`)
    .join("\n");

const YEAR = /\b(1[89]\d\d|20\d\d)s?\b/g;
const yearsIn = (text) => [...(text ?? "").matchAll(YEAR)].map((m) => Number(m[1]));

/**
 * The reason for each cut, as a Map from scene id. `scenes` is the render's list
 * (id, kind, cut, lead), `planned` the plan's scenes (id, part, narration, place).
 */
export function cutReasons(scenes, planned) {
  const plan = new Map(planned.map((s) => [s.id, s]));
  const reasons = new Map();
  let part = null;
  let year = null;
  let place = null;
  for (const scene of scenes) {
    const p = plan.get(scene.id) ?? {};
    const years = yearsIn(p.narration);
    if (scene.cut) {
      let reason = "next";
      if (part != null && p.part && p.part !== part) reason = "part";
      else if (years.length && year != null && Math.abs(years[0] - year) >= 5) reason = "time";
      else if (scene.lead || (p.place && place && p.place !== place)) reason = "place";
      else if (scene.kind === "number" || scene.kind === "title") reason = "reveal";
      reasons.set(scene.id, reason);
    }
    if (p.part) part = p.part;
    if (years.length) year = years.at(-1);
    if (p.place) place = p.place;
  }
  return reasons;
}

// Sets `transition` on each cut (and on a map before a shot) from the look.
// Returns how many cuts went each way, for the log.
export function applyTransitions(look, scenes, planned) {
  const reasons = cutReasons(scenes, planned);
  const counts = {};
  for (const scene of scenes) {
    if (scene.lead) scene.lead.transition = IN_SCENE.has(look.transitions?.place ?? "zoom") ? look.transitions?.place ?? "zoom" : "cut";
    const reason = reasons.get(scene.id);
    if (!reason) continue;
    const kind = look.transitions?.[reason] ?? "zoom";
    scene.transition = kind;
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return counts;
}
