// The checks after upload: one video's numbers at 48 hours, 7 days and 28 days,
// beside the channel's other videos at the same age, with its comments and the
// tests it carries. Plain code, no Claude; the checkup skill reads what it writes.
//
//   npm run checkup -- "<title words>"
//
// It takes today's channel snapshot first if there isn't one (npm run performance,
// free), then writes media/<slug>/checks/<label>.md, where the label is the
// video's age: 48h (1.5 to 3.5 days), 7d (5 to 10), 28d (24 to 35), or day-N
// outside those. An earlier check with the same label moves to checks/earlier/.
// Beside it:
//   - comments-<date>.json: every top-level comment with its replies, and whether
//     the channel has answered it;
//   - the tests from media/channel/tests.md that this video carries, and which
//     are due for a grade at this age.
// YouTube's title and thumbnail A/B results aren't in any API: the owner reads them
// in Studio (Content → the video → Test & Compare).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { googleGet } from "./google-auth.mjs";
import { allVideos } from "./notion.mjs";
import { keepEarlier } from "./paths.mjs";
import { clickRateOf, launchText, snapshots, viewsText } from "./performance.mjs";
import { hasYouTubeKey, youtube } from "./youtube.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
export const TESTS_PATH = join(MEDIA, "channel", "tests.md");
const DAY_MS = 24 * 60 * 60 * 1000;

const today = () => new Date().toLocaleDateString("en-CA");
const pct = (x, digits = 0) => (x == null ? "?" : `${(x * 100).toFixed(digits)}%`);
const num = (x) => (x == null ? "?" : Number(x).toLocaleString("en-US"));
const clock = (s) => (s == null ? "?" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);
const ageOf = (v, at) => (Date.parse(at) - Date.parse(v.published)) / DAY_MS;

export function labelFor(age) {
  if (age < 1.5) return `day-${Math.max(1, Math.round(age))}`;
  if (age <= 3.5) return "48h";
  if (age >= 5 && age <= 10) return "7d";
  if (age >= 24 && age <= 35) return "28d";
  return `day-${Math.round(age)}`;
}

// The tests in media/channel/tests.md: "## <slug> · <name>" blocks of "- Key: value" lines.
export function readTests() {
  if (!existsSync(TESTS_PATH)) return [];
  const tests = [];
  for (const block of readFileSync(TESTS_PATH, "utf8").split(/^## /m).slice(1)) {
    const [head, ...lines] = block.split("\n");
    const [slug, name] = head.split(" · ").map((x) => x.trim());
    const fields = Object.fromEntries(lines.map((l) => l.match(/^- ([^:]+):\s*(.*)$/)).filter(Boolean).map((m) => [m[1].trim().toLowerCase(), m[2].trim()]));
    tests.push({ slug, name: name ?? "", ...fields });
  }
  return tests;
}

async function comments(videoId, channelId) {
  const params = { part: "snippet,replies", videoId, maxResults: "100", order: "time", textFormat: "plainText" };
  // Comments are public, so the API key reads them; the read-only sign-in's scopes
  // don't cover commentThreads.
  const get = (p) => (hasYouTubeKey() ? youtube("commentThreads", p) : googleGet("https://www.googleapis.com/youtube/v3/commentThreads", p));
  const all = [];
  let pageToken;
  try {
    do {
      const page = await get(pageToken ? { ...params, pageToken } : params);
      all.push(...(page.items ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken && all.length < 500);
  } catch (err) {
    if (/disabled comments/i.test(err.message)) return [];
    throw err;
  }
  return all.map((t) => {
    const c = t.snippet.topLevelComment.snippet;
    const replies = (t.replies?.comments ?? []).map((r) => ({ author: r.snippet.authorDisplayName, ours: r.snippet.authorChannelId?.value === channelId, text: r.snippet.textDisplay, published: r.snippet.publishedAt }));
    return {
      author: c.authorDisplayName,
      ours: c.authorChannelId?.value === channelId,
      text: c.textDisplay,
      likes: c.likeCount,
      published: c.publishedAt,
      replies,
      answered: replies.some((r) => r.ours),
    };
  });
}

// For each other video, its numbers from the snapshot when it was closest to `age`
// days old (within half that age, or 2 days), or null.
function atSameAge(id, age, history) {
  let best = null;
  for (const s of history) {
    const v = s.snapshot.videos.find((x) => x.id === id);
    if (!v) continue;
    const a = ageOf(v, s.snapshot.takenAt ?? s.date);
    const off = Math.abs(a - age);
    if (off <= Math.max(2, age / 2) && (!best || off < best.off)) best = { off, age: a, v, date: s.date };
  }
  return best;
}

// `launch` is the video's launch day (from the latest snapshot: it doesn't change
// once YouTube has sent it).
const row = (name, v, age, launch = v.analytics?.launch) => {
  const a = v.analytics ?? {};
  const still = v.retention?.still ?? {};
  return `| ${name} | ${age.toFixed(1)} d | ${a.views == null ? num(v.views) : viewsText(a)} | ${a.impressions == null ? "?" : num(a.impressions)} | ${pct(clickRateOf(a), 1)} | ${launchText(launch)} | ${clock(a.averageViewSeconds)} (${pct(a.averageViewPercent)}) | ${pct(still["0:30"])} | ${pct(still["1:00"])} |`;
};

// Whether a test from tests.md is due at this check (`label`: 48h, 7d or 28d): its
// "Grade at" names it, and its result is still open or says it's graded again then.
// A test graded early ("inconclusive at 7d; graded again at 28d") used to be
// skipped at the later check, since its result no longer said "open".
export function testDue(test, label) {
  const result = test.result ?? "open";
  const again = [...result.matchAll(/graded again at (\w+)/gi)].some((m) => m[1].toLowerCase() === label);
  return (/\bopen\b/i.test(result) || again) && (test["grade at"] ?? "").split(/[^\w]+/).includes(label);
}

async function main() {
  const query = process.argv.slice(2).filter((a) => !a.startsWith("--")).join(" ").toLowerCase();
  if (!query) throw new Error('Name the video: npm run checkup -- "<title words>"');
  const rows = (await allVideos()).filter((v) => ["Published", "Scheduled"].includes(v.status));
  const words = query.split(/\s+/);
  const matches = rows.filter((v) => words.every((w) => v.title.toLowerCase().includes(w) || v.slug.includes(w)));
  if (matches.length !== 1) throw new Error(matches.length ? `${matches.length} published videos match "${query}": ${matches.map((m) => m.title).join("; ")}` : `No published video matches "${query}".`);
  const row0 = matches[0];
  const id = row0.link?.match(/(?:youtu\.be\/|v=)([\w-]{11})/)?.[1];
  if (!id) throw new Error(`The Notion row "${row0.title}" has no YouTube link in Notes.`);

  if (snapshots().at(-1)?.date !== today()) {
    console.log("Taking today's channel snapshot first (npm run performance)...\n");
    const run = spawnSync(process.execPath, [fileURLToPath(new URL("./performance.mjs", import.meta.url))], { stdio: "inherit" });
    if (run.status !== 0) throw new Error("npm run performance failed; see above.");
  }
  const history = snapshots();
  const latest = history.at(-1);
  const v = latest.snapshot.videos.find((x) => x.id === id);
  if (!v) throw new Error(`Today's snapshot doesn't have ${row0.link}. Is it public?`);
  const age = ageOf(v, latest.snapshot.takenAt);
  const label = labelFor(age);
  const dir = join(MEDIA, row0.slug, "checks");
  mkdirSync(dir, { recursive: true });

  console.log(`Reading the comments on "${v.title}"...`);
  const said = await comments(id, latest.snapshot.channel?.id);
  writeFileSync(join(dir, `comments-${today()}.json`), `${JSON.stringify(said, null, 2)}\n`);
  const theirs = said.filter((c) => !c.ours);
  const unanswered = theirs.filter((c) => !c.answered);

  const tests = readTests().filter((t) => t.slug === row0.slug);
  const due = (t) => testDue(t, label);

  const others = latest.snapshot.videos.filter((x) => x.id !== id).map((x) => ({ x, same: atSameAge(x.id, age, history) })).filter((o) => o.same);
  const lines = [
    `# Check at ${label}: ${v.title}`,
    "",
    `${today()}, ${age.toFixed(1)} days after upload (${v.url}). From the channel snapshot of ${latest.date}; YouTube Analytics runs two or three days behind.`,
    "",
    "## Numbers, beside the other videos at the same age",
    "",
    "| Video | Age | Views | Impressions | Click rate | Launch day | Average view | At 0:30 | At 1:00 |",
    "|---|---|---|---|---|---|---|---|---|",
    row("**This video**", v, age),
    ...others.map(({ x, same }) => row(`${x.title} (snapshot ${same.date})`, same.v, same.age, x.analytics?.launch)),
    "",
  ];
  if (!others.length) lines.push("No earlier snapshot has another video at this age yet.", "");
  if (v.traffic?.length) lines.push(`Where the views came from: ${v.traffic.filter((t) => t.views).map((t) => `${t.source} ${t.views}`).join(", ")}.`, "");
  if (v.retention?.drops?.length) {
    lines.push("## Biggest drops", "");
    for (const d of v.retention.drops) lines.push(`- ${clock(d.from)}–${clock(d.to)}: ${pct(d.lost)} of viewers left. Said: "${(d.said ?? []).join(" ").slice(0, 300)}" Shown: ${(d.shown ?? []).map((s) => `${s.kind} (scene ${s.scene})`).join(", ")}`);
    lines.push("");
  } else lines.push("No retention curve yet (YouTube needs more views).", "");
  lines.push("## Comments", "", `${theirs.length} from viewers, ${unanswered.length} not answered yet (all in \`comments-${today()}.json\`).`, "");
  for (const c of unanswered.slice(0, 40)) lines.push(`- ${c.author} (${c.published.slice(0, 10)}${c.likes ? `, ${c.likes} likes` : ""}): ${c.text.replace(/\s+/g, " ").slice(0, 400)}`);
  lines.push("", "## Tests this video carries", "");
  if (!tests.length) lines.push("None in media/channel/tests.md.");
  for (const t of tests) lines.push(`- **${t.name}**${due(t) ? " (due for a grade now)" : ""}: ${t.change ?? ""} Expect: ${t.expect ?? "?"} Result so far: ${t.result ?? "open"}`);
  lines.push("", "## Next", "", "- Group the comments (questions, pushback, corrections, praise, topic requests) and draft replies for the owner to post.", "- Grade any test due now in media/channel/tests.md, with the evidence and how sure it is.", "- Ask the owner for the A/B test result from Studio (Test & Compare), which no API gives.");

  const path = join(dir, `${label}.md`);
  keepEarlier(path);
  writeFileSync(path, `${lines.join("\n")}\n`);
  console.log(`\nCheck at ${label} (${age.toFixed(1)} days): ${num(v.analytics?.views ?? v.views)} views, ${theirs.length} comments (${unanswered.length} unanswered), ${tests.filter(due).length} test${tests.filter(due).length === 1 ? "" : "s"} due.`);
  console.log(`  media/${row0.slug}/checks/${label}.md`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
