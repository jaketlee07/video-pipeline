// The owner's checkpoints, set from a terminal instead of in Notion. Only the owner
// runs these; in Claude Code, typed with the ! prefix:
//
//   ! npm run go -- "walmart"        Idea → Go: the topic, after reading its pitch
//   ! npm run approve -- "walmart"   Script Ready → Approved: checkpoint 1
//
// Claude never runs them (CLAUDE.md): the topic and the script are the owner's calls.
// Each checks the row is where it should be (--force moves it from any status) and
// first says what's still open: no pitch or a weak one before Go; ❌ claims and
// paragraphs changed since the last claims check before Approved. Neither stops
// you, but voicing still stops on a ❌ claim.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { claimsStanding, describeClaim } from "./claims.mjs";
import { demandLines } from "./demand.mjs";
import { findVideo, getMarkdown, updateVideo } from "./notion.mjs";
import { pitchTitle } from "./paths.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const MOVES = {
  go: { from: "Idea", to: "Go", next: (w) => `npm run draft -- ${w} (needs a channel review from the last 7 days)` },
  approve: { from: "Script Ready", to: "Approved", next: (w) => `npm run scenes -- ${w} (the creative director, then the scene plan)` },
};
const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);

// What's still open before the move, as lines to print.
async function openItems(which, video, dir, name) {
  if (which === "go") {
    const pitch = readJson(join(dir, "pitch", "pitch.json"));
    if (!pitch) return ["No pitch was made for this one (npm run pitch), so nothing has checked the material or the package yet."];
    const demand = readJson(join(dir, "pitch", "demand.json"));
    const best = pitch.pairs?.[0];
    const title = pitchTitle(pitch);
    return [`Pitch: ${pitch.verdict}. ${pitch.why}`, ...(title ? [`Best title: "${title}"${best?.status === "check first" ? " (check first)" : ""}`] : []), ...(demand ? demandLines(demand) : [])];
  }
  const claims = claimsStanding(await getMarkdown(video.id), dir);
  if (!claims.logged) return ["No claims check has run on this script (npm run claims). Voicing runs one first."];
  const lines = [];
  if (claims.blocking.length) {
    lines.push(`${claims.blocking.length} claim${claims.blocking.length === 1 ? "" : "s"} ❌ (voicing stops on these until they're fixed):`);
    lines.push(...claims.blocking.map((c) => `  ${describeClaim(c)}`));
  } else lines.push("Claims: none ❌.");
  if (claims.uncertain.length) lines.push(`${claims.uncertain.length} ⚠️ uncertain (npm run show -- ${name} claims).`);
  if (claims.unchecked) lines.push(`${claims.unchecked} paragraph${claims.unchecked === 1 ? "" : "s"} changed since the last claims check (npm run claims checks them; voicing does too).`);
  return lines;
}

async function main() {
  const [which, ...rest] = process.argv.slice(2);
  const move = MOVES[which];
  if (!move) throw new Error('Usage: npm run go -- "<title words>", or npm run approve -- "<title words>".');
  const force = rest.includes("--force");
  const words = rest.filter((a) => !a.startsWith("--")).join(" ") || undefined;
  const video = await findVideo(words, move.from);
  if (video.status === move.to) return console.log(`"${video.title}" is already ${move.to}.`);
  if (video.status !== move.from && !force) {
    throw new Error(`"${video.title}" is "${video.status}", not "${move.from}". Add --force to set it to ${move.to} anyway.`);
  }
  const name = `"${words ?? video.title}"`;
  for (const line of await openItems(which, video, join(MEDIA, video.slug), name)) console.log(line);
  await updateVideo(video.id, { status: move.to });
  console.log(`\n"${video.title}": ${video.status} → ${move.to}.\n  Next: ${move.next(name)}`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
