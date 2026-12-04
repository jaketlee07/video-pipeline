// Beats: the small things that come up over a shot as the narrator speaks, so
// something new is on screen every two or three seconds. Called by
// src/render.mjs once the shots are known:
//   - tag: a number the narrator says, big over the picture as it's said, counting up
//   - label: what a photo shows, named at the top left
//   - logo: a company's logo or a city's seal sliding in as it's named
// Claude picks them (src/prompts/beats.md, about $0.20). Every one is checked
// against the narration: a tag's number must be said in its shot, a cue must be
// words the narrator really says, and a label goes only on a photo whose source
// title names it. A tag over a map never covers a name drawn on it (a pin, an
// area, a nearby city): it moves to the top of the frame, or is left out. Kept in
// media/<slug>/beats.json and planned again only when the shots or the narration
// change (or with npm run render -- <video> --beats).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, prompt } from "./claude.mjs";
import { directionFor } from "./direction.mjs";
import { prepareLogos } from "./logos.mjs";
import { clock } from "./parts.mjs";
import { groundNames, overlaps, tagBox, W } from "../remotion/screen.js";

const Plan = z.object({
  beats: z.array(
    z.object({
      shot: z.number().int(),
      kind: z.enum(["tag", "label", "logo"]),
      text: z.string().nullable().describe("tag: the number as shown; label: the name; logo: null"),
      note: z.string().nullable().describe("tag: what it counts; label: the town and state, or null; logo: null"),
      brand: z.string().nullable().describe("logo: the English Wikipedia article title; otherwise null"),
      cue: z.string().nullable().describe("tag and logo: two to four words copied exactly from the shot's narration; label: null"),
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
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100, thousand: 1000,
  double: 2, doubled: 2, twice: 2, triple: 3, tripled: 3, quadruple: 4, quadrupled: 4, half: 0.5,
};

// Words that can stand for nothing ("$0" for "won't see a single dollar") or one.
const ZERO_WORDS = new Set(["zero", "nothing", "none", "no", "not", "never", "single"]);
const ONE_WORDS = new Set(["one", "a", "an", "single", "once", "only"]);

// When the narrator says that number, at any scale ("12.7" in "12.7 million"),
// or in words; null if it isn't said.
export function numberAt(said, value) {
  if (value === 0) return said.find((w) => ZERO_WORDS.has(w.word))?.at ?? null;
  if (value === 1) return said.find((w) => ONE_WORDS.has(w.word))?.at ?? null;
  for (const w of said) {
    const n = /\d/.test(w.text) ? Number(w.text.replace(/^[^\d]+|[^\d]+$/g, "").replace(/,/g, "")) : (SPELLED[w.word] ?? SPELLED[w.word.replace(/fold$/, "")]);
    if (!Number.isFinite(n) || n === 0) continue;
    if ([1, 1e3, 1e6, 1e9].some((k) => Math.abs(Math.abs(value) / k - n) <= 0.005 * n)) return w.at;
  }
  return null;
}

// A year on its own ("AROUND 2021") isn't worth a tag.
const isYear = (text, value) => Number.isInteger(value) && value >= 1900 && value <= 2100 && !/[$%,]/.test(text) && (text.match(/\d+/g) ?? []).length === 1;

// The map or aerial a shot draws names on (pins, areas, nearby cities), or null.
const groundOf = (scene) => scene.map?.sat ?? (scene.kind === "footage" && scene.media?.kind === "aerial" && !scene.media.earth ? scene.media : null);

/**
 * Where a tag can sit over a shot without covering a name drawn on its map:
 * { place: "bottom" }, { place: "top" }, or { place: null, covers } with the name
 * it would cover in both. `tag` has `at` and `until` in seconds from the shot's
 * start; `shot` its map or aerial (`ground`), its length in frames, whether it's
 * a flyover (`high`) and what sits in the top corners already (a place's name or
 * a label at the top left, a logo at the top right).
 */
export function tagPlace(tag, { ground, frames, high = false, topLeft = false, topRight = false }) {
  if (!ground) return { place: "bottom" };
  // The camera keeps moving, so check a few moments while the tag is up.
  const names = [0, 0.25, 0.5, 0.75, 1].flatMap((k) => {
    const seconds = tag.at + (tag.until - tag.at) * k;
    return groundNames(ground, Math.min(1, (seconds * FPS) / Math.max(1, frames - 1)), frames);
  });
  const covered = (box) => names.find((n) => overlaps(box, n));
  const bottom = covered(tagBox(tag, "bottom", high));
  if (!bottom) return { place: "bottom" };
  const top = tagBox(tag, "top");
  const corners = [...(topLeft ? [{ x0: 40, y0: 40, x1: 820, y1: 190, text: "the name at the top left" }] : []), ...(topRight ? [{ x0: W - 480, y0: 40, x1: W - 40, y1: 240, text: "the logo" }] : [])];
  if (!covered(top) && !corners.some((c) => overlaps(top, c))) return { place: "top" };
  return { place: null, covers: bottom.text };
}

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
  // A shot held on from the scene before was labeled there already.
  if (scene.held) return { what: `the previous shot, held on (${pick?.source === "Pixabay" || !pick ? "stock footage" : `"${(pick.title ?? "").replace(/^File:/, "")}"`})`, labelable: false };
  if (m.earth) return { what: `a 3D flyover of ${[m.label, m.sublabel].filter(Boolean).join(", ")} (it names the place on screen already)`, labelable: false };
  if (m.kind === "aerial") return { what: `an aerial zoom onto ${[m.label, m.sublabel].filter(Boolean).join(", ")} (it names the place on screen already)`, labelable: false };
  if (m.kind === "change") return { what: `${[m.label, m.sublabel].filter(Boolean).join(", ")} from above in ${m.before.year} and then ${m.after.year} (it names the place on screen already)`, labelable: false };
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
export async function planBeats({ video, dir, plan, timing, scenes, pickOf, force = false }) {
  const times = new Map(timing.scenes.map((s) => [s.id, s]));
  const planned = new Map(plan.scenes.map((s) => [s.id, s]));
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
      return { id: s.id, start, end, part: p.part, narration: p.narration, line: s.line, ground, frames: s.frames, high: Boolean(s.media?.earth), placeLabel, ...describe(s, pickOf(s.id)) };
    });
  if (!shots.length) return new Map();

  const listing = shots
    .map((s) => {
      const line = s.line ? ` Its key line "${s.line.text}" comes in partway, so tags go before it.` : "";
      return `[${s.id}] ${clock(s.start)}-${clock(s.end)} (${s.part === hook ? "Hook" : s.part}) ${s.what}.${line}\n${s.narration}`;
    })
    .join("\n\n");
  // Planned again when the shots, the narration, the direction or the instructions change.
  const direction = directionFor(video.slug, "beats");
  const input = createHash("sha1").update(`${video.title}\n${listing}\n${prompt("beats", { title: "", shots: "", direction }, { lessons: false })}`).digest("hex");
  const path = join(dir, "beats.json");
  const before = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;

  let raw;
  if (before?.input === input && !force) {
    raw = before.raw;
  } else {
    console.log(`Planning the beats over ${shots.length} shots...`);
    const reply = await ask({
      label: "beats",
      effort: "medium",
      maxTokens: 16000,
      system: prompt("channel"),
      user: prompt("beats", { title: video.title, shots: listing, direction }),
      format: betaZodOutputFormat(Plan),
    });
    raw = Plan.parse(JSON.parse(reply)).beats;
  }

  // Check each against the narration and time it.
  const byShot = new Map(shots.map((s) => [s.id, s]));
  const kept = [];
  const dropped = [];
  for (const b of raw) {
    const shot = byShot.get(b.shot);
    const drop = (why) => dropped.push(`${b.kind} "${b.text ?? b.brand}" in scene ${b.shot}: ${why}`);
    if (!shot) {
      drop("not one of the shots");
      continue;
    }
    const said = spokenIn(timing.words, shot.start, shot.end);
    if (b.kind !== "tag" && shot.tagsOnly) {
      drop("a page or document takes numbers only");
      continue;
    }
    if (b.kind === "tag") {
      if (!b.text?.trim()) {
        drop("no text");
        continue;
      }
      const value = numberIn(b.text);
      if (isYear(b.text, value)) {
        drop("a year on its own");
        continue;
      }
      const when = value != null ? numberAt(said, value) : null;
      if (value != null && when == null) {
        drop("its number isn't said in the shot");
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
      kept.push({ shot: shot.id, kind: "logo", brand, at: Math.max(0.3, at - 0.1) });
    }
  }

  // Logos and seals (src/logos.mjs, the same lookup as the flow diagrams').
  const brands = [...new Set(kept.filter((b) => b.kind === "logo").map((b) => b.brand))];
  const logos = brands.length ? await prepareLogos(dir, [{ flow: { parties: brands.map((brand) => ({ brand, label: brand.replace(/\s*\(.*\)$/, "") })) } }], before?.logos ?? []) : [];
  const logoOf = new Map(logos.filter((l) => l.file).map((l) => [l.brand, l]));

  // Per shot: in order, tags apart, before any key line, and not too many.
  const result = new Map();
  for (const shot of shots) {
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
    const out = [];
    for (const b of list) {
      const lastTag = out.findLast((x) => x.kind === "tag");
      if (b.kind === "tag" && (b.at > lineAt - 0.4 || (lastTag && b.at - lastTag.at < TAG_GAP) || b.at > length - 0.8)) {
        dropped.push(`tag "${b.text}" in scene ${shot.id}: too close to another beat or the end`);
        continue;
      }
      if (out.length >= MAX_PER_SHOT) {
        dropped.push(`${b.kind} "${b.text ?? b.brand}" in scene ${shot.id}: the shot has ${MAX_PER_SHOT} already`);
        continue;
      }
      out.push(b);
    }
    // Each tag stays up until the next one, or the key line, comes in.
    for (const [i, b] of out.entries()) {
      const next = out.slice(i + 1).find((x) => x.kind === "tag");
      b.until = b.kind === "tag" ? Math.min(next ? next.at - 0.15 : length, b.at + TAG_SECONDS, lineAt - 0.1, length) : length;
      if (b.kind === "logo") {
        const l = logoOf.get(b.brand);
        b.logo = { src: l.file, width: l.width, height: l.height, light: Boolean(l.light) };
      }
    }
    // Never over a name on the map: at the top instead, or left out.
    const corners = { topLeft: shot.placeLabel || out.some((x) => x.kind === "label"), topRight: out.some((x) => x.kind === "logo") };
    for (const b of out.filter((x) => x.kind === "tag")) {
      const where = tagPlace(b, { ...shot, ...corners });
      if (where.place === "top") b.place = "top";
      if (where.place) continue;
      dropped.push(`tag "${b.text}" in scene ${shot.id}: it would cover "${where.covers}" on the map, and the top is taken`);
      out.splice(out.indexOf(b), 1);
    }
    if (out.length) result.set(shot.id, out);
  }

  writeFileSync(path, `${JSON.stringify({ title: video.title, input, plannedAt: before?.input === input && !force ? before.plannedAt : new Date().toISOString(), raw, beats: [...result.values()].flat(), dropped, logos }, null, 2)}\n`);
  const all = [...result.values()].flat();
  const count = (k) => all.filter((b) => b.kind === k).length;
  console.log(`  Beats: ${count("tag")} numbers, ${count("label")} labels, ${count("logo")} logos over ${result.size} of ${shots.length} shots${dropped.length ? ` (${dropped.length} left out, listed in beats.json)` : ""}`);
  return result;
}

// The logos the beats show, for the description's credits (src/credits.mjs).
export function beatLogos(dir) {
  const path = join(dir, "beats.json");
  if (!existsSync(path)) return [];
  const { beats = [], logos = [] } = JSON.parse(readFileSync(path, "utf8"));
  return beats.filter((b) => b.kind === "logo").map((b) => ({ scene: b.shot, logo: logos.find((l) => l.brand === b.brand) })).filter((x) => x.logo?.file);
}
