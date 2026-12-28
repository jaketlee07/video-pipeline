// The demand check: how recent videos on an idea's exact subject did, before it's
// picked. Plain code, no Claude: public numbers from the YouTube Data API, about 100 of
// the 10,000 free daily quota units a query (answers are cached for a day).
//
//   npm run demand -- "<title words>" --query="rite aid"  the subject, as a viewer would search
//                                                         it (repeat it for a second search)
//   ... --before=2026-11-24                               as of a date, to test it on an old video
//
// It searches the last 12 months by relevance, not views, so the misses show up too,
// and keeps long English videos whose title is on the subject, without our own. Then:
// how many there are, their median views, the best from small channels (views over
// subscribers) and how recent they are, with a verdict: strong, some or thin.
// Views are today's, even with --before, so old videos look a little stronger than they
// did then. Writes media/<slug>/pitch/demand.json.
//
// Backtested on the channel's first 11 videos (2026-12-28), it didn't predict which did
// well: the best one came out strong, and so did most of the quiet ones. So it only
// describes the subject. The pitch doesn't read it, and it's printed before Go only when
// it was run. Searching a title's own words was worse, so the subject has to be named.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { channel } from "./channel.mjs";
import { searchVideos } from "./competitors.mjs";
import { findVideo } from "./notion.mjs";
import { keepEarlier, videoDir } from "./paths.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 365;
const RESULTS = 50; // the most one search returns
const RECENT_DAYS = 90;
const SMALL_SUBS = 50_000;

// Guesses, not measured: set before the first backtest (2026-12-28) and not tuned to it.
export const STRONG_MEDIAN = 50_000; // median views that say many people watch this subject
export const STRONG_VIDEOS = 5; // fewer than this is too few to call strong
export const BREAKOUT_MULTIPLE = 2; // a small channel's views over its subscribers
export const BREAKOUT_VIEWS = 20_000;
export const STRONG_BREAKOUTS = 2;
export const THIN_VIDEOS = 3; // fewer than this is thin
export const THIN_MEDIAN = 5_000; // under this, with no breakout, is thin

const STOP = new Set("a an and are as at be been but by can could did do does each every for from get gets getting got had has have her his how i in into is it its just keep keeps left leave leaves lost made make makes more most my never no not now of off on one only or our out over really s still than that the their them then there they this to up was we went were what when where which who whose why will with won would you your died dies dead closed closes real reason secret happened happens".split(" "));

const words = (text) => text.toLowerCase().replace(/['’]s?\b/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];

/** The words of a search that name its subject. */
export function subjectWords(title) {
  const all = [...new Set(words(title))];
  const kept = all.filter((w) => !STOP.has(w));
  return kept.length ? kept : all;
}

/** A video is on the subject when its title has at least half of the query's words, and always its first. */
export function onSubject(title, query) {
  const want = subjectWords(query);
  const has = new Set(words(title));
  return has.has(want[0]) && want.filter((w) => has.has(w)).length >= Math.ceil(want.length / 2);
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};

/** What the videos on a subject say about it. `now` is the day it's judged from. */
export function scoreDemand(videos, { now = Date.now() } = {}) {
  const recent = videos.filter((v) => (now - Date.parse(v.published)) / DAY_MS <= RECENT_DAYS).length;
  const small = videos
    .filter((v) => v.subscribers > 0 && v.subscribers < SMALL_SUBS)
    .map((v) => ({ ...v, multiple: Math.round((v.views / v.subscribers) * 10) / 10 }))
    .sort((a, b) => b.multiple - a.multiple);
  const breakouts = small.filter((v) => v.multiple >= BREAKOUT_MULTIPLE && v.views >= BREAKOUT_VIEWS);
  const mid = Math.round(median(videos.map((v) => v.views)));
  const strong = videos.length >= STRONG_VIDEOS && (mid >= STRONG_MEDIAN || breakouts.length >= STRONG_BREAKOUTS);
  const thin = videos.length < THIN_VIDEOS || (mid < THIN_MEDIAN && !breakouts.length);
  return { verdict: strong ? "strong" : thin ? "thin" : "some", count: videos.length, median: mid, recent, breakouts: breakouts.length, small: small.slice(0, 3), top: [...videos].sort((a, b) => b.views - a.views).slice(0, 3) };
}

const compact = (n) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);

/** The result in lines to read. */
export function demandLines(d) {
  return [
    `Demand: ${d.verdict} (a description, not a forecast: it didn't predict our own hits). ${d.count} long videos on "${d.queries.join('", "')}" in the 12 months${d.before ? ` before ${d.before}` : ""}, median ${compact(d.median)} views, ${d.recent} from the last ${RECENT_DAYS} days.`,
    ...d.top.map((v) => `  Most watched: "${v.title}" (${v.channel}, ${compact(v.views)} views)`),
    ...d.small.map((v) => `  Small channel: "${v.title}" (${v.channel}, ${compact(v.views)} views on ${compact(v.subscribers)} subscribers, ${v.multiple}×)`),
  ];
}

export async function checkDemand(title, { queries, before }) {
  const asked = queries.slice(0, 2);
  const now = before ? Date.parse(before) : Date.now();
  if (Number.isNaN(now)) throw new Error("--before takes a date like 2026-11-24.");
  const ours = channel().name;
  const found = await searchVideos(asked, { order: "relevance", after: now - WINDOW_DAYS * DAY_MS, before, max: RESULTS, skip: (s) => s.channelTitle === ours });
  const videos = found.filter((v) => asked.some((q) => onSubject(v.title, q)));
  return { at: new Date().toISOString(), title, queries: asked, before: before ?? null, found: found.length, ...scoreDemand(videos, { now }), videos };
}

export function saveDemand(slug, demand) {
  const dir = join(videoDir(slug), "pitch");
  mkdirSync(dir, { recursive: true });
  keepEarlier(join(dir, "demand.json"));
  writeFileSync(join(dir, "demand.json"), `${JSON.stringify(demand, null, 2)}\n`);
}

async function main() {
  const args = process.argv.slice(2);
  const values = (name) => args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3).trim()).filter(Boolean);
  const query = args.filter((a) => !a.startsWith("--")).join(" ");
  if (!query) throw new Error('Name the idea: npm run demand -- "<title words>"');
  if (!values("query").length) throw new Error('Name the subject as a viewer would search it: --query="rite aid"');
  const video = await findVideo(query);
  const demand = await checkDemand(video.title, { queries: values("query"), before: values("before")[0] });
  // A backtest prints and leaves the pitch's own check alone.
  if (!demand.before) saveDemand(video.slug, demand);
  console.log(`"${video.title}"\n${demandLines(demand).join("\n")}${demand.before ? "" : `\n  Saved: media/${video.slug}/pitch/demand.json`}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
