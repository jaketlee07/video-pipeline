// Where each video is and what comes next. Read-only: it looks at the files in
// media/<slug>/ and the Notion row, and runs nothing.
//
//   npm run status                 every video under way (and the latest ones up),
//                                  each with its next step, plus the channel review
//   npm run status -- "walmart"    one video stage by stage: done, out of date (an
//                                  input changed after it ran) or not yet; what it
//                                  has cost so far (media/<slug>/runs.jsonl, from
//                                  src/ledger.mjs); the fixes logged in fixes.md;
//                                  and the next step
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readRuns } from "./ledger.mjs";
import { allVideos } from "./notion.mjs";
import { channelReviewStatus, snapshots } from "./performance.mjs";
import { allShorts, shortsOf } from "./shorts-list.mjs";
import { PROPOSALS_PATH, waitingGraphics } from "./graphics-proposals.mjs";
import { pitchTitle } from "./paths.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));

// When a video went up, from the latest performance snapshot, or null.
function publishedAt(video) {
  const id = video.link?.match(/(?:youtu\.be\/|v=)([\w-]{11})/)?.[1];
  return (id && snapshots().at(-1)?.snapshot.videos.find((v) => v.id === id)?.published) ?? null;
}

const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);
// The pitch (npm run pitch) and the claims log (npm run claims), when there are any.
const pitchOf = (dir) => readJson(join(dir, "pitch", "pitch.json"));
function claimsOf(dir) {
  const log = readJson(join(dir, "claims.json"));
  if (!log) return null;
  const all = log.paragraphs.flatMap((p) => p.claims);
  return { all: all.length, blocking: all.filter((c) => ["mismatch", "unsourced"].includes(c.status)).length, uncertain: all.filter((c) => c.status === "uncertain").length };
}
const ORDER = ["Idea", "Go", "Script Ready", "Approved", "Rendering", "Review", "Scheduled", "Published"];
const UP = ["Scheduled", "Published"];
const RECENT_UP = 2; // published videos shown in the overview
// The checks after upload (npm run checkup): each is due from `from` days old and
// can still be made until `until`.
const CHECKS = [
  { label: "48h", from: 2, until: 3.5 },
  { label: "7d", from: 7, until: 10 },
  { label: "28d", from: 28, until: 35 },
];

const when = (ms) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const mtime = (path) => (existsSync(path) ? statSync(path).mtimeMs : null);
const COMMON = new Set("a an and are at did do does for how in is it its of on the to what when why with town towns city cities".split(" "));
// The shortest way to name a video to the other npm commands: its longest
// distinctive word that no other row's title has, else the whole title.
function nameOf(video, titles) {
  const words = video.title.toLowerCase().replace(/[^\w\s-]/g, "").split(/\s+/).filter((w) => w.length > 2 && !COMMON.has(w));
  const unique = words.sort((a, b) => b.length - a.length).find((w) => titles.filter((t) => t.toLowerCase().includes(w)).length === 1);
  return `"${unique ?? video.title.replace(/"/g, "")}"`;
}

// The video's files, each with when it last changed (null when missing).
function files(dir, slug) {
  const f = (rel) => mtime(join(dir, rel));
  return {
    brief: f("brief.md"),
    script: f("script-draft.md"),
    scenes: f("scenes.json"),
    narrationText: f("narration.txt"),
    narration: f("narration.wav"),
    listen: f("listen.json"),
    photoSources: f("photos/sources.json"),
    photoLibrary: f("photos/library.json"),
    clipSources: f("clips/sources.json"),
    clips: f("clips/clips.json"),
    footage: f("footage.json"),
    earthDir: f("earth-studio"),
    earth: f("earth.json"),
    edits: f("edits.json"),
    beats: f("beats.json"),
    graphics: f("graphics.json"),
    music: f("music.wav"),
    render: f(`render/${slug}.mp4`),
    metrics: f("review/metrics.md"),
    review: f("review/review.md"),
    upload: f("package/upload.txt"),
  };
}

// The newest of `inputs` that changed after `output`, by name, or null.
function newerInput(output, inputs) {
  const changed = Object.entries(inputs).filter(([, t]) => t && output && t > output + 1000);
  return changed.length ? changed.sort((a, b) => b[1] - a[1])[0][0] : null;
}

// The reviewer's hard checks: rows of its table marked **Fail…**.
function reviewChecks(path) {
  if (!existsSync(path)) return null;
  const rows = readFileSync(path, "utf8").split("\n").filter((l) => /^\|[^|]+\|\s*\*\*(Pass|Fail)/i.test(l));
  if (!rows.length) return null;
  const failed = rows.filter((l) => /^\|[^|]+\|\s*\*\*Fail/i.test(l)).map((l) => l.split("|")[1].trim());
  return { total: rows.length, failed };
}

// The last review written before the newest `npm run review` moved it to earlier/.
function lastReview(dir) {
  const earlier = join(dir, "review", "earlier");
  if (!existsSync(earlier)) return null;
  const stamps = readdirSync(earlier).filter((d) => existsSync(join(earlier, d, "review.md"))).sort();
  const last = stamps.at(-1);
  return last ? { path: join(earlier, last, "review.md"), at: mtime(join(earlier, last, "review.md")) } : null;
}

function seconds(path) {
  try {
    return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], { stdio: ["ignore", "pipe", "ignore"] }).toString());
  } catch {
    return null;
  }
}

function fixCount(dir) {
  const path = join(dir, "fixes.md");
  if (!existsSync(path)) return 0;
  return readFileSync(path, "utf8").split("\n").filter((l) => /^- \d{4}-\d{2}-\d{2}/.test(l)).length;
}

function costs(slug) {
  const runs = readRuns(slug);
  if (!runs.length) return null;
  return {
    runs: runs.length,
    since: runs[0].at,
    claudeUsd: runs.reduce((sum, r) => sum + (r.claudeUsd ?? 0), 0),
    geminiUsd: runs.reduce((sum, r) => sum + (r.geminiUsd ?? 0), 0),
    credits: runs.reduce((sum, r) => sum + (r.elevenCredits ?? 0), 0),
    estimated: runs.some((r) => r.creditsEstimated),
  };
}

// Each stage: [mark, name, detail]. Marks: ✓ done, ! out of date, · not yet, – not used.
// `next` is the first stage that isn't done, as { who, what }.
function stages(video, dir, titles) {
  const t = files(dir, video.slug);
  const rows = [];
  let next = null;
  const add = (mark, name, detail, step) => {
    rows.push([mark, name, detail]);
    if (!next && step && mark !== "✓" && mark !== "–") next = step;
  };
  const words = nameOf(video, titles);
  const status = ORDER.indexOf(video.status);

  // Topic and script, from Notion.
  if (status <= 1) {
    const pitch = pitchOf(dir);
    if (pitch) add("✓", "Pitch", `${pitch.verdict}: "${pitchTitle(pitch)}"`);
    else add("·", "Pitch", "no angles, material check, or title and thumbnail yet", { who: "Claude", what: `npm run pitch -- ${words} (about $1.50)` });
  }
  if (status <= 0) add("·", "Topic", "an Idea in Notion", { who: "You", what: `Read the Pitch (Notion, or npm run show -- ${words} pitch), and mark the row Go if it's worth making (Notion, or ! npm run go -- ${words}).` });
  else add("✓", "Topic", "marked Go");
  if (status <= 1) add("·", "Brief and script", "not drafted", { who: "Claude", what: `npm run draft -- ${words} (needs a channel review from the last 7 days)` });
  else add("✓", "Brief and script", t.script ? when(t.script) : "on the Notion page");
  if (status === 2 || (status === 3 && !t.narration)) {
    const claims = claimsOf(dir);
    if (!claims) add("·", "Claims log", "not checked", { who: "Claude", what: `npm run claims -- ${words} (cents to a dollar)` });
    else if (claims.blocking) add("!", "Claims log", `${claims.blocking} of ${claims.all} claims ❌`, { who: "You", what: `Fix the ❌ claims (Claims on the Notion page, or npm run show -- ${words} claims), then npm run claims -- ${words}, which checks only what changed.` });
    else add("✓", "Claims log", `${claims.all} claims, none ❌${claims.uncertain ? `, ${claims.uncertain} ⚠️ to look at` : ""}`);
  }
  if (status === 2) add("·", "Your approval", "script waiting in Notion", { who: "You", what: `Fact-check the brief, read the script, and set the row to Approved: checkpoint 1 (Notion, or ! npm run approve -- ${words}).` });
  else if (status > 2) add("✓", "Your approval", "Approved");

  if (status >= 3) {
    // The creative director, then scenes and voice.
    const direction = readJson(join(dir, "direction.json"));
    if (direction) add("✓", "Direction", `${direction.signature?.name ?? "written"}${direction.newDevices?.length ? `; ${direction.newDevices.length} new device${direction.newDevices.length === 1 ? "" : "s"} proposed` : ""}`);
    else add("·", "Direction", "not yet (npm run scenes makes it first)");
    if (!t.scenes) add("·", "Scenes", "not planned", { who: "Claude", what: `npm run scenes -- ${words}` });
    else add("✓", "Scenes", when(t.scenes));
    const voiceStale = newerInput(t.narration, { "narration.txt": t.narrationText });
    if (!t.narration) add("·", "Voice", "not voiced", t.scenes && { who: "Claude, with your OK on credits", what: `npm run voice -- ${words}` });
    else add(voiceStale ? "!" : "✓", "Voice", voiceStale ? "narration.txt changed since" : when(t.narration), voiceStale && { who: "Claude, with your OK on credits", what: `npm run voice -- ${words} (only changed paragraphs are paid for)` });
    if (t.narration) {
      const listenStale = !t.listen || t.listen + 1000 < t.narration;
      add(listenStale ? "!" : "✓", "Narration check", listenStale ? "not run on this narration" : "flags to hear in listen.json", listenStale && { who: "Claude", what: `npm run listen -- ${words}, then you listen to what it flags` });
    }

    // Real people and voices (only when the video uses them).
    if (t.photoSources) {
      const stale = !t.photoLibrary || t.photoLibrary + 1000 < t.photoSources;
      add(stale ? "!" : "✓", "Photo library", stale ? "photos/sources.json changed" : when(t.photoLibrary), stale && { who: "Claude", what: `npm run library -- ${words}` });
    } else add("–", "Photo library", "none");
    if (t.clipSources) {
      const stale = !t.clips || t.clips + 1000 < t.clipSources;
      const n = t.clips ? JSON.parse(readFileSync(join(dir, "clips/clips.json"), "utf8")).length : 0;
      add(stale ? "!" : "✓", "Meeting clips", stale ? "clips/sources.json changed" : `${n} clip${n === 1 ? "" : "s"}`, stale && { who: "Claude", what: `npm run clips -- ${words}, then you listen to each clip` });
    } else add("–", "Meeting clips", "none");

    // Footage.
    const footageStale = newerInput(t.footage, { "scenes.json": t.scenes, "photos/library.json": t.photoLibrary });
    if (!t.footage) add("·", "Footage", "not gathered", t.scenes && { who: "Claude", what: `npm run footage -- ${words} (about $0.90)` });
    else add(footageStale ? "!" : "✓", "Footage", footageStale ? `${footageStale} changed since` : when(t.footage), footageStale && { who: "Claude", what: `npm run footage -- ${words}` });
    if (t.earthDir) add(t.earth ? "✓" : "·", "Earth flyovers", t.earth ? when(t.earth) : "project made, render not cut yet", !t.earth && { who: "You", what: "Render the Earth Studio project, download it into earth-studio/, then npm run earth." });

    // Render.
    const renderStale = newerInput(t.render, {
      "scenes.json": t.scenes,
      "narration.wav": t.narration,
      "footage.json": t.footage,
      "edits.json": t.edits,
      "clips/clips.json": t.clips,
      "earth.json": t.earth,
      "beats.json": t.beats,
      "graphics.json": t.graphics,
      "music.wav": t.music,
    });
    if (!t.render) add("·", "Render", "not rendered", t.narration && t.footage && { who: "Claude", what: `npm run render -- ${words} (20–30 minutes)` });
    else {
      const length = seconds(join(dir, "render", `${video.slug}.mp4`));
      add(renderStale ? "!" : "✓", "Render", `${length ? `${clock(length)}, ` : ""}${when(t.render)}${renderStale ? `; ${renderStale} changed since` : ""}`, renderStale && { who: "Claude", what: `npm run render -- ${words}` });
    }

    // Review.
    if (t.render) {
      const measured = t.metrics && t.metrics + 1000 >= t.render;
      if (measured) add("✓", "Measurements", when(t.metrics));
      else add(UP.includes(video.status) ? "–" : "·", "Measurements", "not made for this render", { who: "Claude", what: `npm run review -- ${words}` });
      const reviewed = t.review && t.review + 1000 >= t.render;
      const checks = reviewed ? reviewChecks(join(dir, "review", "review.md")) : null;
      if (reviewed) {
        const detail = checks ? (checks.failed.length ? `${checks.failed.length} of ${checks.total} checks failed: ${checks.failed.join(", ")}` : `all ${checks.total} checks pass`) : when(t.review);
        add(checks?.failed.length ? "!" : "✓", "Reviewer", detail, checks?.failed.length && { who: "Claude", what: "Fix what the review lists (the fix-video skill), log each fix in fixes.md, render again." });
      } else {
        const last = lastReview(dir);
        const lastChecks = last && reviewChecks(last.path);
        const detail = last ? `not run on this render (last: ${when(last.at)}${lastChecks ? `, ${lastChecks.failed.length} of ${lastChecks.total} failed` : ""})` : "not run";
        add(UP.includes(video.status) ? "–" : "·", "Reviewer", detail, measured && { who: "Claude", what: "Ask Claude Code for the youtube-reviewer agent's review of this render." });
      }
      if (!UP.includes(video.status)) add("·", "Your watch", "checkpoint 2", { who: "You", what: `Watch the render with the review beside you (npm run watch -- ${words}).` });
      else add("✓", "Your watch", "done");
    }

    // Package and upload.
    if (t.render) {
      const packaged = t.upload && t.upload + 1000 >= t.render;
      add(packaged ? "✓" : t.upload ? "!" : "·", "Package", packaged ? when(t.upload) : t.upload ? "made before the latest render" : "not made", !packaged && { who: "Claude", what: `npm run package -- ${words} (about $0.15)` });
    }
  }
  if (UP.includes(video.status)) {
    add("✓", "On YouTube", `${video.status}${video.link ? ` · ${video.link}` : ""}`);
    // Once a video is up, only its checks are next steps; files changed since
    // (a test on its render, say) don't call for a new render.
    next = null;
    const published = publishedAt(video);
    if (!published) add("–", "Checks after upload", "dated once a performance snapshot has the video (npm run performance)");
    else {
      const age = (Date.now() - Date.parse(published)) / 86400000;
      const parts = CHECKS.map((c) => {
        if (existsSync(join(dir, "checks", `${c.label}.md`))) return { c, state: "done", text: `${c.label} ✓` };
        if (age >= c.from && age <= c.until) return { c, state: "due", text: `${c.label} due now` };
        if (age > c.until) return { c, state: "missed", text: `${c.label} missed` };
        return { c, state: "later", text: `${c.label} on ${when(Date.parse(published) + c.from * 86400000).split(",")[0]}` };
      });
      const dueNow = parts.find((x) => x.state === "due");
      const allDone = parts.every((x) => x.state === "done" || x.state === "missed");
      const check = dueNow && { who: "Claude", what: `npm run checkup -- ${words}, then the checkup skill (comments, replies to draft, tests to grade)` };
      add(dueNow ? "·" : allDone ? "✓" : "–", "Checks after upload", parts.map((x) => x.text).join(" · "), check);
      next = check || null;
    }
  }
  else if (status >= 3 && t.upload) add("·", "On YouTube", "not uploaded", { who: "You", what: "Upload from package/upload.txt, then send Claude the link for the Notion row." });

  return { rows, next };
}

const shortLine = (s) => `  ${s.name}  ·  ${s.next.done}${s.id ? `  ·  https://youtube.com/shorts/${s.id}` : ""}${s.next.who ? `\n    next (${s.next.who}): ${s.next.what}` : ""}`;

async function detail(video, titles) {
  const dir = join(MEDIA, video.slug);
  const { rows, next } = stages(video, dir, titles);
  const width = Math.max(...rows.map((r) => r[1].length));
  console.log(`\n${video.title}  ·  ${video.status ?? "no status"}`);
  console.log(`media/${video.slug}/\n`);
  for (const [mark, name, text] of rows) console.log(`  ${mark} ${name.padEnd(width)}  ${text}`);
  console.log("\n  ✓ done   ! out of date   · not yet   – not used");

  const shorts = shortsOf(video.slug);
  if (shorts.length) console.log(`\nShorts:\n${shorts.map(shortLine).join("\n")}`);

  const c = costs(video.slug);
  console.log(
    c
      ? `\nSpent since ${when(Date.parse(c.since))} (${c.runs} run${c.runs === 1 ? "" : "s"} logged): about $${c.claudeUsd.toFixed(2)} of Claude API, ${c.geminiUsd ? `$${c.geminiUsd.toFixed(2)} of Gemini API, ` : ""}${c.credits.toLocaleString("en-US")} ElevenLabs credits${c.estimated ? " (some estimated)" : ""}. Claude Code chat work isn't counted.`
      : "\nSpent: nothing logged yet (runs are logged from Dec 3, 2026 on, in runs.jsonl).",
  );
  const fixes = fixCount(dir);
  console.log(`Fixes logged by hand: ${fixes} (fixes.md)`);
  console.log(next ? `\nNext (${next.who}): ${next.what}` : "\nNext: nothing. It's done.");
}

async function overview(videos) {
  const active = videos.filter((v) => v.status && !["Idea", ...UP].includes(v.status));
  const ideaRows = videos.filter((v) => v.status === "Idea");
  const ideas = `${ideaRows.length}${ideaRows.length ? ` (${ideaRows.filter((v) => pitchOf(join(MEDIA, v.slug))).length} pitched)` : ""}`;
  const review = await channelReviewStatus().catch((err) => ({ ok: false, message: err.message }));

  console.log(`\nChannel review: ${review.ok ? "✓" : "!"} ${review.message}`);
  console.log(`\nUnder way (${active.length}):`);
  if (!active.length) console.log("  none. Mark an idea Go in Notion to start one.");
  for (const v of active) {
    const { next } = stages(v, join(MEDIA, v.slug), videos.map((x) => x.title));
    console.log(`  ${v.title}  ·  ${v.status}`);
    console.log(`    next (${next?.who ?? "-"}): ${next?.what ?? "nothing"}`);
  }
  // Every video on YouTube with a check due, plus the latest ones.
  const titles = videos.map((x) => x.title);
  // Newest first, by the date in the latest snapshot; a video it doesn't have yet
  // (just uploaded) counts as newest.
  const up = videos.filter((v) => UP.includes(v.status));
  const age = new Map(up.map((v) => [v, -(Date.parse(publishedAt(v) ?? "") || Infinity)]));
  const onYouTube = up
    .sort((a, b) => age.get(a) - age.get(b))
    .map((v) => ({ v, next: stages(v, join(MEDIA, v.slug), titles).next }));
  const shown = onYouTube.filter((x, i) => i < RECENT_UP || x.next);
  console.log(`\nOn YouTube (${onYouTube.length}; the latest ${RECENT_UP}, and any with a check due):`);
  for (const { v, next } of shown) {
    console.log(`  ${v.title}  ·  ${v.status}${v.link ? `  ·  ${v.link}` : ""}`);
    if (next) console.log(`    next (${next.who}): ${next.what}`);
  }
  const shorts = allShorts();
  const making = shorts.filter((s) => s.next.who);
  if (shorts.length) console.log(`\nShorts (${shorts.length - making.length} on YouTube, ${making.length} under way):${making.length ? `\n${making.map((s) => shortLine({ ...s, name: `${s.name} (${s.slug})` })).join("\n")}` : ""}`);
  console.log(`\nIdeas waiting in Notion: ${ideas}`);
  const waiting = waitingGraphics();
  if (waiting.length) console.log(`New graphics waiting for your yes: ${waiting.length} (${waiting.map((p) => p.name).join(", ")}): ${PROPOSALS_PATH}`);
  console.log(`\nOne video in detail: npm run status -- "<title words>"`);
}

async function main() {
  const query = process.argv.slice(2).filter((a) => !a.startsWith("--")).join(" ").toLowerCase();
  const videos = await allVideos();
  if (!query) return overview(videos);
  const words = query.split(/\s+/);
  const matches = videos.filter((v) => v.slug === query || words.every((w) => v.title.toLowerCase().includes(w) || v.slug.includes(w)));
  if (!matches.length) throw new Error(`No video with "${query}" in its title.`);
  if (matches.length > 1) throw new Error(`${matches.length} videos match "${query}":\n${matches.map((v) => `  - ${v.title}`).join("\n")}`);
  return detail(matches[0], videos.map((v) => v.title));
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
