// Review material (after the render, before checkpoint 2): stills, contact sheets
// and measurements of the finished video, for the youtube-reviewer agent
// (.claude/agents/youtube-reviewer.md) to look at and write its review from. No
// Claude calls: everything here is ffmpeg and arithmetic.
//
//   npm run review                      the row in Review
//   npm run review -- walmart           the row with "walmart" in its title
//   npm run review -- walmart --force   make it again even when it's up to date
//
// Writes media/<slug>/review/:
//   frames/      one still a second for the first 90 s, then one every 15 s,
//                named by their time (t0m42s.jpg)
//   sheets/      contact sheets: the first minute every 3 s, the whole video every
//                20 s, and a few screens at phone width (390 px)
//   scenes.md    every scene with its time, what kind it is, where the picture
//                comes from, its beats and its narration
//   metrics.json and metrics.md: pace, cut rate, beats, screen time by kind,
//                the main place, the comment question, loudness and the listen
//                check, beside the channel's earlier videos
// An earlier run, with any review.md written from it, moves to review/earlier/<time>/.
import { drawnLines, drawnReport } from "./drawn.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findVideo } from "./notion.mjs";
import { videoDir } from "./paths.mjs";

const args = process.argv.slice(2);
const force = args.includes("--force");
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
// Screens that are words and graphics on the plain background rather than a
// picture of something real. Title cards count even over a shot: the words are
// what the viewer looks at.
const FLAT = new Set(["website", "document", "chart", "flow", "number", "title"]);
// Stretches the pace is measured over, in seconds (null = the end).
const STRETCHES = [
  [0, 30],
  [0, 60],
  [60, 180],
  [180, null],
];
const FIRST_FRAMES = 90; // a still every second up to here
const LATER_STEP = 15; // then one every 15 s
const SHEET_STEP = 20; // the whole-video sheets: one tile every 20 s, 16 to a sheet

const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const stamp = (s) => `${Math.floor(s / 60)}m${String(Math.floor(s % 60)).padStart(2, "0")}s`;
const round = (x, d = 1) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);
const median = (a) => {
  if (!a.length) return null;
  const b = [...a].sort((x, y) => x - y);
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pct = (part, whole) => (whole ? round((100 * part) / whole) : null);

// The scene list a video was published with: the copy kept before any later test
// render, when there is one.
function propsOf(dir) {
  for (const name of ["props-published.json", "props.json"]) {
    const props = readJson(join(dir, "render", name));
    if (props) return props;
  }
  return null;
}

// What a scene shows, in a word or two, from render.mjs's props.
function kindOf(s) {
  if (s.kind === "footage") {
    const m = s.media ?? {};
    if (m.kind === "aerial") return "aerial zoom";
    if (m.kind === "change") return "before/after";
    if (m.kind === "earth" || m.kind === "flyover") return "flyover";
    if (m.parallax || m.kind === "photo" || m.kind === "image") return "photo";
    if (m.kind === "video") return "video clip";
    return `footage (${m.kind ?? "?"})`;
  }
  if (s.kind === "title") return s.backdrop || s.media ? "title over a shot" : "title card";
  if (s.kind === "photos") return `photos (${s.photos.layout}, ${s.photos.shots.length})`;
  return { website: "web page", document: "document card", chart: "chart", flow: "flow diagram", number: "big number", map: "map", compare: "side by side" }[s.kind] ?? s.kind;
}

// Where a scene's picture comes from, for scenes.md.
function whatOf(s, pick) {
  const host = (url) => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return url;
    }
  };
  switch (s.kind) {
    case "website":
      return `${host(s.website?.url ?? "")}${s.website?.archived ? ` (archived ${s.website.archived})` : ""}`;
    case "document":
      return `${s.document?.source ?? ""}: "${s.document?.heading ?? ""}"`;
    case "chart":
      return `${s.chart?.headline ?? ""}: ${s.chart?.title ?? ""}`;
    case "flow":
      return s.flow?.title ?? "";
    case "number":
      return `${s.number?.headline ?? ""} ${s.number?.label ?? ""}`;
    case "title":
      return `"${s.title?.text ?? ""}"`;
    case "map":
      return `${s.map?.style ?? ""}: ${(s.map?.points ?? []).map((p) => p.label).join(", ")}`;
    case "compare":
      return (s.panels ?? []).map((p) => `${p.place} (${p.label})`).join(" | ");
    case "photos":
      return (s.photos?.shots ?? []).map((p) => p.person ?? p.label ?? p.src.split("/").at(-1)).join(" | ");
    case "footage": {
      if (s.media?.kind === "change") return `${s.media.label ?? ""}, ${s.media.sublabel ?? ""}`;
      const p = pick ?? {};
      return [p.source, p.title ?? p.about, s.media?.credit].filter(Boolean).join(" · ");
    }
    default:
      return "";
  }
}

const wordText = (w) => w.text.toLowerCase().replace(/[^a-z0-9'’-]/g, "").replace(/['’]s$/, "");

/** Everything measurable about one rendered video. */
function measure(dir) {
  // As rendered: clips from meeting recordings move what follows them later.
  const timing = readJson(join(dir, "render", "timing.json")) ?? readJson(join(dir, "timing.json"));
  const props = propsOf(dir);
  if (!timing || !props) return null;
  const plan = readJson(join(dir, "scenes.json"));
  const listen = readJson(join(dir, "listen.json"));
  const fps = props.fps ?? 30;
  const narration = timing.duration;
  const scenes = props.scenes.filter((s) => s.kind !== "end").map((s) => ({ ...s, start: s.from / fps, seconds: s.frames / fps, label: kindOf(s) }));

  // Pace: words a minute and sentence lengths, as heard.
  const bySentence = new Map();
  for (const w of timing.words) if (/[a-z0-9]/i.test(w.text)) bySentence.set(w.sentence, [...(bySentence.get(w.sentence) ?? []), w]);
  const sentences = timing.sentences.map((s) => {
    const words = bySentence.get(s.id) ?? [];
    return { id: s.id, start: s.start, words: words.length, text: words.map((w) => w.text).join(" ") };
  });
  const lengths = sentences.map((s) => s.words);
  const firstPart = plan?.scenes?.[0]?.part;
  const hookIds = new Set(firstPart ? plan.scenes.filter((s) => s.part === firstPart).flatMap((s) => range(s.sentences)) : sentences.filter((s) => s.start < 45).map((s) => s.id));
  const hook = sentences.filter((s) => hookIds.has(s.id));
  const hookEnd = Math.max(...timing.sentences.filter((s) => hookIds.has(s.id)).map((s) => s.end));
  const firstQuestion = sentences.find((s) => /\?\s*$/.test(s.text));
  const firstNumber = timing.words.find((w) => /\d/.test(w.text));

  // Cuts and beats: when something new comes on screen.
  // Renders before cuts were marked count every new scene as one, unless it held the shot before.
  const marked = scenes.some((s) => "cut" in s);
  const cuts = scenes.filter((s) => (marked ? s.cut : !s.held)).map((s) => s.start);
  const beats = scenes.flatMap((s) => (s.beats ?? []).map((b) => ({ kind: b.kind, text: b.text ?? b.brand, at: (s.from + b.at) / fps })));
  const tags = beats.filter((b) => b.kind === "tag").map((b) => b.at);
  // Each photo after the first in a photo set comes in as a new picture.
  const landings = scenes.filter((s) => s.kind === "photos").flatMap((s) => s.photos.shots.slice(1).map((p) => s.start + p.at / fps));
  // A chart bar or a diagram's arrow coming in as it's said, too.
  const drawn = scenes.flatMap((s) => [...(s.chart?.points ?? []).map((p) => p.at), ...(s.flow?.moves ?? []).map((m) => m.at)].filter((t) => t != null).map((t) => s.start + t));
  // A clip from a meeting recording: its start and end, and each new line of its captions.
  const clipsShown = (props.clips ?? []).map((c) => ({ from: c.from / fps, to: (c.from + c.frames) / fps, lines: c.words.filter((w, i) => i === 0 || /[.?!]$/.test(c.words[i - 1].text)).map((w) => (c.from + w.at) / fps) }));
  const clipChanges = clipsShown.flatMap((c) => [c.from, c.to, ...c.lines.slice(1)]);
  const changes = [...cuts, ...landings, ...drawn, ...clipChanges, ...beats.map((b) => b.at)].sort((a, b) => a - b);
  const end = (b) => b ?? narration;
  const stretches = STRETCHES.map(([a, b]) => {
    const inside = scenes.filter((s) => s.start >= a && s.start < end(b));
    const n = changes.filter((t) => t >= a && t < end(b)).length;
    return {
      from: a,
      to: round(end(b)),
      averageScene: round(mean(inside.map((s) => s.seconds))),
      cuts: cuts.filter((t) => t >= a && t < end(b)).length,
      beats: beats.filter((x) => x.at >= a && x.at < end(b)).length,
      changeEvery: round((end(b) - a) / Math.max(1, n)),
    };
  });
  const gaps = (times) => {
    const t = [0, ...times, narration].sort((a, b) => a - b);
    return t
      .slice(1)
      .map((x, i) => ({ from: round(t[i]), to: round(x), seconds: round(x - t[i]) }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 5)
      .map((g) => ({ ...g, at: `${clock(g.from)}–${clock(g.to)}` }));
  };

  // Screen time by kind.
  const total = scenes.reduce((sum, s) => sum + s.seconds, 0);
  const share = {};
  for (const s of scenes) share[s.label] = (share[s.label] ?? 0) + s.seconds;
  const byKind = Object.fromEntries(Object.entries(share).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, pct(v, total)]));
  // A clip plays over whatever is underneath, so its time is real footage.
  const underClips = (s) => clipsShown.reduce((sum, c) => sum + Math.max(0, Math.min(s.start + s.seconds, c.to) - Math.max(s.start, c.from)), 0);
  const flat = scenes.filter((s) => FLAT.has(s.kind)).reduce((sum, s) => sum + s.seconds - underClips(s), 0);
  const flatRuns = [];
  for (const s of scenes) {
    const last = flatRuns.at(-1);
    if (!FLAT.has(s.kind)) continue;
    if (last && Math.abs(last.to - s.start) < 0.05) last.to = s.start + s.seconds;
    else flatRuns.push({ from: s.start, to: s.start + s.seconds });
  }
  const maps = scenes.filter((s) => s.kind === "map").reduce((sum, s) => sum + s.seconds, 0);
  const real = scenes.filter((s) => ["map", "compare", "footage", "photos"].includes(s.kind)).reduce((sum, s) => sum + s.seconds, 0) + scenes.filter((s) => FLAT.has(s.kind)).reduce((sum, s) => sum + underClips(s), 0);

  // The main place: the one the planner pointed the most scenes at.
  const places = {};
  for (const s of plan?.scenes ?? []) if (s.place) places[s.place] = (places[s.place] ?? 0) + 1;
  const mainPlace = Object.entries(places).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  let place = null;
  if (mainPlace) {
    const name = mainPlace.split(",")[0].toLowerCase().split(/\s+/);
    const words = timing.words;
    const mentions = [];
    for (let i = 0; i + name.length <= words.length; i++) if (name.every((n, k) => wordText(words[i + k]) === n)) mentions.push(words[i].start);
    const minutes = Math.ceil(narration / 60);
    const named = new Set(mentions.map((t) => Math.floor(t / 60)));
    place = { name: mainPlace, mentions: mentions.length, minutesNamingIt: `${named.size} of ${minutes}`, longestWithout: gaps(mentions).slice(0, 3) };
  }

  // The comment question.
  const question = sentences.find((s) => /\bcomments?\b/i.test(s.text));
  const comment = question
    ? { at: clock(question.start), seconds: round(question.start), share: pct(question.start, narration), secondsBeforeEnd: round(narration - question.start), text: question.text }
    : null;

  // Narration check: what it flagged, and whether the narration was voiced again
  // since. Its times are in the voiced narration; clips and cuts move them, so
  // each is shown at the matching word's time in the render.
  const voicedWords = readJson(join(dir, "timing.json"))?.words ?? [];
  const keyOf = (list) => {
    const seen = new Map();
    return list.map((w) => {
      const k = seen.get(w.sentence) ?? 0;
      seen.set(w.sentence, k + 1);
      return `${w.sentence}:${k}`;
    });
  };
  const renderedAt = new Map(keyOf(timing.words).map((k, i) => [k, timing.words[i].start]));
  const voicedKeys = keyOf(voicedWords);
  const renderTime = (t) => {
    const i = voicedWords.findIndex((w) => w.start >= t - 0.05);
    const at = i < 0 ? null : renderedAt.get(voicedKeys[i]);
    return at == null ? t : at + (t - voicedWords[i].start);
  };
  const voiced = existsSync(join(dir, "narration.wav")) ? statSync(join(dir, "narration.wav")).mtime : null;
  const flagged = (listen?.differences ?? []).filter((d) => d.verdict !== "fine");
  const listenCheck = listen
    ? {
        checkedAt: listen.checkedAt,
        voicedAgainSince: voiced ? voiced > new Date(listen.checkedAt) : null,
        flagged: flagged.map((d) => ({ at: clock(renderTime(d.at)), verdict: d.verdict, script: d.said?.script, heard: d.said?.heard, note: d.note, clip: d.clip ?? null })),
      }
    : null;

  return {
    title: timing.title,
    slug: timing.slug,
    duration: round(props.duration),
    narration: round(narration),
    pace: {
      wordsPerMinute: Math.round(timing.words.length / (narration / 60)),
      medianSentence: median(lengths),
      averageSentence: round(mean(lengths)),
      shortSentences: pct(lengths.filter((n) => n <= 6).length, lengths.length),
      longSentences: pct(lengths.filter((n) => n >= 25).length, lengths.length),
      hookSentences: hook.map((s) => s.words),
      hookEnds: clock(hookEnd),
      firstQuestion: firstQuestion ? clock(firstQuestion.start) : null,
      firstNumberSaid: firstNumber ? clock(firstNumber.start) : null,
    },
    shots: {
      scenes: scenes.length,
      averageScene: round(total / scenes.length),
      held: scenes.filter((s) => s.held).length,
      stretches,
      longestWithoutChange: gaps(changes).slice(0, 3),
    },
    beats: {
      tags: tags.length,
      labels: beats.filter((b) => b.kind === "label").length,
      logos: beats.filter((b) => b.kind === "logo").length,
      inHook: beats.filter((b) => b.at < hookEnd).length,
      longestWithoutTag: gaps(tags),
    },
    screen: {
      byKind,
      flat: pct(flat, total),
      realPictures: pct(real, total),
      maps: pct(maps, total),
      longestFlatRuns: flatRuns
        .map((r) => ({ at: `${clock(r.from)}–${clock(r.to)}`, seconds: round(r.to - r.from) }))
        .sort((a, b) => b.seconds - a.seconds)
        .slice(0, 5),
      firstScene: { kind: scenes[0].label, seconds: round(scenes[0].seconds) },
    },
    drawn: drawnReport(props.scenes, { fps, seconds: narration }),
    mainPlace: place,
    commentQuestion: comment,
    soundEffects: props.sfx?.length ?? 0,
    listenCheck,
  };
}

const range = ([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// Integrated loudness and range of a file, in LUFS and LU.
function loudness(file) {
  if (!existsSync(file)) return null;
  const run = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-i", file, "-vn", "-af", "ebur128=framelog=quiet", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const summary = run.stderr.slice(run.stderr.lastIndexOf("Summary:"));
  const i = summary.match(/I:\s*(-?[\d.]+) LUFS/);
  const lra = summary.match(/LRA:\s*(-?[\d.]+) LU/);
  return i ? { lufs: Number(i[1]), range: lra ? Number(lra[1]) : null } : null;
}

function ffmpeg(argv, what) {
  const run = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", ...argv], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`ffmpeg couldn't make ${what}: ${run.stderr}`);
}

// Stills and contact sheets, all from one pass through the video.
function stills(video, out, duration, phoneAt, fps = 30) {
  const frames = join(out, "frames");
  const sheets = join(out, "sheets");
  const tmp = join(out, ".tmp");
  for (const d of [frames, sheets, join(tmp, "first"), join(tmp, "later"), join(tmp, "whole"), join(tmp, "phone")]) mkdirSync(d, { recursive: true });
  const grid = `padding=6:margin=6:color=0x777777`;
  ffmpeg(
    [
      "-i",
      video,
      "-filter_complex",
      [
        `[0:v]split=4[a][b][c][d]`,
        // Every nth frame, so each still is exactly at its time (ffmpeg's fps filter
        // takes the frame from the middle of each step, seconds late).
        `[a]select='lt(t\\,${FIRST_FRAMES})*not(mod(n\\,${fps}))',scale=640:-2[first]`,
        `[b]select='not(mod(n\\,${LATER_STEP * fps}))',scale=640:-2[later]`,
        `[c]select='lt(t\\,60)*not(mod(n\\,${3 * fps}))',scale=480:-2,tile=5x4:${grid}[minute]`,
        `[d]select='not(mod(n\\,${SHEET_STEP * fps}))',scale=480:-2,tile=4x4:${grid}[whole]`,
      ].join(";"),
      ...["-map", "[first]", "-fps_mode", "vfr", "-start_number", "0", "-q:v", "4", join(tmp, "first", "%04d.jpg")],
      ...["-map", "[later]", "-fps_mode", "vfr", "-start_number", "0", "-q:v", "4", join(tmp, "later", "%04d.jpg")],
      ...["-map", "[minute]", "-fps_mode", "vfr", "-frames:v", "1", "-q:v", "3", join(sheets, "first-minute-every-3s.jpg")],
      ...["-map", "[whole]", "-fps_mode", "vfr", "-start_number", "0", "-q:v", "3", join(tmp, "whole", "%02d.jpg")],
    ],
    "the stills",
  );
  // Each still named by its time.
  for (const f of readdirSync(join(tmp, "first"))) renameSync(join(tmp, "first", f), join(frames, `t${stamp(Number(f.slice(0, 4)))}.jpg`));
  for (const f of readdirSync(join(tmp, "later"))) {
    const t = Number(f.slice(0, 4)) * LATER_STEP;
    if (t >= FIRST_FRAMES && t < duration) renameSync(join(tmp, "later", f), join(frames, `t${stamp(t)}.jpg`));
  }
  const per = 16 * SHEET_STEP;
  const wholeSheets = [];
  for (const f of readdirSync(join(tmp, "whole")).sort()) {
    const n = Number(f.slice(0, 2));
    const name = `whole-${n + 1}-${stamp(n * per)}-to-${stamp(Math.min(duration, (n + 1) * per - SHEET_STEP))}-every-${SHEET_STEP}s.jpg`;
    renameSync(join(tmp, "whole", f), join(sheets, name));
    wholeSheets.push(name);
  }
  // A few screens as a phone shows them: 390 px wide.
  phoneAt.forEach((p, i) => ffmpeg(["-ss", String(p.at), "-i", video, "-frames:v", "1", "-vf", "scale=390:-2", "-q:v", "3", join(tmp, "phone", `${String(i).padStart(2, "0")}.jpg`)], "a phone-width still"));
  if (phoneAt.length) {
    const cols = Math.min(4, phoneAt.length);
    ffmpeg(["-framerate", "1", "-i", join(tmp, "phone", "%02d.jpg"), "-vf", `tile=${cols}x${Math.ceil(phoneAt.length / cols)}:${grid}`, "-frames:v", "1", "-q:v", "3", join(sheets, "phone-width-390px.jpg")], "the phone sheet");
  }
  spawnSync("rm", ["-rf", tmp]);
  return wholeSheets;
}

// The screens worth checking at phone size: the opening, and the first of each
// kind of screen that's mostly words.
function phoneScreens(m, props) {
  const fps = props.fps ?? 30;
  const scenes = props.scenes.filter((s) => s.kind !== "end");
  const picks = [{ at: 0.5, what: "the first frame" }];
  const firstTag = scenes.flatMap((s) => (s.beats ?? []).filter((b) => b.kind === "tag").map((b) => ({ at: (s.from + b.at) / fps + 1, what: `a tag ("${b.text}")` })))[0];
  if (firstTag) picks.push(firstTag);
  for (const kind of ["website", "document", "flow", "chart", "map", "title", "number"]) {
    const s = scenes.find((x) => x !== scenes[0] && x.kind === kind && !(kind === "title" && (x.backdrop || x.media)));
    if (s) picks.push({ at: (s.from + s.frames * 0.75) / fps, what: kindOf(s) });
  }
  return picks.slice(0, 8);
}

function scenesMarkdown(dir, props, plan, footage) {
  const fps = props.fps ?? 30;
  const narrationOf = new Map((plan?.scenes ?? []).map((s) => [s.id, s.narration]));
  const partOf = new Map((plan?.scenes ?? []).map((s) => [s.id, s.part]));
  const pickOf = new Map((footage?.scenes ?? []).map((s) => [s.id, s.pick]));
  const lines = ["# Scenes", "", "Every scene as rendered: its time, what kind of screen it is, where the picture comes from, the beats over it, and its narration.", ""];
  let part = null;
  for (const s of props.scenes) {
    if (s.kind === "end") continue;
    if (partOf.get(s.id) && partOf.get(s.id) !== part) {
      part = partOf.get(s.id);
      lines.push(`## ${part}`, "");
    }
    const from = s.from / fps;
    const beats = (s.beats ?? []).map((b) => `${b.kind} "${b.text ?? b.brand}"${b.note ? ` (${b.note})` : ""} at ${clock(from + b.at / fps)}`);
    const flags = [s.held && "holds the shot before", s.continues && "continues the shot before"].filter(Boolean);
    lines.push(
      `- **${clock(from)}–${clock(from + s.frames / fps)}** scene ${s.id}, ${kindOf(s)}${flags.length ? ` (${flags.join(", ")})` : ""}: ${whatOf(s, pickOf.get(s.id))}`,
      ...(beats.length ? [`  - beats: ${beats.join("; ")}`] : []),
      ...(narrationOf.get(s.id) ? [`  - says: ${narrationOf.get(s.id)}`] : []),
    );
  }
  writeFileSync(join(dir, "scenes.md"), `${lines.join("\n")}\n`);
}

function metricsMarkdown(m, others, sheets) {
  const all = [m, ...others];
  const row = (name, get) => `| ${name} | ${all.map((x) => get(x) ?? "–").join(" | ")} |`;
  const pctOf = (v) => (v == null ? null : `${v}%`);
  const sec = (v) => (v == null ? null : `${v} s`);
  const stretch = (x, i) => x.shots.stretches[i];
  const lines = [
    `# Measurements: ${m.title}`,
    "",
    `Made ${new Date().toISOString().slice(0, 16).replace("T", " ")} by \`npm run review\`, from timing.json, render/props.json, beats and listen.json. The first column is this video; the others are the channel's earlier renders.`,
    "",
    `| | ${all.map((x) => x.title).join(" | ")} |`,
    `|---|${all.map(() => "---").join("|")}|`,
    row("Length", (x) => clock(x.duration)),
    row("Words a minute", (x) => x.pace.wordsPerMinute),
    row("Median sentence (words)", (x) => x.pace.medianSentence),
    row("Sentences of 6 words or fewer", (x) => pctOf(x.pace.shortSentences)),
    row("Sentences of 25 words or more", (x) => pctOf(x.pace.longSentences)),
    row("Hook sentences (words)", (x) => x.pace.hookSentences.join(", ")),
    row("Hook ends", (x) => x.pace.hookEnds),
    row("First number said", (x) => x.pace.firstNumberSaid),
    row("First question", (x) => x.pace.firstQuestion),
    row("First screen", (x) => `${x.screen.firstScene.kind} (${x.screen.firstScene.seconds} s)`),
    row("Average scene", (x) => sec(x.shots.averageScene)),
    ...STRETCHES.map(([a, b], i) => row(`Change (cut or beat) every, ${clock(a)}–${b == null ? "end" : clock(b)}`, (x) => sec(stretch(x, i).changeEvery))),
    ...STRETCHES.map(([a, b], i) => row(`Average scene, ${clock(a)}–${b == null ? "end" : clock(b)}`, (x) => sec(stretch(x, i).averageScene))),
    row("Longest with no cut or beat", (x) => x.shots.longestWithoutChange[0] && `${x.shots.longestWithoutChange[0].seconds} s at ${x.shots.longestWithoutChange[0].at}`),
    row("Tags / labels / logos", (x) => `${x.beats.tags} / ${x.beats.labels} / ${x.beats.logos}`),
    row("Beats in the hook", (x) => x.beats.inHook),
    row("Longest with no number tag", (x) => x.beats.longestWithoutTag[0] && `${x.beats.longestWithoutTag[0].seconds} s at ${x.beats.longestWithoutTag[0].at}`),
    row("Drawn scenes", (x) => x.drawn && `${x.drawn.count} (${x.drawn.share}% of the video)`),
    row("Longest without a drawn scene", (x) => x.drawn?.longest && `${x.drawn.longest.seconds} s at ${x.drawn.longest.at}`),
    row("Pictures shown more than twice", (x) => x.drawn && x.drawn.repeats.length),
    row("Flat screens (pages, cards, charts, titles)", (x) => pctOf(x.screen.flat)),
    row("Real pictures (footage, aerials, maps)", (x) => pctOf(x.screen.realPictures)),
    row("Maps", (x) => pctOf(x.screen.maps)),
    row("Longest run of flat screens", (x) => x.screen.longestFlatRuns[0] && `${x.screen.longestFlatRuns[0].seconds} s at ${x.screen.longestFlatRuns[0].at}`),
    row("Main place", (x) => x.mainPlace?.name),
    row("Minutes that name it", (x) => x.mainPlace?.minutesNamingIt),
    row("Longest without naming it", (x) => x.mainPlace?.longestWithout[0] && `${x.mainPlace.longestWithout[0].seconds} s at ${x.mainPlace.longestWithout[0].at}`),
    row("Comment question", (x) => x.commentQuestion && `${x.commentQuestion.at} (${x.commentQuestion.secondsBeforeEnd} s before the end)`),
    row("Sound effects", (x) => x.soundEffects),
    "",
    "## Screen time by kind (this video)",
    "",
    ...Object.entries(m.screen.byKind).map(([k, v]) => `- ${k}: ${v}%`),
    "",
    "## Longest stretches (this video)",
    "",
    `- With no cut or beat: ${m.shots.longestWithoutChange.map((g) => `${g.at} (${g.seconds} s)`).join(", ")}`,
    `- With no number tag: ${m.beats.longestWithoutTag.map((g) => `${g.at} (${g.seconds} s)`).join(", ")}`,
    `- Of flat screens in a row: ${m.screen.longestFlatRuns.map((g) => `${g.at} (${g.seconds} s)`).join(", ")}`,
    ...(m.drawn ? drawnLines(m.drawn).map((l) => `- ${l}`) : []),
    ...(m.mainPlace ? [`- Without naming ${m.mainPlace.name}: ${m.mainPlace.longestWithout.map((g) => `${g.at} (${g.seconds} s)`).join(", ")}`] : []),
    "",
  ];
  if (m.loudness) {
    const l = m.loudness;
    lines.push(
      "## Loudness (this video)",
      "",
      `- The mix: ${l.mix?.lufs ?? "?"} LUFS, range ${l.mix?.range ?? "?"} LU (YouTube plays at -14).`,
      ...(l.voice && l.music
        ? [`- Music ${l.music.lufs} LUFS against the narration's ${l.voice.lufs} (mono, so ${round(l.voice.lufs + 3)} as heard on two speakers): the music sits about ${round(l.voice.lufs + 3 - l.music.lufs)} dB under the voice.`]
        : []),
      "",
    );
  }
  if (m.listenCheck) {
    const c = m.listenCheck;
    lines.push(
      "## Narration check (this video)",
      "",
      c.flagged.length
        ? `${c.flagged.length} flagged by npm run listen${c.voicedAgainSince ? " (the narration was voiced again after the check, so some may be fixed)" : ", not voiced again since"}. Clips are in listen/; a person has to listen, since the reviewer can't hear:`
        : "Nothing flagged.",
      ...c.flagged.map((d) => `- ${d.at} ${d.verdict}: ${d.note ?? ""}${d.clip ? ` (${d.clip})` : ""}`),
      "",
    );
  }
  lines.push(
    "## Pictures",
    "",
    "- `frames/`: a still every second to 1:30, then every 15 s, named by time.",
    "- `sheets/first-minute-every-3s.jpg`: 0:00 to 0:57, 3 s apart, left to right and top to bottom, 5 to a row.",
    ...sheets.whole.map((s) => `- \`sheets/${s}\`: 4 to a row, 20 s apart.`),
    ...(sheets.phone.length ? [`- \`sheets/phone-width-390px.jpg\`, in order: ${sheets.phone.map((p) => `${clock(p.at)} ${p.what}`).join("; ")}.`] : []),
    "- `scenes.md`: every scene, with its source and narration.",
    "",
  );
  return `${lines.join("\n")}\n`;
}

async function main() {
  const video = await findVideo(query, "Review");
  const dir = videoDir(video.slug);
  const mp4 = join(dir, "render", `${video.slug}.mp4`);
  if (!existsSync(mp4)) throw new Error(`There's no render of "${video.title}" yet. Run npm run render first.`);
  const out = join(dir, "review");
  const rendered = statSync(mp4).mtime.toISOString();
  const before = readJson(join(out, "metrics.json"));
  if (before?.rendered === rendered && !force) {
    console.log(`The review material for "${video.title}" is up to date with its render (media/${video.slug}/review/). Add --force to make it again.`);
    return;
  }

  // Keep the last run, and any review written from it.
  if (existsSync(out)) {
    const old = readdirSync(out).filter((f) => f !== "earlier");
    if (old.length) {
      const keep = join(out, "earlier", new Date().toISOString().slice(0, 16).replace(/[-:T]/g, ""));
      mkdirSync(keep, { recursive: true });
      for (const f of old) renameSync(join(out, f), join(keep, f));
      console.log(`The last review moved to review/earlier/${keep.split("/").at(-1)}/.`);
    }
  }
  mkdirSync(out, { recursive: true });

  console.log(`Measuring "${video.title}"...`);
  const m = measure(dir);
  if (!m) throw new Error(`"${video.title}" needs timing.json and render/props.json.`);
  m.rendered = rendered;
  console.log("  Loudness of the mix, narration and music...");
  m.loudness = { mix: loudness(mp4), voice: loudness(join(dir, "narration.wav")), music: loudness(join(dir, "music.wav")) };

  // The channel's other rendered videos, to compare with.
  const others = readdirSync(MEDIA, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== video.slug)
    .map((d) => measure(join(MEDIA, d.name)))
    .filter(Boolean);

  const props = propsOf(dir);
  const phone = phoneScreens(m, props);
  console.log(`  Stills and contact sheets (one pass through the ${clock(m.duration)} video)...`);
  const whole = stills(mp4, out, m.duration, phone, props.fps ?? 30);
  scenesMarkdown(out, props, readJson(join(dir, "scenes.json")), readJson(join(dir, "footage.json")));
  writeFileSync(join(out, "metrics.json"), `${JSON.stringify({ ...m, earlier: others }, null, 2)}\n`);
  writeFileSync(join(out, "metrics.md"), metricsMarkdown(m, others, { whole, phone }));

  const frames = readdirSync(join(out, "frames")).length;
  console.log(`
Done: media/${video.slug}/review/
  ${frames} stills, ${whole.length + 2} contact sheets, scenes.md, metrics.md
  Pace: ${m.pace.wordsPerMinute} words a minute, median sentence ${m.pace.medianSentence} words; something new every ${m.shots.stretches[0].changeEvery} s in the first 30 s, every ${m.shots.stretches[3].changeEvery} s from 3:00
  Flat screens: ${m.screen.flat}% of the video; maps ${m.screen.maps}%${m.mainPlace?.longestWithout[0] ? `; ${m.mainPlace.name} goes unnamed for up to ${round(m.mainPlace.longestWithout[0].seconds / 60)} minutes (${m.mainPlace.longestWithout[0].at})` : ""}
  Compared with: ${others.map((o) => o.title).join("; ") || "nothing yet"}
  Next: ask Claude Code for the youtube-reviewer agent's review; it writes review/review.md.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
