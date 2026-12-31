// Render (guide stage 8): assembles the video in Remotion (remotion/) from the
// narration and its timings, the scene plan and the footage, and writes
// media/<slug>/render/<slug>.mp4. Moves the row to "Review" when it's done.
//
//   npm run render                          the row with Status "Approved"
//   npm run render -- walmart               the row with "walmart" in its title
//   npm run render -- walmart --preview 120 30 seconds starting at 2:00, to preview.mp4
//                                           (--seconds=60 for a longer one)
//   npm run render -- walmart --beats       plan the beats over the shots again
//                                           (src/beats.mjs), even if nothing changed
//   npm run render -- walmart --studio      open it in Remotion Studio to scrub through
//   npm run storyboard -- walmart           the key frames as stills on one page,
//                                           before the full render (src/storyboard.mjs);
//                                           same as --storyboard
//   npm run render -- walmart --look=archive  wear another look than the direction's
//                                           (looks/; the standing one is "desk")
//   npm run music -- walmart                just the music (src/music.mjs), with
//                                           render/music-preview.m4a to listen to
import { spawn } from "node:child_process";
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { planBeats } from "./beats.mjs";
import { totalSpent } from "./claude.mjs";
import { prepareGraphics, tallyMap } from "./graphics.mjs";
import { fitClips, mixNarration } from "./inserts.mjs";
import { prepareMusic, previewMix } from "./music.mjs";
import { checkMusic } from "./music-check.mjs";
import { parallaxClips } from "./parallax.mjs";
import { APPROVED, findVideo, updateVideo } from "./notion.mjs";
import { DEFAULT_LOOK, applyTransitions, loadLook, lookProp, nameTab } from "./looks.mjs";
import { isSlow, prerendered, renderSlowScenes } from "./prerender.mjs";
import { filesIn } from "./public-dir.mjs";
import { keepEarlier, videoDir } from "./paths.mjs";
import { SFX_DIR, kitReady, sfxEvents } from "./sfx.mjs";
import { SPLIT_SECONDS } from "./splits.mjs";
import { decodeEntities } from "./commons.mjs";
import { makeStoryboard } from "./storyboard.mjs";

const args = process.argv.slice(2);
const force = args.includes("--force");
const studio = args.includes("--studio");
// Stills of the key frames instead of the video: no music, sound effects, 3D photo
// motion or narration mix (a still has none), and nothing the last render wrote is
// touched (its timing, captions, props and public folder).
const storyboard = args.includes("--storyboard");
const musicOnly = args.includes("--music");
const previewAt = args.includes("--preview") ? Number(args[args.indexOf("--preview") + 1] ?? 0) : null;
const previewSeconds = Number(args.find((a) => a.startsWith("--seconds="))?.split("=")[1]) || 30;
const replanBeats = args.includes("--beats");
const lookArg = args.find((a) => a.startsWith("--look="))?.slice(7);
const query = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--preview").join(" ") || undefined;

const FPS = 30;
const ENTRY = fileURLToPath(new URL("../remotion/index.jsx", import.meta.url));
const FOOTAGE_TYPES = ["stock", "image", "aerial"];
// A quiet hold after the last word for YouTube's end screen, whose video and
// subscribe elements cover the last 5 to 20 seconds.
const END_SCREEN_SECONDS = 12;
// The last shot holds this long after the last word before the end screen, so a
// closing line on screen can be read (the mall video's went after about 1 s).
const LAST_HOLD_SECONDS = 2;
// The longest a held shot may stay on screen, counting the scene it came from.
const MAX_HOLD_SECONDS = 15;

const frameAt = (seconds) => Math.round(seconds * FPS);

// Groups the narrator's words into lines of up to about 42 characters, breaking at
// sentence ends and pauses.
function captionLines(words) {
  const lines = [];
  let line = null;
  for (const [i, w] of words.entries()) {
    const prev = words[i - 1];
    const sentenceEnd = prev && /[.?!]["”')]?$/.test(prev.text) && line.words.length >= 3;
    if (!line || line.text.length + 1 + w.text.length > 42 || sentenceEnd || w.start - prev.end > 0.6) {
      line = { start: w.start, end: w.end, text: "", words: [] };
      lines.push(line);
    }
    line.words.push({ text: w.text, start: w.start });
    line.text += `${line.text ? " " : ""}${w.text}`;
    line.end = w.end;
  }
  // Each line stays up until the next one starts, or briefly after its last word.
  return lines.map((l, i) => ({ start: l.start, end: Math.min(lines[i + 1]?.start ?? Infinity, l.end + 0.7), words: l.words }));
}

// A flow diagram the template can draw: two to five parties with unique ids, and
// up to six moves between them, each named party with its logo when there's one
// (brand → logo, from footage.json). Returns null when there's nothing to draw.
function cleanFlow(flow, logos = new Map()) {
  if (!flow) return null;
  const logoFor = (brand) => {
    const l = brand && logos.get(brand.trim());
    return l?.file ? { src: l.file, width: l.width, height: l.height, light: Boolean(l.light) } : null;
  };
  const parties = flow.parties
    .filter((p, i, all) => all.findIndex((q) => q.id === p.id) === i)
    .slice(0, 5)
    .map((p) => ({ ...p, logo: logoFor(p.brand) }));
  const ids = new Set(parties.map((p) => p.id));
  const moves = flow.moves.filter((m) => ids.has(m.from) && ids.has(m.to) && m.from !== m.to).slice(0, 6);
  return parties.length >= 2 && moves.length ? { ...flow, parties, moves } : null;
}

// When the narration says a number: seconds from `start` to the first word in
// the scene that is it, at any scale ("11.2" in "11.2 million" for 11.2 in $
// millions, or for 11,200,000), within half a percent; null if it isn't said.
function saidAt(words, start, end, value) {
  for (const w of words) {
    if (w.start < start - 0.05 || w.start >= end || !/\d/.test(w.text)) continue;
    const n = Number(w.text.replace(/^[^\d]+|[^\d]+$/g, "").replace(/,/g, ""));
    if (!Number.isFinite(n) || n === 0) continue;
    if ([1, 1e3, 1e6, 1e9].some((k) => Math.abs(Math.abs(value) / k - n) <= 0.005 * n)) return Math.round((w.start - start) * 100) / 100;
  }
  return null;
}

// Seconds into a flow scene at which each move draws: as the narrator says its
// cue (a few words the planner copied from the narration; plans from before cues
// existed use the first word of its label that's said), in order. A move the
// narration doesn't name is spread between its neighbours, and moves stay at
// least MOVE_GAP apart.
const MOVE_GAP = 0.9;

// When the narrator says `cue` (a few words copied from the narration) in a scene,
// in seconds from its start, or null.
function cueAt(words, start, end, cue) {
  const said = words.filter((w) => w.start >= start - 0.05 && w.start < end);
  const want = cue.split(/\s+/).map(plainWord).filter(Boolean);
  const i = want.length ? said.findIndex((_, i) => want.every((c, k) => plainWord(said[i + k]?.text ?? "") === c)) : -1;
  return i >= 0 ? Math.round((said[i].start - start) * 100) / 100 : null;
}

// When the narrator first names a place in a scene, in seconds from its start, or null.
function namedAt(words, start, end, place) {
  const name = plainWord(place.split(",")[0].split(/\s+/)[0]);
  const w = words.find((x) => x.start >= start - 0.05 && x.start < end && plainWord(x.text).startsWith(name));
  return w ? Math.round((w.start - start) * 100) / 100 : null;
}
const plainWord = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
function moveTimes(moves, words, start, end) {
  const said = words.filter((w) => w.start >= start - 0.05 && w.start < end).map((w) => ({ at: w.start - start, word: plainWord(w.text) }));
  const [first, last] = [0.6, Math.max(0.6, end - start - 1.5)];
  const times = [];
  let from = 0;
  for (const move of moves) {
    let hit = -1;
    if (move.cue) {
      const cue = move.cue.split(/\s+/).map(plainWord).filter(Boolean);
      hit = said.findIndex((_, i) => i >= from && cue.every((c, k) => said[i + k]?.word === c));
    } else if (move.cue === undefined) {
      const keys = new Set(move.label.split(/[\s-]+/).map(plainWord).filter((w) => w.length >= 4));
      hit = said.findIndex((w, i) => i >= from && keys.has(w.word));
    }
    if (hit >= 0) from = hit;
    times.push(hit >= 0 ? said[hit].at : null);
  }
  for (let i = 0; i < times.length; i++) {
    if (times[i] !== null) continue;
    let j = i;
    while (j < times.length && times[j] === null) j++;
    const [before, after, n] = [i > 0 ? times[i - 1] : null, j < times.length ? times[j] : null, j - i];
    for (let k = 0; k < n; k++) {
      if (before === null && after === null) times[i + k] = first + k * Math.min(3, Math.max(1.2, (last - first) / n));
      else if (before === null) times[i + k] = first + k * Math.min(1.5 * MOVE_GAP, Math.max(0, after - MOVE_GAP - first) / n);
      else if (after === null) times[i + k] = before + (k + 1) * Math.max(MOVE_GAP, Math.min(1.5, (last - before) / n));
      else times[i + k] = before + ((after - before) * (k + 1)) / (n + 1);
    }
  }
  for (let i = 0; i < times.length; i++) {
    times[i] = Math.max(first, times[i], i ? times[i - 1] + MOVE_GAP : 0);
    times[i] = Math.round(Math.min(times[i], Math.max(first, end - start - 0.8)) * 100) / 100;
  }
  return times;
}

// Where a long single shot changes (src/splits.mjs): at the word nearest its middle,
// in the middle third, after a pause (a comma or a full stop) if there's one there.
// In frames from the scene's start.
function splitFrame(words, start, end) {
  const length = end - start;
  const mid = start + length / 2;
  const inside = words.map((w, i) => ({ w, after: /[,.;:!?]$/.test(words[i - 1]?.text ?? "") })).filter(({ w }) => w.start > start + length / 3 && w.start < end - length / 3);
  const choices = inside.some((x) => x.after) ? inside.filter((x) => x.after) : inside;
  if (!choices.length) return frameAt(length / 2);
  const best = choices.reduce((a, b) => (Math.abs(b.w.start - mid) < Math.abs(a.w.start - mid) ? b : a));
  return Math.max(0, frameAt(best.w.start - start - 0.1));
}

// A scene's own shot, cut at `at` to its second picture when it has one; a photo
// with none, up longer than SPLIT_SECONDS, pushes in from there (Footage.jsx).
function splitShot(pick, then, frames, at) {
  if (then && ["photo", "video"].includes(pick.kind) && at > FPS && at < frames - FPS) return { ...mediaFor(pick, at), then: { at, media: mediaFor(then, frames - at) } };
  const media = mediaFor(pick, frames);
  return media.kind === "photo" && frames > SPLIT_SECONDS * FPS ? { ...media, pushAt: at } : media;
}

// The shot a scene continues from where `source` left off, for scenes that hold
// the previous shot. A split shot continues its second picture.
function continueShot(source) {
  if (source.media.then) return continueShot({ ...source, frames: source.frames - source.media.then.at, media: source.media.then.media });
  // Named already, in the scene it's held on from.
  const { pushAt, named, ...rest } = source.media;
  const media = rest;
  // An aerial zoom keeps pushing in slowly from where it stopped.
  // The finest image covers the closer of its two ends, so it stays sharp.
  if (media.kind === "aerial") {
    const closest = Math.min(media.startMpp, media.endMpp);
    return { ...media, intro: false, startMpp: media.endMpp, endMpp: media.endMpp > closest ? media.endMpp * 0.85 : closest * 0.85 };
  }
  // A before-and-after carries on from where it had got: a wipe or a circle still
  // to come finishes in this scene (Change.jsx), then it stays on the after picture.
  // A shot shown again elsewhere (a side by side, `frames` 0) is its after picture.
  if (media.kind === "change") return source.frames ? { ...media, intro: false, elapsed: (media.intro === false ? (media.elapsed ?? 0) : 0) + source.frames } : { ...media, intro: false };
  if (media.kind !== "video") return media;
  // Past the end of a short clip, start it again from the top.
  media.trimBefore = (media.trimBefore + Math.round(source.frames * media.rate)) % Math.max(1, frameAt(media.duration - 1));
  return media;
}

// Closed captions for YouTube, in SubRip format: two lines of up to about 42
// characters per caption, joined when they're one sentence and under 6 seconds.
function srt(words) {
  const lines = captionLines(words);
  const cues = [];
  for (let i = 0; i < lines.length; i++) {
    const [a, b] = [lines[i], lines[i + 1]];
    const text = (l) => l.words.map((w) => w.text).join(" ");
    const endsSentence = /[.?!]["”')]?$/.test(a.words.at(-1).text);
    if (b && !endsSentence && b.end - a.start <= 6) {
      cues.push({ start: a.start, end: b.end, text: `${text(a)}\n${text(b)}` });
      i++;
    } else {
      cues.push({ start: a.start, end: a.end, text: text(a) });
    }
  }
  const stamp = (t) => {
    const ms = Math.round(t * 1000);
    const pad = (n, w = 2) => String(n).padStart(w, "0");
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
  };
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join("\n");
}

// The credit shown on a shot whose license asks for one. A library photo
// (photos/library.json) carries its own, like "Video: Town of Lansing".
// The year to tag an old picture with (YearTag.jsx): archive material only, and
// only when it's old enough to need saying.
const ARCHIVES = /^(Library of Congress|Internet Archive)/;
function yearOf(pick) {
  const year = Number(pick?.year) || null;
  return year && ARCHIVES.test(pick.source ?? "") && year <= new Date().getFullYear() - 15 ? year : null;
}

function creditOf(pick) {
  if (pick.credit !== undefined) return pick.credit;
  return pick.source !== "Pixabay" && pick.license && !/^(CC0|public domain)/i.test(pick.license)
    ? `${pick.kind === "video" ? "Video" : "Photo"}: ${decodeEntities(pick.author).slice(0, 60)} · ${pick.license} · ${pick.source}`
    : null;
}

// A photo set (src/photos.mjs): each photo comes in on its cue, the first at once.
function photosFor(pick, words, start, end) {
  const at = moveTimes(pick.shots.map((p) => ({ cue: p.cue })), words, start, end);
  const shots = pick.shots.map((p, i) => ({
    src: p.file,
    width: p.width,
    height: p.height,
    at: i === 0 ? 0 : frameAt(at[i] ?? 0),
    person: p.person ?? null,
    role: p.role ?? null,
    label: p.label ?? null,
    ...(p.low ? { low: true } : {}),
    credit: creditOf(p),
    year: yearOf(p),
  }));
  // Cues out of order come in one after another instead.
  for (let i = 1; i < shots.length; i++) if (shots[i].at <= shots[i - 1].at) shots[i].at = shots[i - 1].at + frameAt(1.2);
  return { layout: pick.layout, shots };
}

// How a picked clip or photo plays in a scene of `frames` frames.
function mediaFor(pick, frames) {
  const seconds = frames / FPS;
  if (pick.kind === "change") {
    const { label, sublabel, circle, site, before, after, was = null, build = null, latLon = null, outline = null } = pick;
    // When the line starts across (remotion/scenes/Change.jsx), or the building
    // moves (Build.jsx: later, so its outline and the tilt come first), kept for a
    // scene that holds the shot and for the sound of the wipe and the circle.
    // A sink waits longer: the camera gets low first.
    const wipeAt = Math.round(build === "sink" ? Math.max(2.8 * FPS, frames * 0.35) : build ? Math.max(2.2 * FPS, frames * 0.3) : Math.max(1.4 * FPS, frames * 0.32));
    return { kind: "change", label, was, sublabel, circle: circle && !build, site, wipeAt, build, outline: build ? outline : null, at: latLon, before: { src: before.file, year: before.year }, after: { src: after.file, year: after.year } };
  }
  if (pick.kind === "aerial") {
    const { label, sublabel, circle, box, move, startMpp, endMpp, outline = null, limits = null } = pick;
    const levels = pick.levels.map((l) => ({ src: l.file, mpp: l.mpp, width: l.width, height: l.height }));
    // Where it is, for a look that prints a place's coordinates (survey): the
    // camera's center (Web Mercator meters, src/aerial.mjs) as [lat, lon].
    const R = 6378137;
    const at = pick.center ? [(2 * Math.atan(Math.exp(pick.center[1] / R)) - Math.PI / 2) * (180 / Math.PI), (pick.center[0] / R) * (180 / Math.PI)].map((d) => Math.round(d * 1e4) / 1e4) : null;
    return { kind: "aerial", levels, label, sublabel, circle, box, move, startMpp, endMpp, outline, limits, at };
  }
  // A photo set held or shown in a side by side is its first photo.
  if (pick.kind === "set") return mediaFor(pick.shots[0], frames);
  const credit = creditOf(pick);
  // A `flat` photo (an aerial frame used as a still) keeps the slow zoom: a 3D
  // photo's depth guess bends the ground of a picture taken from straight above.
  const year = yearOf(pick);
  // Its name on screen, set by hand on the pick (`named: { text, note }`): always
  // shown, on a split shot's second picture too (src/beats.mjs).
  const named = pick.named?.text ? { named: pick.named } : {};
  // A photo under 1000 px wide comes in as a print (Footage.jsx) rather than blurred up.
  const small = pick.width && pick.width < 1000 ? { small: true } : {};
  if (pick.kind === "photo") return { kind: "photo", src: pick.file, credit, ...named, ...small, ...(pick.flat ? { flat: true } : {}), ...(year ? { year } : {}) };
  // Skip the first half second (often a fade in) when the clip is long enough, and
  // slow clips a little that are shorter than the scene.
  const rate = Math.max(0.75, Math.min(1, pick.duration / seconds));
  const trimBefore = pick.duration - seconds > 0.5 ? frameAt(0.5) : 0;
  return { kind: "video", src: pick.file, duration: pick.duration, rate, trimBefore, credit, ...named, ...(year ? { year } : {}) };
}

// The records shown before scene `s`, most recent first, at most four: the
// documents (as their captured page where there is one) and newspaper clippings.
function trailBefore(scenes, s, picks) {
  const image = (p) => ({ src: p.file ?? p.versions?.[0]?.file, width: p.width, height: p.height, focus: p.focus ?? p.box ?? null });
  // `trail` can name its records by scene id, oldest first, set by hand when the
  // four shown just before aren't the chain this record follows from (2026-12-14:
  // a Texas decision floating 2010 news and a report filed after it).
  const named = Array.isArray(s.document.trail) ? s.document.trail : null;
  return (named ? named.map((id) => scenes.find((x) => x.id === id)).filter(Boolean) : scenes.slice(0, scenes.indexOf(s)))
    .map((x) => {
      const p = picks.get(x.id);
      if (x.type === "document" && x.document && x.document.heading !== s.document.heading) {
        return p?.kind === "website" && image(p).src ? { ...x.document, image: image(p) } : x.document;
      }
      if (p?.newspaper && p.file) return { heading: String(p.title ?? "").replace(/\s*\[volume\].*$/i, ""), date: p.year ? String(p.year) : null, image: image(p) };
      return null;
    })
    .filter(Boolean)
    .reverse()
    .slice(0, 4);
}

// A captured web page (or PDF) for the browser-window scene. A document's page
// says the date the brief gives the source, when it has one, and your own
// screenshot when it was taken. A page over time has a picture for each date.
function websiteFor(pick, doc = null) {
  const { file, url, archived, width, height, box, focus, marks, mark, zoom = null, canvas = null } = pick;
  const date = doc && /\b(19|20)\d{2}\b/.test(doc.date) && !/^(about|around|current)/i.test(doc.date) ? doc.date : (pick.taken ?? null);
  const versions = pick.versions?.map((v) => ({ src: v.file, archived: v.archived })) ?? null;
  // A source a document scene cites is shown printed on paper; a PDF keeps its viewer.
  const paper = Boolean(doc) && !canvas && !versions;
  return { src: file, url, archived, width, height, focus: focus ?? box ?? null, marks: marks ?? (box ? [box] : []), mark: mark ?? "circle", zoom, date, canvas, versions, paper };
}

// Each scene starts halfway through the pause before its first sentence (as
// src/voice.mjs sets them) and ends where the next begins.
function sceneTimes(scenes, timing) {
  const said = new Map(timing.sentences.map((s) => [s.id, s]));
  const round = (seconds) => Math.round(seconds * 1000) / 1000;
  const ordered = [...scenes].sort((a, b) => a.sentences[0] - b.sentences[0]);
  const starts = ordered.map((scene, i) => (i === 0 ? 0 : round((said.get(scene.sentences[0] - 1).end + said.get(scene.sentences[0]).start) / 2)));
  return ordered.map((scene, i) => ({ id: scene.id, start: starts[i], end: starts[i + 1] ?? timing.duration }));
}

async function main() {
  const video = await findVideo(query, "Approved");
  if (!APPROVED.includes(video.status) && !force) {
    throw new Error(`"${video.title}" is "${video.status}". Approve the script in Notion first, or add --force.`);
  }
  const dir = videoDir(video.slug);
  const read = (name, hint) => {
    if (!existsSync(join(dir, name))) throw new Error(`"${video.title}" has no ${name} yet. Run ${hint} first.`);
    return JSON.parse(readFileSync(join(dir, name), "utf8"));
  };
  const plan = read("scenes.json", "npm run scenes");
  const voiced = read("timing.json", "npm run voice");
  // The look: --look=, else the one the direction picked, else the standing one.
  const directed = existsSync(join(dir, "direction.json")) ? JSON.parse(readFileSync(join(dir, "direction.json"), "utf8")).look?.id : null;
  const look = loadLook(lookArg ?? directed ?? DEFAULT_LOOK);
  // Scene times from the scenes as they are now, not as they were when voiced: a
  // scene merged into its neighbour by hand otherwise left its slot empty, with
  // nothing but the background on screen for seconds.
  voiced.scenes = sceneTimes(plan.scenes, voiced);
  // Clips with their own sound from meeting recordings (src/clips.mjs): the
  // narration pauses for each, and everything after it moves later.
  // Sentences cut in the edit (edits.json: { "cuts": [{ "from", "through" }] })
  // come out of the voiced narration the same way, without voicing it again.
  const clipsPath = join(dir, "clips", "clips.json");
  const editsPath = join(dir, "edits.json");
  const edits = existsSync(editsPath) ? (JSON.parse(readFileSync(editsPath, "utf8")).cuts ?? []) : [];
  const { timing, overlays, speech, cuts } = fitClips(voiced, existsSync(clipsPath) ? JSON.parse(readFileSync(clipsPath, "utf8")) : [], console.log, edits);
  const renderDir = join(dir, "render");
  mkdirSync(renderDir, { recursive: true });
  if (cuts.length) {
    timing.audio = "render/narration-with-clips.wav";
    if (!storyboard) mixNarration(dir, voiced, cuts, join(dir, timing.audio));
    const cutOut = cuts.filter((c) => !c.clip).reduce((sum, c) => sum + c.resume - c.at, 0);
    console.log(`  ${overlays.length} clips with their own sound, ${Math.round(overlays.reduce((sum, o) => sum + o.duration, 0))} s in all${cutOut ? `; ${cutOut.toFixed(1)} s of narration cut` : ""}`);
  }
  // The timing as rendered, for npm run review, package and shorts.
  if (!storyboard) writeFileSync(join(renderDir, "timing.json"), JSON.stringify(timing));
  const footage = read("footage.json", "npm run footage");
  // A scene with no pick of its own may have a stand-in (src/splits.mjs), and a long
  // single shot a second picture to cut to halfway (`then`).
  const picks = new Map(footage.scenes.map((e) => [e.id, e.pick ?? e.standIn ?? null]));
  const thens = new Map(footage.scenes.filter((e) => e.pick && e.then).map((e) => [e.id, e.then]));
  // The last shot before scene `before` of a place (or of a site in it), held where it stopped.
  const plain = (place) => (place ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const shotOf = (place, before, frames) => {
    const shots = plan.scenes.filter((x) => x.id < before && plain(x.place).includes(plain(place)) && FOOTAGE_TYPES.includes(x.type) && picks.get(x.id));
    // The place's own before-and-after first: the panel is about the site, and the town's
    // last shot can be somewhere else in it (the mall video's Euclid panel showed the high school).
    const source = shots.findLast((x) => picks.get(x.id).kind === "change") ?? shots.at(-1);
    if (!source) return null;
    // When a flyover replaced that scene's zoom, the panel shows the flyover too: the
    // zoom's survey tiles were set aside for a reason (in the Loop, shadows filled flat blue).
    const flyover = source.type === "aerial" && flyovers.get(source.id);
    // Without the flyover's place label: the panel carries its own, and the half-width frame cut it off.
    const media = flyover && existsSync(join(dir, flyover.file)) ? { ...flyoverMedia(flyover), label: null, sublabel: null } : mediaFor(picks.get(source.id), frames);
    return continueShot({ media, frames: 0 });
  };
  const logos = new Map((footage.logos ?? []).map((l) => [l.brand, l]));
  // 3D flyovers from Google Earth Studio (src/earth.mjs), in place of some zooms.
  const earthPath = join(dir, "earth.json");
  const flyovers = new Map(Object.entries(existsSync(earthPath) ? (JSON.parse(readFileSync(earthPath, "utf8")).clips ?? {}) : {}).map(([id, c]) => [Number(id), c]));
  const flyoverMedia = (c) => ({ kind: "video", src: c.file, duration: c.frames / FPS, rate: 1, trimBefore: 0, credit: null, earth: true, label: c.label, sublabel: c.sublabel });
  const times = new Map(timing.scenes.map((s) => [s.id, s]));

  // A stock or image scene with nothing picked holds the shot right before it, the
  // way an editor would, but only straight after its own pick and only while the two
  // together stay short, so a clip never comes back minutes later under unrelated
  // narration and a photo never sits on screen for half a minute.
  // Otherwise it gets a text card; an aerial without a photo gets a map.
  // Photo sets and clippings come in as prints, not as a shot another scene can hold.
  const asPrints = (pick) => pick?.kind === "set" || pick?.clipping;
  const hasPick = (s) => s && FOOTAGE_TYPES.includes(s.type) && picks.get(s.id) && !asPrints(picks.get(s.id));
  const unfilled = (s) => (FOOTAGE_TYPES.includes(s.type) || s.type === "website") && !picks.get(s.id);
  const span = (...list) => list.reduce((sum, s) => sum + times.get(s.id).end - times.get(s.id).start, 0);
  const holds = new Set(
    plan.scenes
      .filter((s, i) => unfilled(s) && s.type !== "aerial" && hasPick(plan.scenes[i - 1]) && span(plan.scenes[i - 1], s) <= MAX_HOLD_SECONDS)
      .map((s) => s.id),
  );
  const needsMap = (s) => s.type === "map" || (s.type === "aerial" && !picks.get(s.id));
  const needsCard = (s) => unfilled(s) && s.type !== "aerial" && !holds.has(s.id);
  const graphics = await prepareGraphics(
    video,
    dir,
    plan.scenes.filter((s) => s.type === "number"),
    [...plan.scenes.filter((s) => s.type === "title"), ...plan.scenes.filter(needsCard).map((s) => ({ ...s, standIn: true }))],
    plan.scenes.filter(needsMap),
  );

  // What each scene shows.
  const scenes = plan.scenes.map((s) => {
    const { start, end } = times.get(s.id);
    const base = { id: s.id, from: frameAt(start), frames: frameAt(end) - frameAt(start) };
    const g = graphics.get(s.id) ?? {};
    // With no card planned for it, a scene shows its own key line; failing that it
    // holds the last real shot (below), never the place or the section's name
    // ("Hook" and "The Alibi" came up as cards in the mall video).
    const fallbackText = s.text ?? s.flow?.title ?? null;
    const flow = s.type === "flow" ? cleanFlow(s.flow, logos) : null;
    if (flow) {
      const at = moveTimes(flow.moves, timing.words, start, end);
      return { ...base, kind: "flow", flow: { ...flow, moves: flow.moves.map((m, i) => ({ ...m, at: at[i] })) } };
    }
    // A paper trail: the records shown before this one float behind it, most
    // recent first, each as it was shown: its captured page, a newspaper clipping,
    // or the typed sheet.
    const trail = s.type === "document" && s.document?.trail ? trailBefore(plan.scenes, s, picks) : [];
    // A document whose source page was captured, quote and all, shows that page.
    const page = picks.get(s.id)?.kind === "website" ? picks.get(s.id) : null;
    // A PDF shown as its viewer has no room for a trail behind it, so that one keeps the
    // paper card, which does (Rite Aid's was dropped without a word, 2026-12-27).
    if (s.type === "document" && s.document && page && !(trail.length && page.canvas)) return { ...base, kind: "website", website: { ...websiteFor(page, s.document), ...(trail.length ? { trail } : {}) } };
    if (s.type === "document" && s.document) return { ...base, kind: "document", document: { ...s.document, trail } };
    if (s.type === "website" && page) return { ...base, kind: "website", website: websiteFor(page) };
    // Each bar grows as the narrator says its number, or its `cue` (words copied
    // from the narration, for a number said rounded: "4.4 million" for 4.36). The
    // last one said is the one the scene lands on, and it's circled then; with none
    // said, the top value.
    if (s.type === "chart" && s.chart) {
      const said = (value) => saidAt(timing.words, start, end, value);
      const points = s.chart.points.map((p) => ({ ...p, at: (p.cue && cueAt(timing.words, start, end, p.cue)) ?? said(p.value) }));
      // Only a point actually said can be circled: the ones after it, timed from it
      // below, used to come later and take the circle (FY2028 under "no budget for
      // next year", cued on FY2027).
      const heard = points.map((p) => p.at != null);
      // One that isn't said, after one that is, grows just after it.
      for (const [i, p] of points.entries()) if (p.at == null && points[i - 1]?.at != null) p.at = Math.min(points[i - 1].at + 1.2, end - start - 1);
      const top = points.findIndex((p) => p.value === Math.max(...points.map((q) => q.value)));
      const last = points.reduce((best, p, i) => (heard[i] && (best < 0 || p.at > points[best].at) ? i : best), -1);
      // `circle`, set by hand, is the point to circle (0 for the first).
      const circled = points[s.chart.circle] ? s.chart.circle : s.chart.kind === "bar" && last >= 0 ? last : top;
      // A line's dated marker ("RANDALL PARK CLOSES") comes in on its own words.
      const marker = s.chart.marker ? { ...s.chart.marker, at: s.chart.marker.cue ? cueAt(timing.words, start, end, s.chart.marker.cue) : null } : undefined;
      return { ...base, kind: "chart", chart: { ...s.chart, points, circled, circleAt: points[circled].at, ...(marker ? { marker } : {}) } };
    }
    // Places side by side, each in the last shot the video showed of it, coming in
    // as the narrator names it, or on its `cue` (words copied from the narration) set by
    // hand, when it's named so late that the screen would sit empty.
    if (s.type === "compare" && s.compare?.panels?.length) {
      const panels = s.compare.panels.map((p) => ({ place: p.place, label: p.label, media: shotOf(p.place, s.id, base.frames), at: (p.cue && cueAt(timing.words, start, end, p.cue)) ?? namedAt(timing.words, start, end, p.place) }));
      return { ...base, kind: "compare", panels };
    }
    if (s.type === "number") return { ...base, kind: "number", number: g.number ?? { headline: s.text ?? "", label: "", count: null } };
    // A tally map lights its dots, and singles out the odd one, on the narrator's
    // cues; a lines map's notes ("$0") come in on theirs. In frames.
    const cueFrames = (cue) => {
      if (!cue) return null;
      const at = moveTimes([{ cue }], timing.words, start, end)[0];
      return at == null ? null : frameAt(at);
    };
    if (g.map?.style === "tally") return { ...base, kind: "map", map: { ...g.map, countAt: s === plan.scenes[0] ? 0 : cueFrames(s.map.countCue), oneAt: cueFrames(s.map.oneCue), restAt: cueFrames(s.map.restCue), zoomOut: s.map.zoomOut ? Math.round(1.2 * FPS) : 0 } };
    if (g.map?.style === "closing") return { ...base, kind: "map", map: { ...g.map, fadeAt: cueFrames(s.map.fadeCue), outAt: cueFrames(s.map.outCue), stampAt: cueFrames(s.map.stamp?.cue), askAt: cueFrames(s.map.ask?.cue) } };
    // A bar map's bars rise as each place's number is said.
    if (g.map?.style === "bars") return { ...base, kind: "map", map: { ...g.map, bars: g.map.bars.map((b) => ({ ...b, at: cueFrames(b.cue) })) } };
    // A then-and-now map wipes to today where the narration turns to it.
    if (g.map?.style === "then") return { ...base, kind: "map", map: { ...g.map, wipeAt: (s.map.cues ?? []).map(cueFrames) } };
    if (g.map?.style === "lines") {
      const pins = g.map.sat.pins.map((pin) => ({ ...pin, noteAt: cueFrames(s.map.points.find((p) => p.label === pin.label)?.noteCue) }));
      return { ...base, kind: "map", map: { ...g.map, sat: { ...g.map.sat, pins } } };
    }
    if (g.map) return { ...base, kind: "map", map: g.map };
    // Several real photos edited together.
    if (picks.get(s.id)?.kind === "set") return { ...base, kind: "photos", photos: photosFor(picks.get(s.id), timing.words, start, end) };
    // A clipping of a news article lands as a print, its words never cropped or warped.
    if (picks.get(s.id)?.clipping && FOOTAGE_TYPES.includes(s.type)) return { ...base, kind: "photos", photos: photosFor({ layout: "prints", shots: [{ ...picks.get(s.id), cue: null }] }, timing.words, start, end) };
    // A key line goes over its own shot, darkened only a little.
    if (["stock", "image"].includes(s.type) && s.text && picks.get(s.id)) {
      const media = mediaFor(picks.get(s.id), base.frames);
      return { ...base, kind: "title", title: { style: "statement", text: s.text, attribution: null }, media, backdrop: media, light: true };
    }
    if (s.type === "aerial" && flyovers.has(s.id) && existsSync(join(dir, flyovers.get(s.id).file))) return { ...base, kind: "footage", media: flyoverMedia(flyovers.get(s.id)) };
    if (FOOTAGE_TYPES.includes(s.type) && picks.get(s.id)) return { ...base, kind: "footage", media: splitShot(picks.get(s.id), thens.get(s.id), base.frames, splitFrame(timing.words, start, end)) };
    if (holds.has(s.id)) return { ...base, kind: "hold" };
    // Only the narrator's question for viewers gets the "tell us in the comments" tag.
    if (!g.title && !fallbackText) return { ...base, kind: "hold", place: s.place ?? null };
    const title = g.title ?? { style: "statement", text: fallbackText, attribution: null };
    if (title.style === "question" && !/comments/i.test(s.narration)) title.style = "statement";
    return { ...base, kind: "title", title };
  });
  // A held scene carries on the last real shot before it. Only the very first
  // scene, with nothing before it, falls back to its place's name.
  for (const [i, scene] of scenes.entries()) {
    if (scene.kind !== "hold") continue;
    const source = scenes.slice(0, i).findLast((x) => x.media && x.kind !== "end");
    if (source) Object.assign(scene, { kind: "footage", media: continueShot(source), held: true });
    else Object.assign(scene, { kind: "title", title: { style: "statement", text: scene.place ?? "", attribution: null } });
    delete scene.place;
  }
  // A scene can open on a map before its own shot (`lead`: a tally or ratings map,
  // and `until`, the words where its own shot cuts in), so the first seconds set
  // the place among others and then dive into it. The map closes in on its odd
  // one out as it ends; the scene's beats run over both.
  for (const s of plan.scenes.filter((x) => x.lead?.map)) {
    const scene = scenes.find((x) => x.id === s.id);
    const { start, end } = times.get(s.id);
    const cue = (words) => (words ? moveTimes([{ cue: words }], timing.words, start, end)[0] : null);
    const until = cue(s.lead.until);
    const map = await tallyMap({ ...s.lead.map, scene: s.id });
    if (!scene || until == null || !map.dots.length) continue;
    const frames = frameAt(until) - 2;
    scene.lead = { frames, map: { ...map, countAt: 0, oneAt: s.lead.map.oneCue ? frameAt(cue(s.lead.map.oneCue)) : null, restAt: null, zoomOut: s.lead.map.zoomOut ? Math.min(Math.round(1.2 * FPS), Math.round(frames / 3)) : 0 } };
  }
  // A key line over a web page sits low, so the page stays readable; over an
  // aerial it comes in as the narrator says its cue.
  for (const [i, s] of plan.scenes.entries()) {
    const scene = scenes[i];
    const linesMap = scene.kind === "map" && scene.map?.style === "lines";
    if (!s.text || !["website", "aerial", "map"].includes(s.type) || !(["website", "footage"].includes(scene.kind) || linesMap)) continue;
    const { start, end } = times.get(s.id);
    const said = s.textCue ? moveTimes([{ cue: s.textCue }], timing.words, start, end)[0] : 0;
    scene.line = { text: s.text, at: frameAt(said), low: scene.kind !== "footage" };
  }
  // A number or a key line right after a shot goes over that shot, darkened, the
  // way an editor would put big words on the footage. Section openers and the
  // question for viewers keep the plain background.
  for (const [i, scene] of scenes.entries()) {
    const prev = scenes[i - 1];
    // A key line already has its own shot. `plain: true` on a scene in scenes.json
    // keeps its card on the plain background: a stand-in card naming one store went
    // over the photo of another, passing it off as that store (Party City, 2026-12-29).
    if (scene.light || plan.scenes.find((x) => x.id === scene.id)?.plain) continue;
    const overShot = scene.kind === "number" || (scene.kind === "title" && ["statement", "quote"].includes(scene.title.style));
    // One with footage of its own goes over that instead.
    const own = overShot ? picks.get(scene.id) : null;
    if (own) scene.backdrop = mediaFor(own, scene.frames);
    // Under a number, a flyover would darken its attribution, which must stay
    // readable, so the scene's overhead zoom carries on there instead.
    else if (overShot && prev?.kind === "footage" && prev.media.earth && picks.get(prev.id)) scene.backdrop = continueShot({ media: mediaFor(picks.get(prev.id), prev.frames), frames: prev.frames });
    else if (overShot && prev?.kind === "footage" && !prev.media.earth) {
      scene.backdrop = continueShot(prev);
      scene.continues = true;
    }
  }
  // A cut is where the picture changes; a held shot, or words over the shot
  // before, carries straight on.
  for (const scene of scenes) scene.cut = !scene.held && !scene.continues;
  // The first frame is the video's first impression (and its silent autoplay
  // preview): sharp, not mid-transition.
  if (scenes.length) scenes[0].cut = false;
  // A scene whose narration was all cut in the edit has nothing left to show.
  for (let i = scenes.length - 1; i >= 0; i--) if (scenes[i].frames <= 0) scenes.splice(i, 1);
  // How each cut comes in, from the look, by the cut's reason (src/looks.mjs).
  const cutKinds = applyTransitions(look, scenes, plan.scenes);
  console.log(`  Look: ${look.name} (${look.id}); cuts: ${Object.entries(cutKinds).map(([k, n]) => `${n} ${k}`).join(", ") || "none"}`);

  // Photos become 3D photos (src/parallax.mjs): the near things move a little
  // more than the far ones as the camera pushes in. Each runs a few seconds past
  // its scene, for a shot held under the next one.
  // A split shot's two pictures each get their own, as long as their half.
  // A small photo stays a still, shown as a print (Footage.jsx).
  const isPhoto = (m) => m?.kind === "photo" && !m.flat && !m.small;
  const parts = (s) => [
    { m: s.media, frames: s.media?.then ? s.media.then.at : s.frames },
    { m: s.media?.then?.media, frames: s.frames - (s.media?.then?.at ?? 0) },
    { m: s.backdrop, frames: s.frames },
  ];
  const jobs = scenes.flatMap((s) => parts(s).filter((p) => isPhoto(p.m)).map((p) => ({ photoFile: p.m.src, frames: p.frames + 3 * FPS, seed: s.id })));
  if (jobs.length && !musicOnly && !storyboard) {
    const clips = await parallaxClips(dir, jobs);
    const toClip = (m, frames, seed) => {
      const file = isPhoto(m) ? clips.get(`${m.src}|${frames + 3 * FPS}|${seed}`) : null;
      return file ? { kind: "video", src: file, duration: (frames + 3 * FPS) / FPS, rate: 1, trimBefore: 0, credit: m.credit, parallax: true, ...(m.named ? { named: m.named } : {}), ...(m.pushAt != null ? { pushAt: m.pushAt } : {}) } : m;
    };
    for (const s of scenes) {
      if (s.media) {
        const then = s.media.then;
        const first = toClip(s.media, then ? then.at : s.frames, s.id);
        s.media = then ? { ...first, then: { ...then, media: toClip(then.media, s.frames - then.at, s.id) } } : first;
      }
      if (s.backdrop) s.backdrop = s.backdrop === s.media ? s.media : toClip(s.backdrop, s.frames, s.id);
    }
  }

  const last = scenes.at(-1);
  const spoken = Math.max(timing.duration, (last.from + last.frames) / FPS);
  const ends = spoken + LAST_HOLD_SECONDS;
  last.frames = frameAt(ends) - last.from;
  // Past every scene's id, not just the last one's: a scene split later takes the next
  // free id while sitting mid-video, and the end screen once shared it, wearing that
  // scene's label and logo (Buc-ee's, 2026-12-10).
  scenes.push({ id: Math.max(...scenes.map((x) => x.id)) + 1, from: frameAt(ends), frames: frameAt(END_SCREEN_SECONDS), kind: "end" });
  const clips = overlays.map((o) => ({
    id: o.id,
    src: o.file,
    from: frameAt(o.from),
    // Ends on the frame the next scene starts on: rounding its start and its length
    // apart left one frame of the scene underneath after it (Six Flags, 8:49, 2026-12-14).
    frames: frameAt(o.from + o.duration) - frameAt(o.from),
    soundOnly: Boolean(o.soundOnly),
    words: o.words.map((w) => ({ text: w.text, at: frameAt(w.start - o.from), end: frameAt(w.end - o.from) })),
    speaker: o.speaker,
    role: o.role,
    where: o.where,
    source: o.source,
  }));
  const props = { fps: FPS, duration: ends + END_SCREEN_SECONDS, scenes, clips, look: lookProp(look) };
  // The music ducks under the clips' voices as it does under the narrator's.
  const music = storyboard ? null : await prepareMusic(video, dir, { plan, timing: { ...timing, words: speech }, length: props.duration });
  props.music = Boolean(music);
  if (musicOnly) {
    if (!music) return;
    const preview = join(renderDir, "music-preview.m4a");
    const loudness = previewMix(dir, timing, preview);
    console.log(`
Done: the music for "${video.title}" is in media/${video.slug}/music.wav (${music.clips.length} plays; details in music.json).
  Narration and music together: ${loudness.toFixed(1)} LUFS (YouTube plays at -14)${music.credits.length ? `\n  Credits needed in the description: ${music.credits.join("; ")}` : ""}
  Claude cost: about $${totalSpent().toFixed(2)}
  Listen: open media/${video.slug}/render/music-preview.m4a`);
    // Gemini listens to the mix, when there's a key for it.
    try {
      console.log("");
      await checkMusic(video, dir);
    } catch (err) {
      console.log(`\nMusic check skipped (${err.message}); run npm run music-check to try again.`);
    }
    return;
  }
  // Beats over the shots: numbers as they're said, what a photo shows, logos
  // (src/beats.mjs). In frames from each scene's start.
  const shownPick = (id) => {
    let i = scenes.findIndex((x) => x.id === id);
    while (i > 0 && scenes[i].held) i--;
    return i >= 0 ? picks.get(scenes[i].id) : null;
  };
  // The words each cut took out, so a tag on a cut line goes with it.
  const cut = cuts.filter((c) => !c.clip).map((c) => voiced.words.filter((w) => w.start >= c.at - 0.01 && w.start < c.resume).map((w) => w.text));
  const beats = await planBeats({ video, dir, plan, timing, scenes, pickOf: shownPick, cut, force: replanBeats });
  for (const scene of scenes) {
    const list = beats.get(scene.id);
    if (list) scene.beats = list.map((b) => ({ ...b, at: frameAt(b.at), until: frameAt(b.until) }));
  }
  // Sound effects (src/sfx.mjs), once the kit has been made.
  // A part the direction keeps silent (music mood "none") gets no cut sounds either.
  const silentParts = new Set((music?.moods ?? []).filter((m) => m.mood === "none").map((m) => m.part));
  const silent = new Set(plan.scenes.filter((s) => silentParts.has(s.part)).map((s) => s.id));
  // The channel's name on a tab at the top of the opening, the brand's (brand.json).
  props.nameTab = nameTab(FPS);
  props.sfx = kitReady() && !storyboard ? sfxEvents(scenes, FPS, clips, { silent, tab: props.nameTab, look: { tag: look.tag, label: look.label, layouts: look.layouts } }) : [];
  if (!props.sfx.length && !storyboard) console.log("  No sound effects: the kit isn't made yet (npm run sfx).");

  // Upload this with the video (YouTube Studio → Subtitles), rather than burning
  // captions in: it's exact, including the place names auto-captions get wrong.
  if (!storyboard) writeFileSync(join(renderDir, `${video.slug}.srt`), srt(timing.words));
  // Remotion copies its public folder into each bundle, so it gets one holding only
  // the narration, the music and the footage used. Hard links, since Remotion won't serve
  // files through symlinks.
  const publicDir = join(renderDir, storyboard ? "storyboard-public" : "public");
  rmSync(publicDir, { recursive: true, force: true });
  mkdirSync(join(publicDir, "footage"), { recursive: true });
  // A still plays no sound: the voiced narration stands in when the mix with the clips isn't made.
  linkSync(join(dir, existsSync(join(dir, timing.audio)) ? timing.audio : voiced.audio), join(publicDir, "narration.wav"));
  if (music) linkSync(join(dir, "music.wav"), join(publicDir, "music.wav"));
  mkdirSync(join(publicDir, "screenshots"), { recursive: true });
  // Every file a scene or clip names (its footage, a map's layers or old sheets, a
  // paper trail's clippings), as the preview tools and the reference render do
  // (src/public-dir.mjs): a list by kind of scene missed the newer ones.
  const link = (file) => {
    if (existsSync(join(publicDir, file))) return;
    mkdirSync(dirname(join(publicDir, file)), { recursive: true });
    linkSync(join(dir, file), join(publicDir, file));
  };
  for (const file of new Set([...filesIn(scenes), ...filesIn(clips)])) {
    if (file.includes("://")) continue;
    if (!existsSync(join(dir, file))) throw new Error(`${file} is missing (named by a scene), so the video can't be rendered; run the stage that makes it again.`);
    link(file);
  }
  if (props.sfx.length) {
    mkdirSync(join(publicDir, "sfx"), { recursive: true });
    for (const sound of new Set(props.sfx.map((e) => e.sound))) linkSync(join(SFX_DIR, `${sound}.mp3`), join(publicDir, "sfx", `${sound}.mp3`));
  }
  // Scenes slow to draw (the 3D relief map) play a clip rendered once
  // (src/prerender.mjs); in the Studio they're drawn live.
  if (!studio && scenes.some(isSlow)) {
    const shown = (s) => previewAt === null || (s.from < frameAt(previewAt + previewSeconds) && s.from + s.frames > frameAt(previewAt));
    const { ready, missing } = prerendered(scenes, props, dir, shown);
    // A storyboard draws a missing one live, for its one frame.
    if (missing.length && !storyboard) {
      const once = await bundle({ entryPoint: ENTRY, publicDir });
      try {
        await renderSlowScenes(missing, props, dir, once);
      } finally {
        rmSync(once, { recursive: true, force: true });
      }
      for (const m of missing) ready.set(m.scene.id, m.file);
    }
    for (const scene of scenes.filter((s) => ready.has(s.id))) {
      link(ready.get(scene.id));
      scene.map = { ...scene.map, prerendered: ready.get(scene.id) };
    }
  }
  if (storyboard) {
    console.log(`Storyboard for "${video.title}": bundling...`);
    const serveUrl = await bundle({ entryPoint: ENTRY, publicDir });
    try {
      const page = await makeStoryboard({ title: video.title, dir, plan, timing, props, serveUrl, fps: FPS, only: args.find((a) => a.startsWith("--scenes="))?.slice(9).split(",").map(Number) ?? null });
      console.log(`
Done: media/${video.slug}/render/storyboard/index.html
  Claude cost: about $${totalSpent().toFixed(2)}
  Open: open media/${video.slug}/render/storyboard/index.html`);
      if (!args.includes("--no-open")) spawn("open", [page], { stdio: "ignore", detached: true }).unref();
    } finally {
      rmSync(serveUrl, { recursive: true, force: true });
      rmSync(publicDir, { recursive: true, force: true });
    }
    return;
  }
  const propsPath = join(renderDir, "props.json");
  writeFileSync(propsPath, JSON.stringify(props));

  if (studio) {
    console.log("Opening Remotion Studio (Ctrl+C to stop)...");
    spawn("npx", ["remotion", "studio", ENTRY, `--props=${propsPath}`, `--public-dir=${publicDir}`], { stdio: "inherit" });
    return;
  }

  const previous = video.status;
  const full = previewAt === null;
  const kinds = scenes.reduce((acc, s) => ({ ...acc, [s.kind]: (acc[s.kind] ?? 0) + 1 }), {});
  console.log(`Rendering "${video.title}"${full ? "" : ` from ${previewAt} s`}: ${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(", ")}`);
  if (full) await updateVideo(video.id, { status: "Rendering" });
  let serveUrl;
  try {
    console.log("Bundling...");
    serveUrl = await bundle({ entryPoint: ENTRY, publicDir });
    const composition = await selectComposition({ serveUrl, id: "LongForm", inputProps: props });
    const outputLocation = join(renderDir, full ? `${video.slug}.mp4` : "preview.mp4");
    // The last full render moves to render/earlier/ rather than being written over.
    if (full) keepEarlier(outputLocation);
    const frameRange = full ? null : [frameAt(previewAt), Math.min(composition.durationInFrames, frameAt(previewAt + previewSeconds)) - 1];
    const started = Date.now();
    let reported = -1;
    await renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation,
      inputProps: props,
      frameRange,
      // Three minutes a frame rather than Remotion's 30 s: on a Mac busy with other
      // work (a disk scan, a build), a frame that loads a big clip or 3D photo can
      // take longer than 30 s, and the whole render was thrown away at 6:22.
      timeoutInMilliseconds: 180000,
      onProgress: ({ progress }) => {
        const pct = Math.floor(progress * 20) * 5;
        if (pct === reported) return;
        reported = pct;
        const elapsed = (Date.now() - started) / 1000;
        const left = progress > 0.02 ? Math.round((elapsed / progress - elapsed) / 60) : "?";
        console.log(`  ${pct}% (about ${left} min left)`);
      },
    });
    // The video is done even if Notion can't be reached now.
    let moved = false;
    if (full) {
      try {
        await updateVideo(video.id, { status: "Review" });
        moved = true;
      } catch (err) {
        console.log(`\n${err.message} Set "${video.title}" to Review by hand.`);
      }
    }
    console.log(`
Done: media/${video.slug}/render/${full ? `${video.slug}.mp4` : "preview.mp4"} (${Math.round((Date.now() - started) / 60000)} min)
  Captions: media/${video.slug}/render/${video.slug}.srt (upload it as the video's subtitles)${
      moved ? `\n  "${video.title}" is now in Review: watch it once (checkpoint 2).` : ""
    }
  Claude cost: about $${totalSpent().toFixed(2)}
  Watch: open media/${video.slug}/render/${full ? `${video.slug}.mp4` : "preview.mp4"}`);
  } catch (err) {
    if (full) await updateVideo(video.id, { status: previous });
    throw err;
  } finally {
    // The bundle holds a copy of the narration and footage.
    if (serveUrl) rmSync(serveUrl, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`\n${err.stack ?? err.message}`);
  process.exit(1);
});
