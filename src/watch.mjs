// Opens a video's render in QuickTime Player, at a time if you give one, so
// checkpoint 2 can start from Claude Code. (The watching itself is in QuickTime: a
// terminal can't play video.)
//
//   npm run watch -- "walmart"              the latest full render, from the start
//   npm run watch -- "walmart" --at=2:13    from 2:13, playing
//   npm run watch -- "walmart" --preview    the last preview (npm run render -- --preview)
//
// Jumping to a time drives QuickTime with AppleScript. The first time, macOS asks
// whether your terminal may control QuickTime Player; if it may not, the file still
// opens, and the time to go to is printed. Free.
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { clock, parseClock } from "./hear.mjs";
import { findVideo } from "./notion.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const AT_TIME = `on run argv
  tell application "QuickTime Player"
    activate
    open POSIX file (item 1 of argv)
    delay 1
    set current time of front document to ((item 2 of argv) as integer)
    play front document
  end tell
end run`;

async function main() {
  const args = process.argv.slice(2);
  const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;
  const video = await findVideo(query, "Review");
  const name = `"${query ?? video.title}"`;
  const file = join(MEDIA, video.slug, "render", args.includes("--preview") ? "preview.mp4" : `${video.slug}.mp4`);
  if (!existsSync(file)) throw new Error(`"${video.title}" has no ${args.includes("--preview") ? "preview" : "full render"} yet (npm run render).`);
  const rendered = statSync(file).mtime.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

  const at = args.find((a) => a.startsWith("--at="))?.slice(5);
  if (at === undefined) {
    execFileSync("open", ["-a", "QuickTime Player", file]);
    console.log(`Opened media/${video.slug}/render/${file.split("/").at(-1)} (rendered ${rendered}) in QuickTime Player.`);
  } else {
    const seconds = Math.round(parseClock(at));
    try {
      execFileSync("osascript", ["-e", AT_TIME, file, String(seconds)], { stdio: ["ignore", "ignore", "pipe"] });
      console.log(`Playing from ${clock(seconds)} in QuickTime Player (rendered ${rendered}).`);
    } catch {
      execFileSync("open", ["-a", "QuickTime Player", file]);
      console.log(`Opened it in QuickTime Player; go to ${clock(seconds)}. (To jump there by itself, allow your terminal to control QuickTime Player: System Settings, Privacy & Security, Automation.)`);
    }
  }
  if (existsSync(join(MEDIA, video.slug, "review", "review.md"))) console.log(`  The review beside it: npm run show -- ${name} review`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
