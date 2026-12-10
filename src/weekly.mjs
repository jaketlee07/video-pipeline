// The weekly round, run by hand (no scheduled job, by the owner's choice): the free
// snapshots and any check after upload that's due, then a short summary.
//
//   npm run weekly
//
// 1. npm run performance: the channel snapshot (your analytics, read-only).
// 2. npm run competitors: the competitor watch (about 600 of the 10,000 free daily
//    API units).
// 3. npm run checkup for every video on YouTube whose 48-hour, 7-day or 28-day
//    check is due and not yet written.
// No Claude, no ElevenLabs. The channel review, the comment replies and the test
// grades still happen in Claude Code (/channel-review, /checkup), from what this
// leaves in media/, and so does the scout (.claude/agents/scout.md), which looks
// for what the pipeline doesn't do yet. Each run adds a line to media/channel/weekly.log.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { labelFor } from "./checkup.mjs";
import { competitorSnapshots } from "./competitors.mjs";
import { publishedVideos } from "./notion.mjs";
import { channelReviewStatus, snapshots } from "./performance.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const DAY_MS = 24 * 60 * 60 * 1000;
const DUE = ["48h", "7d", "28d"];

function run(script, args = []) {
  console.log(`\n── npm run ${script.replace(/\.mjs$/, "")}${args.length ? ` -- ${args.join(" ")}` : ""}`);
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(`./${script}`, import.meta.url)), ...args], { stdio: "inherit" });
  return result.status === 0;
}

// When the scout last wrote media/channel/scout.md, and whether a week has passed.
function scoutLine() {
  const path = join(MEDIA, "channel", "scout.md");
  if (!existsSync(path)) return "never run: ask Claude Code to run the scout agent";
  const days = Math.floor((Date.now() - statSync(path).mtimeMs) / 86_400_000);
  return days >= 7 ? `last run ${days} days ago: ask Claude Code to run the scout agent` : `run ${days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} ago`} (media/channel/scout.md)`;
}

async function main() {
  const done = [];
  const failed = [];
  (run("performance.mjs") ? done : failed).push("channel snapshot");
  (run("competitors.mjs") ? done : failed).push("competitor watch");

  // Checks due: a video whose age falls in a check's window and has no check file for it yet.
  const latest = snapshots().at(-1);
  const checks = [];
  for (const v of await publishedVideos()) {
    const id = v.link?.match(/(?:youtu\.be\/|v=)([\w-]{11})/)?.[1];
    const seen = latest?.snapshot.videos.find((x) => x.id === id);
    if (!seen) continue;
    const label = labelFor((Date.parse(latest.snapshot.takenAt ?? latest.date) - Date.parse(seen.published)) / DAY_MS);
    if (DUE.includes(label) && !existsSync(join(MEDIA, v.slug, "checks", `${label}.md`))) checks.push({ v, label });
  }
  for (const { v, label } of checks) (run("checkup.mjs", [v.slug]) ? done : failed).push(`${label} check of "${v.title}"`);

  // What's new among competitors since the snapshot before.
  const list = competitorSnapshots();
  const now = list.at(-1);
  const before = list.length > 1 ? list.at(-2) : null;
  const seenBefore = new Set((before?.data.hits ?? []).map((h) => h.id));
  const fresh = (now?.data.hits ?? []).filter((h) => !seenBefore.has(h.id)).sort((a, b) => b.multiple - a.multiple);
  const review = await channelReviewStatus().catch((err) => ({ ok: false, message: err.message }));

  console.log(`\n── This week
  Done: ${done.join(", ") || "nothing"}${failed.length ? `\n  Failed: ${failed.join(", ")} (see above)` : ""}
  Checks after upload: ${checks.length ? checks.map((c) => `${c.label} for "${c.v.title}"`).join("; ") : "none due"}${checks.length ? " (then /checkup in Claude Code for the comment replies and test grades)" : ""}
  ${before ? `New competitor hits since ${before.date}` : "Competitor hits (the first snapshot)"}: ${fresh.length ? fresh.slice(0, 5).map((h) => `"${h.title}" (${h.channel}, ${h.multiple.toFixed(1)}×)`).join("; ") : "none"}${fresh.length > 5 ? `, and ${fresh.length - 5} more` : ""}
  Channel review: ${review.ok ? "✓" : "!"} ${review.message}
  Scout: ${scoutLine()}`);

  mkdirSync(join(MEDIA, "channel"), { recursive: true });
  appendFileSync(join(MEDIA, "channel", "weekly.log"), `${new Date().toISOString().slice(0, 16)} done: ${done.join(", ") || "-"}; failed: ${failed.join(", ") || "-"}; new hits: ${fresh.length}\n`);
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
