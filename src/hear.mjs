// Plays moments of a video's sound through this Mac's speakers, so the listening
// can be started from Claude Code.
//
//   npm run hear -- "walmart"              each moment the narration check flagged
//                                          (listen.json), with the script's words and
//                                          what Whisper heard
//   npm run hear -- "walmart" --only=2     just the second of them
//   npm run hear -- "walmart" --at=2:13    8 seconds of the render from 2:13, with the
//                                          music and clips (the review's times are
//                                          render times)
//   npm run hear -- "walmart" --at=2:13 --for=15 --narration
//                                          the narration alone, at narration times
//
// Free; plays with afplay. It plays out loud, so Claude runs it only when you ask to
// hear something.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findVideo } from "./notion.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const CACHE = join(MEDIA, ".cache");
const LENGTH = 8; // seconds played with --at, unless --for says otherwise
const BEFORE = 2; // seconds before a flagged moment, when its clip has to be cut again

// "2:13", "1:02:03" or "133" → seconds.
export function parseClock(text) {
  const parts = String(text).trim().split(":").map(Number);
  if (!String(text).trim() || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    throw new Error(`"${text}" isn't a time: use 2:13, 1:02:03 or seconds.`);
  }
  return parts.reduce((total, n) => total * 60 + n, 0);
}
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const option = (args, name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

// Cuts `length` seconds of `source` from `from` into a file afplay can play.
function cut(source, from, length) {
  mkdirSync(CACHE, { recursive: true });
  const out = join(CACHE, "hear.m4a");
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-ss", String(Math.max(0, from)), "-t", String(length), "-i", source, "-vn", "-c:a", "aac", "-b:a", "160k", out]);
  return out;
}
const play = (path) => execFileSync("afplay", [path], { stdio: "inherit" });

async function main() {
  const args = process.argv.slice(2);
  const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;
  const video = await findVideo(query, "Approved");
  const dir = join(MEDIA, video.slug);
  const narration = join(dir, "narration.wav");
  const render = join(dir, "render", `${video.slug}.mp4`);

  const at = option(args, "at");
  if (at !== undefined) {
    const from = parseClock(at);
    const length = Number(option(args, "for") ?? LENGTH);
    const useRender = !args.includes("--narration") && existsSync(render);
    const source = useRender ? render : narration;
    if (!existsSync(source)) throw new Error(`"${video.title}" has no narration or render to play yet.`);
    console.log(`Playing ${length} s of the ${useRender ? "render" : "narration"} from ${clock(from)}${!useRender && !args.includes("--narration") ? " (no render yet)" : ""}...`);
    return play(cut(source, from, length));
  }

  const listenPath = join(dir, "listen.json");
  if (!existsSync(listenPath)) throw new Error(`No narration check for "${video.title}" yet (npm run listen). Or play any time with --at=2:13.`);
  if (existsSync(narration) && statSync(narration).mtimeMs > statSync(listenPath).mtimeMs + 1000) {
    console.log("The narration is newer than its check: npm run listen first, or these times may be off.\n");
  }
  const flagged = JSON.parse(readFileSync(listenPath, "utf8")).differences.filter((d) => d.verdict !== "fine");
  if (!flagged.length) return console.log("The narration check flagged nothing to hear. Play any time with --at=2:13.");
  const only = option(args, "only");
  const picks = only ? [flagged[Number(only) - 1]].filter(Boolean) : flagged;
  if (!picks.length) throw new Error(`There are ${flagged.length} flagged moments; --only takes 1 to ${flagged.length}.`);
  for (const d of picks) {
    const n = flagged.indexOf(d) + 1;
    console.log(`\n${n}/${flagged.length}  ${clock(d.at)}  scene ${d.scene}  ${d.verdict === "misread" ? "likely misread" : "unsure"}: ${d.note}`);
    console.log(`  script: ${d.script}\n  heard:  ${d.heard}`);
    const clip = d.clip && join(dir, d.clip);
    play(clip && existsSync(clip) ? clip : cut(narration, d.at - BEFORE, LENGTH));
  }
  console.log(`\nTo hear one again: npm run hear -- "${query ?? video.title}" --only=<number>`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
