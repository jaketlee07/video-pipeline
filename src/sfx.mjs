// Sound effects: a small kit made once with ElevenLabs (assets/sfx/), and where
// they go in a video: a sound on a cut that moves, by how it moves (src/looks.mjs:
// a whoosh on a push, a glide on a slide, a swish on a wipe, an iris click), a pop
// as a number, name or quote comes up (in a look whose tags are stamped, a stamp's
// thump; printed on a receipt, the printer; a label typed on a paper strip, keys),
// ticks while a number counts, a swish as a card or an arrow slides in, a pen as
// something gets circled, a rumble as a building rises or sinks in 3D and a
// shimmer as one never built appears; and a pop as the name tab lands at the top
// of the opening, which nothing else sounds over.
// src/render.mjs places them; they sit well under the narration.
//
//   npm run sfx               make the sounds that aren't in assets/sfx/ yet
//                             (about 20 ElevenLabs credits a second of sound)
//   npm run sfx -- --again=pop-2   make one again (the old one moves to earlier/)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { steppedLine } from "../remotion/chartTimes.js";
import { wipeTimes } from "../remotion/wipeTimes.js";
import { soundEffect } from "./elevenlabs.mjs";
import { keepEarlier } from "./paths.mjs";

export const SFX_DIR = fileURLToPath(new URL("../assets/sfx/", import.meta.url));

// Each sound, what it's made from, and how long it is. Sounds heard often come
// in a few versions, taken in turn, so they don't repeat exactly.
const WHOOSH = "a quick soft whoosh for a video cut, airy and clean, low swoosh, no reverb tail";
const POP = "a soft subtle pop for text appearing on screen in a documentary motion graphic, clean, short, warm";
const SWISH = "a light swish of a paper card sliding quickly into place, short and clean";
const PEN = "a felt-tip marker quickly drawing a circle on paper, close up, short";
const RISE = "a short soft airy swell as a title appears, subtle, clean, no music";
const TICK = "a short run of soft digital ticks, like a counter rolling up quickly, clean and quiet";
const SLIDE = "a smooth soft glide of a photo print sliding across a wooden table, short, clean, no impact";
export const KIT = {
  "whoosh-1": { text: WHOOSH, seconds: 0.6 },
  "whoosh-2": { text: WHOOSH, seconds: 0.6 },
  "whoosh-3": { text: WHOOSH, seconds: 0.7 },
  "pop-1": { text: POP, seconds: 0.5 },
  "pop-2": { text: POP, seconds: 0.5 },
  "pop-3": { text: POP, seconds: 0.5 },
  tick: { text: TICK, seconds: 0.7 },
  "tick-2": { text: TICK, seconds: 0.7 },
  swish: { text: SWISH, seconds: 0.5 },
  "swish-2": { text: SWISH, seconds: 0.5 },
  "swish-3": { text: SWISH, seconds: 0.6 },
  rise: { text: RISE, seconds: 0.9 },
  "rise-2": { text: RISE, seconds: 0.9 },
  pen: { text: PEN, seconds: 0.8 },
  "pen-2": { text: PEN, seconds: 0.8 },
  "slide-1": { text: SLIDE, seconds: 0.7 },
  "slide-2": { text: SLIDE, seconds: 0.7 },
  shutter: { text: "a soft mechanical camera iris closing and opening, a quiet click and whirr, short and clean", seconds: 0.6 },
  stamp: { text: "a single rubber stamp thumped firmly onto paper on a wooden desk, short, dry, close up", seconds: 0.5 },
  receipt: { text: "a short burst of a small receipt printer printing, then a soft paper tear, quiet, close up", seconds: 1.0 },
  typed: { text: "four quick soft typewriter key strikes, close up, dry and quiet", seconds: 0.6 },
  "build-rise": { text: "a deep soft rumble swelling up as a large building rises out of the ground, low and smooth, no impact, subtle", seconds: 2.2 },
  "build-sink": { text: "a deep soft rumble as a large building sinks down into the ground, low, settling gently at the end, subtle", seconds: 2.2 },
  "build-ghost": { text: "a soft glassy shimmer swelling up, airy and light, like a see-through outline appearing, subtle, no music", seconds: 1.6 },
};
// Every sound is levelled to this peak when it's made, so the volumes below
// mean the same thing for each.
const PEAK_DB = -3;

// How loud each kind of moment is, as a share of full level. The narration
// peaks near full level, so these sit well under it.
export const VOLUME = { whoosh: 0.16, pop: 0.22, tick: 0.12, swish: 0.18, rise: 0.16, pen: 0.2, slide: 0.16, shutter: 0.16, stamp: 0.24, receipt: 0.18, typed: 0.18, "build-rise": 0.24, "build-sink": 0.24, "build-ghost": 0.2 };
// The sound a cut makes, by how it comes in (remotion/LongForm.jsx, from the look):
// a whoosh on a zoom, a glide on a slide, a swish on a wipe, the iris's click; a
// straight cut and a dissolve are silent.
const CUT_SOUND = { zoom: "whoosh", slide: "slide", wipe: "swish", iris: "shutter", dissolve: null, cut: null };
// Two sounds closer together than this would blur, so the later one is dropped.
const MIN_GAP_SECONDS = 0.3;

const versions = (name) => Object.keys(KIT).filter((k) => k === name || k.startsWith(`${name}-`));
export const kitReady = () => Object.keys(KIT).every((name) => existsSync(join(SFX_DIR, `${name}.mp3`)));

// When an aerial zoom draws its circle, as a share of the scene (remotion/screen.js, markTimes).
const zoomCircleAt = (media) => (media.move === "map" ? 0.12 : (media.move ?? "in") === "in" ? 0.62 : 0.04);

/**
 * The sound effects for a render's scenes (render.mjs's list, with `from` and
 * `frames`, `cut`, `beats`, `line`, `flow`, `chart` and so on), as
 * [{ sound, from, frames, volume }] in frames. `silent` holds the ids of scenes in
 * a part the direction keeps silent (music mood "none"): there only the
 * signature moves sound, a before-and-after's wipe and a circle being drawn.
 * `tab` is the name tab (src/looks.mjs, nameTab): a pop as it lands. `look` is the
 * look's styles (its `tag`, `label` and `layouts`), which give its tags and labels
 * their own sound.
 */
export function sfxEvents(scenes, fps, clips = [], { silent = new Set(), tab = null, look = {} } = {}) {
  // A number tag's sound, a label's, and a number scene's as its number lands.
  const tagSound = { stamp: "stamp", receipt: "receipt" }[look.tag] ?? "pop";
  const labelSound = look.label === "typed" ? "typed" : "pop";
  const numberSound = look.layouts?.number === "receipt" ? "receipt" : "pop";
  const events = [];
  const add = (name, frame, volume = VOLUME[name], brand = false) => {
    if (frame == null || !Number.isFinite(frame)) return;
    events.push({ name, from: Math.max(0, Math.round(frame)), volume, brand });
  };
  if (tab) add("pop", tab.land, VOLUME.pop, true);
  // Where a meeting clip ends: the speaker's last words get a quiet beat, not a
  // whoosh, so the cut to the next picture there is silent (the owner, Dec 5, 2026:
  // the whoosh made the end of a clip feel rushed, as if it cut the speaker off).
  const clipEnds = clips.map((c) => c.from + c.frames);
  const afterClip = (frame) => clipEnds.some((end) => Math.abs(frame - end) <= 3);
  for (const [i, s] of scenes.entries()) {
    if (s.kind === "end") continue;
    const at = (f) => s.from + f;
    // A circle drawn on an aerial gets the pen as it goes round; a before-and-after's
    // wipe gets a whoosh as the line starts across. Either may land in the next
    // scene, when that one holds the shot (render.mjs, continueShot), but never
    // over a different picture.
    const media = s.kind === "footage" ? s.media : null;
    const holds = (f) => f < s.frames || (scenes[i + 1]?.media?.kind === media?.kind && scenes[i + 1]?.media?.intro === false && f < s.frames + scenes[i + 1].frames);
    if (media?.kind === "change" && media.intro !== false && media.wipeAt != null) {
      // In 3D (remotion/scenes/Build.jsx), the building's own sound as it moves.
      if (holds(media.wipeAt)) media.build ? add(`build-${media.build}`, at(media.wipeAt)) : add("whoosh", at(media.wipeAt), VOLUME.whoosh * 0.8);
      const circleAt = media.wipeAt + 1.9 * fps;
      if (media.circle && holds(circleAt)) add("pen", at(circleAt));
    }
    if (media?.kind === "aerial" && media.intro !== false && media.circle && media.box && !media.outline?.length) add("pen", at(zoomCircleAt(media) * s.frames));
    // A silent part keeps only those.
    if (silent.has(s.id)) continue;
    // A cut to a new picture, just ahead of it.
    const cutSound = s.cut ? CUT_SOUND[s.transition ?? "zoom"] : null;
    if (cutSound && s.from > 0 && !afterClip(s.from)) add(cutSound, s.from - 3);
    // A map before the scene's own shot (render.mjs, `lead`): the odd one out
    // singled out, then the cut into the shot.
    if (s.lead) {
      if (s.lead.map.oneAt != null) add("pop", at(s.lead.map.oneAt));
      const leadSound = CUT_SOUND[s.lead.transition ?? "zoom"];
      if (leadSound) add(leadSound, at(s.lead.frames - 3));
    }
    // Words over a shot, a number card, and a key line partway through.
    if (s.kind === "title" && s.title?.style !== "question") add("rise", at(4));
    if (s.kind === "number") {
      add("tick", at(2));
      add(numberSound, at(1.4 * fps), VOLUME[numberSound] * 0.8);
    }
    if (s.line) add("rise", at(s.line.at));
    for (const b of s.beats ?? []) {
      if (b.kind === "tag") {
        add(tagSound, at(b.at));
        const numbers = b.text.match(/\d[\d,]*(\.\d+)?/g) ?? [];
        // Ticks under a number that counts up (one number, 10 or more; Beats.jsx).
        if (numbers.length === 1 && Number(numbers[0].replace(/,/g, "")) >= 10) add("tick", at(b.at + 2));
      } else if (b.kind === "label") add(labelSound, at(b.at), VOLUME[labelSound] * 0.7);
      else if (b.kind === "logo") add("swish", at(b.at));
    }
    // Each arrow of a flow diagram, as remotion/scenes/Flow.jsx draws it.
    if (s.kind === "flow") {
      const START = 18;
      const step = Math.max(1.2 * fps, Math.min(3 * fps, (s.frames - START - 1.5 * fps) / s.flow.moves.length));
      s.flow.moves.forEach((m, i) => add("swish", at(m.at == null ? START + i * step : Math.max(START, Math.round((m.at - 0.2) * fps)))));
    }
    // Bars growing as their numbers are said, then the circle (Chart.jsx).
    if (s.kind === "chart") {
      const points = s.chart.points;
      if (s.chart.kind === "bar") {
        // All the bars draw at the start; each lights up as its number is said.
        const growFrom = (i) => 6 + i * 5;
        const growFor = () => 22;
        add("swish", at(6), VOLUME.swish * 0.8);
        points.forEach((p, i) => p.at != null && add("pop", at(Math.max(growFrom(i) + growFor(i), Math.round((p.at - 0.15) * fps))), VOLUME.pop * 0.7));
        const c = s.chart.circled;
        add("pen", at(Math.max(growFrom(c) + growFor(c), s.chart.circleAt == null ? 0 : Math.round(s.chart.circleAt * fps))));
      } else if (s.chart.steps) {
        // A line drawn in steps (remotion/chartTimes.js): a pop as it reaches each
        // value said, and as its marker comes in, then the pen round the last one.
        const t = steppedLine(s.chart, fps);
        if (!s.chart.still) add("rise", at(10));
        points.forEach((p, i) => p.at != null && t.reach[i] !== Infinity && add("pop", at(t.reach[i]), VOLUME.pop * 0.7));
        if (t.markerFrame) add("pop", at(t.markerFrame), VOLUME.pop * 0.7);
        add("pen", at(t.circleFrame));
      } else {
        add("rise", at(10));
        add("pen", at(Math.max(12 + 1.6 * fps, s.chart.circleAt == null ? 0 : Math.round(s.chart.circleAt * fps))));
      }
    }
    // Places side by side, each panel as it's named (Compare.jsx).
    if (s.kind === "compare") {
      const step = Math.min(1.2 * fps, s.frames / (s.panels.length + 1));
      s.panels.forEach((p, i) => add("pop", at(p.at == null ? Math.round(8 + i * step) : Math.max(0, Math.round((p.at - 0.3) * fps)))));
    }
    // A tally map's dots lighting up, then the odd one out (MapScene.jsx).
    if (s.kind === "map" && s.map.style === "tally") {
      if (!s.map.replay) add("tick", at(s.map.countAt ?? 8));
      if (s.map.oneAt != null && !s.map.replay) add("pop", at(s.map.oneAt));
      if (s.map.restAt != null) add("pop", at(s.map.restAt), VOLUME.pop * 0.7);
    }
    // A bar map: a tick as each bar rises (BarMap.jsx times the uncued ones the same way).
    if (s.kind === "map" && s.map.style === "bars") {
      const order = [...s.map.bars].sort((a, b) => a.x - b.x);
      order.forEach((b, i) => add("tick", at(b.at ?? Math.round(1.2 * fps + i * 0.45 * fps))));
    }
    // A lines map's boundaries drawing, then each pin's note ("$0") as it's said.
    if (s.kind === "map" && s.map.style === "lines") {
      add("swish", at(Math.round(0.12 * s.frames)));
      for (const pin of s.map.sat.pins) if (pin.note) add("pop", at(pin.noteAt ?? Math.round(0.35 * s.frames) + 18));
    }
    // A relief map's land rising; a then-and-now map's wipe to today (timed as in ThenNow.jsx).
    if (s.kind === "map" && s.map.style === "relief") add("whoosh", at(0.6 * fps), VOLUME.whoosh * 0.6);
    if (s.kind === "map" && s.map.style === "then") {
      for (const t of wipeTimes(s.map.steps.length, s.map.wipeAt, s.frames, fps)) add("whoosh", at(t));
    }
    // A fire insurance map: the push in from the whole sheet, then the pen round the spot (Sanborn.jsx).
    if (s.kind === "map" && s.map.style === "sanborn") {
      add("whoosh", at(0.6 * fps), VOLUME.whoosh * 0.6);
      add("pen", at(Math.round(s.frames * 0.6)));
    }
    // Photos edited together (Photos.jsx): a print landing or a panel wiping in
    // gets a paper swish, a cut to the next full-screen photo a whoosh.
    if (s.kind === "photos") {
      for (const [i, shot] of s.photos.shots.entries()) {
        if (i === 0 && s.photos.layout !== "prints" && s.photos.layout !== "person") continue;
        add(s.photos.layout === "sequence" ? "whoosh" : "swish", at(Math.max(0, shot.at - 2)), s.photos.layout === "sequence" ? VOLUME.whoosh * 0.8 : VOLUME.swish);
      }
    }
    // A quote highlighted on a document card (Document.jsx).
    // A paper trail's page swings in, and is highlighted once it has landed.
    if (s.kind === "document" && s.document?.trail?.length) add("swish", at(0.4 * fps));
    if (s.kind === "document" && s.document?.highlight) add("pen", at((s.document?.trail?.length ? 1.7 : 0.9) * fps));
  }
  // A clip from a meeting recording (Clip.jsx) comes in with a whoosh and ends
  // without one.
  for (const c of clips) add("whoosh", c.from - 3);
  // The name tab's pop is the channel's own sound, so another sound too close to
  // it (a logo's swish in the first second) gives way.
  const gap = MIN_GAP_SECONDS * fps;
  const brandPops = events.filter((e) => e.brand && e.name !== "tick");
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (!e.brand && e.name !== "tick" && brandPops.some((b) => Math.abs(e.from - b.from) < gap)) events.splice(i, 1);
  }
  // In order, nothing on top of anything else, versions taken in turn.
  events.sort((a, b) => a.from - b.from);
  // One whoosh per edge: a clip ending right where the next scene cuts in gets one, not two.
  for (let i = events.length - 1; i > 0; i--) {
    if (events[i].name === "whoosh" && events.slice(0, i).some((e) => e.name === "whoosh" && events[i].from - e.from < 0.7 * fps)) events.splice(i, 1);
  }
  const out = [];
  const turn = {};
  for (const e of events) {
    // A number's ticks run under its own pop, so only they may overlap.
    const last = out.findLast((x) => !x.sound.startsWith("tick"));
    if (e.name !== "tick" && last && e.from - last.from < MIN_GAP_SECONDS * fps) continue;
    const names = versions(e.name);
    const sound = names[(turn[e.name] = ((turn[e.name] ?? -1) + 1) % names.length)];
    out.push({ sound, from: e.from, frames: Math.ceil(KIT[sound].seconds * fps) + 6, volume: e.volume });
  }
  return out;
}

// The loudest point of a sound file, in dB.
function peakOf(file) {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" });
  const m = run.stderr.match(/max_volume:\s*(-?[\d.]+) dB/);
  return m ? Number(m[1]) : null;
}

async function main() {
  const again = process.argv.find((a) => a.startsWith("--again="))?.split("=")[1];
  if (again && !KIT[again]) throw new Error(`There's no sound called ${again}. The kit: ${Object.keys(KIT).join(", ")}`);
  mkdirSync(SFX_DIR, { recursive: true });
  const logPath = join(SFX_DIR, "kit.json");
  const log = existsSync(logPath) ? JSON.parse(readFileSync(logPath, "utf8")) : {};
  const todo = Object.keys(KIT).filter((name) => name === again || (!again && !existsSync(join(SFX_DIR, `${name}.mp3`))));
  if (!todo.length) {
    console.log(`All ${Object.keys(KIT).length} sounds are in assets/sfx/ already. To make one again: npm run sfx -- --again=<name>`);
    return;
  }
  const seconds = todo.reduce((sum, name) => sum + KIT[name].seconds, 0);
  console.log(`Making ${todo.length} sounds (${seconds.toFixed(1)} s, about ${Math.ceil(seconds * 20)} ElevenLabs credits)...`);
  for (const name of todo) {
    const file = join(SFX_DIR, `${name}.mp3`);
    const raw = join(SFX_DIR, `${name}.raw.mp3`);
    writeFileSync(raw, await soundEffect(KIT[name]));
    // Levelled to the same peak, so the volumes in VOLUME hold for every sound.
    const gain = PEAK_DB - (peakOf(raw) ?? PEAK_DB);
    keepEarlier(file);
    const run = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-i", raw, "-af", `volume=${gain.toFixed(2)}dB`, "-b:a", "160k", file], { encoding: "utf8" });
    if (run.status !== 0) throw new Error(`ffmpeg couldn't level ${name}: ${run.stderr}`);
    spawnSync("rm", ["-f", raw]);
    log[name] = { ...KIT[name], made: new Date().toISOString(), gainDb: Math.round(gain * 10) / 10 };
    console.log(`  ${name}.mp3`);
  }
  writeFileSync(logPath, `${JSON.stringify(log, null, 2)}\n`);
  console.log(`Done: assets/sfx/. Listen to them there; npm run sfx -- --again=<name> makes one again.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
