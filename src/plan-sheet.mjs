// The plan at a glance, before the full render: every scene's chosen picture on
// a few numbered contact sheets, and an index of what each scene shows, says and
// puts on screen, for the plan-reviewer agent (.claude/agents/plan-reviewer.md).
// Free: ffmpeg and the files already in media/<slug>/.
//
//   npm run plan-sheet -- "mall"
//
// Writes media/<slug>/review/plan/: sheet-1.jpg, sheet-2.jpg ... (twelve pictures
// each, numbered with their scene) and index.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { findVideo } from "./notion.mjs";
import { videoDir } from "./paths.mjs";
import { stillNumber } from "./shots.mjs";

const PER_SHEET = 12;
const VIDEO = new Set([".mp4", ".webm", ".mov", ".m4v", ".mkv"]);
const ffmpeg = (args) => execFileSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", ...args], { timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// The pictures a pick puts on screen: { file, at } (at: seconds into a video).
function picturesOf(pick) {
  if (!pick) return [];
  const out = [];
  const add = (file, at = 0) => file && out.push({ file, at });
  if (pick.before || pick.after) {
    add(pick.before?.file);
    add(pick.after?.file);
  }
  for (const shot of pick.shots ?? []) add(shot.file, shot.start ?? 0);
  if (pick.file) add(pick.file, (pick.start ?? 0) + Math.min(pick.duration ?? 2, 4) / 2);
  return out;
}

// What a graphic scene puts on screen, in a line or two, for checking against the brief.
function detailOf(s) {
  if (s.chart) return `chart "${s.chart.headline}": ${s.chart.title} (${s.chart.unit}); ${s.chart.points.map((p) => `${p.label} ${p.display ?? p.value}`).join(", ")}; source: ${s.chart.source}`;
  if (s.document) return `${s.document.kind}: ${s.document.source}${s.document.date ? `, ${s.document.date}` : ""}: "${s.document.heading}"${s.document.quote ? `; quote: "${s.document.quote}"` : ""}${s.document.highlight ? `; highlight: "${s.document.highlight}"` : ""}`;
  if (s.flow) return `flow "${s.flow.title}": ${s.flow.parties.map((p) => p.label + (p.note ? ` (${p.note})` : "")).join(", ")}`;
  if (s.map) return `map (${s.map.style})${s.map.title ? ` "${s.map.title}"` : ""}${s.map.points?.length ? `: ${s.map.points.map((p) => p.label).join(", ")}` : ""}`;
  if (s.compare) return `compare: ${JSON.stringify(s.compare).slice(0, 200)}`;
  return null;
}

async function main() {
  const query = process.argv.slice(2).filter((a) => !a.startsWith("--")).join(" ");
  if (!query) throw new Error('Name the video: npm run plan-sheet -- "title words"');
  const video = await findVideo(query);
  const dir = videoDir(video.slug);
  if (!existsSync(join(dir, "scenes.json"))) throw new Error(`"${video.title}" has no scenes yet.`);
  const plan = JSON.parse(readFileSync(join(dir, "scenes.json"), "utf8"));
  const footage = existsSync(join(dir, "footage.json")) ? JSON.parse(readFileSync(join(dir, "footage.json"), "utf8")) : { scenes: [] };
  const timing = existsSync(join(dir, "timing.json")) ? JSON.parse(readFileSync(join(dir, "timing.json"), "utf8")).scenes : [];
  const out = join(dir, "review", "plan");
  mkdirSync(out, { recursive: true });
  for (const f of readdirSync(out).filter((f) => /^sheet-\d+\.jpg$/.test(f))) rmSync(join(out, f));

  // Each scene's time: the narration's, or the estimates added up.
  let clockAt = 0;
  const tiles = [];
  const lines = [`# ${video.title}: the plan before the render`, "", `${plan.scenes.length} scenes. ${timing.length ? "Times from the narration." : "Times are estimates: there's no narration yet."} Pictures are on sheet-N.jpg, numbered with their scene.`, ""];
  const work = join(tmpdir(), `plan-sheet-${process.pid}`);
  mkdirSync(work, { recursive: true });
  try {
    for (const s of plan.scenes) {
      const t = timing.find((x) => x.id === s.id);
      const start = t ? t.start : clockAt;
      const end = t ? t.end : clockAt + (s.estSeconds ?? 0);
      clockAt = end;
      const entry = footage.scenes.find((e) => e.id === s.id);
      const pick = entry?.pick ?? entry?.standIn;
      const shown = [];
      // A split shot's second picture too.
      for (const p of [...picturesOf(pick), ...picturesOf(entry?.then)]) {
        const file = join(dir, p.file);
        if (!existsSync(file)) continue;
        const tile = join(work, `${String(tiles.length).padStart(4, "0")}.jpg`);
        const fit = `scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2,${stillNumber(s.id)},format=yuvj420p`;
        // A seek past a clip's end writes nothing without failing: then its first frame.
        const isVideo = VIDEO.has(extname(file).toLowerCase());
        for (const at of isVideo ? [p.at, 0] : [0]) {
          if (existsSync(tile)) break;
          try {
            ffmpeg([...(isVideo ? ["-ss", at.toFixed(2)] : []), "-i", file, "-frames:v", "1", "-vf", fit, "-q:v", "4", tile]);
          } catch {
            // Tried below, or left out.
          }
        }
        if (!existsSync(tile)) {
          console.log(`  Scene ${s.id}: couldn't take a picture from ${p.file}`);
          continue;
        }
        tiles.push(tile);
        shown.push(`sheet-${Math.floor((tiles.length - 1) / PER_SHEET) + 1} #${((tiles.length - 1) % PER_SHEET) + 1}`);
      }
      const what = pick
        ? `${pick.kind}${pick.source ? ` from ${pick.source}` : ""}${pick.title ? `: ${pick.title}` : ""}${pick.year ? ` (${pick.year})` : ""}${pick.shots ? `: ${pick.shots.map((x) => `${x.title ?? x.person ?? "?"}${x.label ? ` (named on screen: ${x.label})` : ""}`).join(" | ")}` : ""}${pick.named ? ` (named on screen: ${pick.named.text}${pick.named.note ? `, ${pick.named.note}` : ""})` : ""}${entry.then ? `, then ${entry.then.title}${entry.then.named ? ` (named on screen: ${entry.then.named.text})` : ""}` : ""}`
        : null;
      lines.push(
        `**Scene ${s.id}** ${clock(start)}-${clock(end)} (${Math.round(end - start)} s), ${s.type}${s.place ? `, ${s.place}` : ""}`,
        `- Planned: ${s.visual}`,
        ...(s.text ? [`- On screen: "${s.text}"`] : []),
        ...(what ? [`- Picture: ${what}${shown.length ? ` [${shown.join(", ")}]` : ""}`] : []),
        ...(detailOf(s) ? [`- Graphic: ${detailOf(s)}`] : []),
        `- Said: ${s.narration}`,
        "",
      );
    }
    // Each sheet from its own numbered run of tiles (a file list mixes up the frames).
    for (let i = 0; i < tiles.length; i += PER_SHEET) {
      const n = Math.min(PER_SHEET, tiles.length - i);
      const sheet = join(work, `sheet-${i}`);
      mkdirSync(sheet);
      tiles.slice(i, i + PER_SHEET).forEach((t, k) => renameSync(t, join(sheet, `${String(k + 1).padStart(2, "0")}.jpg`)));
      ffmpeg(["-framerate", "1", "-i", join(sheet, "%02d.jpg"), "-vf", `tile=4x${Math.ceil(n / 4)}:padding=6:color=black`, "-frames:v", "1", "-q:v", "4", join(out, `sheet-${i / PER_SHEET + 1}.jpg`)]);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  writeFileSync(join(out, "index.md"), `${lines.join("\n")}\n`);
  console.log(`${tiles.length} pictures on ${Math.ceil(tiles.length / PER_SHEET)} sheets, ${plan.scenes.length} scenes indexed.\n  Saved: media/${video.slug}/review/plan/`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
