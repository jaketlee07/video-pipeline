// The competitor watch: what's working right now for channels like ours, read by
// the channel review before each new video. Plain code, no Claude: public numbers
// from the YouTube Data API (YOUTUBE_API_KEY), about 900 of the 10,000 free daily
// quota units a run (answers are cached for a day).
//
//   npm run competitors               a snapshot into media/channel/competitors/<date>/
//   npm run competitors -- --no-search    without the search for rising channels
//                                         (saves 500 quota units)
//
// The snapshot has:
//   - hits: long videos from the last 90 days that beat their own channel's usual
//     views (the median of its long uploads 3 weeks to 4 months old, so a channel
//     growing fast isn't measured against last year) by 2×, or by 1.5× while
//     still under 3 weeks old; at most 4 a channel;
//   - the fastest risers since the last snapshot (views gained a day);
//   - rising channels: smaller channels (under 200K subscribers) whose video on
//     one of our kinds of story (searches in channels/<slug>/channel.json) has twice their
//     subscriber count in views;
//   - each tracked channel's pace: uploads in the last 30 days, typical length and
//     usual views.
// Thumbnails of the hits, the rising channels' videos and every channel's latest
// uploads are saved once in competitors/thumbs/, for the reviewer to look at and
// for the mock feed (npm run feed). Search results can be off topic (a sermon, a
// live stream); non-English and live videos are dropped, and the review skips the
// rest.
// competitors.json holds it all; report.md is the readable version.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CHANNELS, SEARCHES } from "./niche.mjs";
import { bestThumbnail, channelUploads, hasYouTubeKey, seconds, youtube } from "./youtube.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
export const COMPETITORS_DIR = join(MEDIA, "channel", "competitors");
// One folder of thumbnails for every snapshot, so none is downloaded twice.
export const THUMBS_DIR = join(COMPETITORS_DIR, "thumbs");
const DAY_MS = 24 * 60 * 60 * 1000;
const UPLOADS = 60; // latest uploads read per channel
const MIN_SECONDS = 181; // Shorts run up to 3 minutes
const RECENT_DAYS = 90;
const EARLY_DAYS = 21;
const HIT = 2;
const EARLY_HIT = 1.5;
const RISING_MAX_SUBS = 200_000;
const RISING_MULTIPLE = 2;
const RISING_MIN_VIEWS = 20_000;
const PER_CHANNEL = 4; // hits listed per channel
const USUAL_DAYS = [120, 400]; // the window for a channel's usual views, widened when it has too few
const LATEST_PER_CHANNEL = 2; // latest uploads' thumbnails kept per channel, for the mock feed

const today = () => new Date().toLocaleDateString("en-CA");
const ageDays = (iso) => (Date.now() - Date.parse(iso)) / DAY_MS;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};
const compact = (n) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

// Every snapshot so far, oldest first: [{ date, dir, data }].
export function competitorSnapshots() {
  if (!existsSync(COMPETITORS_DIR)) return [];
  return readdirSync(COMPETITORS_DIR)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && existsSync(join(COMPETITORS_DIR, d, "competitors.json")))
    .sort()
    .map((date) => ({ date, dir: join(COMPETITORS_DIR, date), data: JSON.parse(readFileSync(join(COMPETITORS_DIR, date, "competitors.json"), "utf8")) }));
}

async function tracked() {
  const channels = [];
  for (const handle of CHANNELS) {
    const c = await channelUploads(handle, UPLOADS);
    if (!c) {
      console.log(`  @${handle}: not found, skipped`);
      continue;
    }
    const long = c.videos.filter((v) => !v.live && v.seconds >= MIN_SECONDS);
    const matureWithin = (days) => long.filter((v) => ageDays(v.published) >= EARLY_DAYS && ageDays(v.published) <= days);
    const mature = USUAL_DAYS.map(matureWithin).find((m) => m.length >= 5) ?? [];
    const usual = mature.length ? median(mature.map((v) => v.views)) : null;
    const recent = long
      .filter((v) => ageDays(v.published) <= RECENT_DAYS)
      .map((v) => {
        const age = ageDays(v.published);
        return { ...v, description: undefined, channel: c.title, handle: c.handle, subscribers: c.subscribers, ageDays: Math.round(age * 10) / 10, multiple: usual ? Math.round((v.views / usual) * 100) / 100 : null, early: age < EARLY_DAYS };
      });
    channels.push({
      handle: c.handle,
      title: c.title,
      subscribers: c.subscribers,
      usual,
      uploads30: long.filter((v) => ageDays(v.published) <= 30).length,
      typicalSeconds: median(long.slice(0, 10).map((v) => v.seconds)),
      latest: long.slice(0, LATEST_PER_CHANNEL).map((v) => v.id),
      recent,
    });
    console.log(`  ${c.title}: ${recent.length} long videos in the last ${RECENT_DAYS} days`);
  }
  return channels;
}

// English by its language tags, or (untagged) a title mostly in the Latin alphabet.
function english(snippet) {
  const lang = snippet.defaultAudioLanguage ?? snippet.defaultLanguage;
  if (lang) return lang.toLowerCase().startsWith("en");
  const letters = snippet.title.replace(/[\s\d\p{P}\p{S}]/gu, "");
  return letters.length > 0 && letters.replace(/[A-Za-z\u00C0-\u024F]/g, "").length / letters.length < 0.2;
}

// Long, English, recorded videos a YouTube search finds, with each channel's
// subscribers (null when hidden). `skip` drops a search result before its numbers are
// read. Dates are cut to the day, so a repeat the same day comes from the cache. 100
// quota units a query, and a few for the numbers. The demand check (src/demand.mjs)
// reads the same way.
export async function searchVideos(queries, { order, after, before, max, skip = () => false }) {
  const found = new Map();
  for (const q of queries) {
    const r = await youtube("search", {
      part: "snippet",
      q,
      type: "video",
      order,
      publishedAfter: `${new Date(after).toISOString().slice(0, 10)}T00:00:00Z`,
      ...(before && { publishedBefore: `${new Date(before).toISOString().slice(0, 10)}T00:00:00Z` }),
      maxResults: String(max),
      relevanceLanguage: "en",
    });
    for (const item of r.items ?? []) if (!skip(item.snippet) && !found.has(item.id.videoId)) found.set(item.id.videoId, q);
  }
  const videos = [];
  const ids = [...found.keys()];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = await youtube("videos", { part: "snippet,statistics,contentDetails,liveStreamingDetails", id: ids.slice(i, i + 50).join(",") });
    videos.push(...(batch.items ?? []));
  }
  const channelIds = [...new Set(videos.map((v) => v.snippet.channelId))];
  const subs = new Map();
  for (let i = 0; i < channelIds.length; i += 50) {
    const batch = await youtube("channels", { part: "snippet,statistics", id: channelIds.slice(i, i + 50).join(",") });
    for (const c of batch.items ?? []) subs.set(c.id, { subscribers: c.statistics.hiddenSubscriberCount ? null : Number(c.statistics.subscriberCount ?? 0), handle: c.snippet.customUrl ?? null });
  }
  return videos
    .filter((v) => !v.liveStreamingDetails && english(v.snippet) && subs.has(v.snippet.channelId) && seconds(v.contentDetails.duration) >= MIN_SECONDS)
    .map((v) => ({
      id: v.id,
      url: `https://youtu.be/${v.id}`,
      title: v.snippet.title,
      channel: v.snippet.channelTitle,
      channelId: v.snippet.channelId,
      ...subs.get(v.snippet.channelId),
      views: Number(v.statistics.viewCount ?? 0),
      seconds: seconds(v.contentDetails.duration),
      published: v.snippet.publishedAt,
      ageDays: Math.round(ageDays(v.snippet.publishedAt) * 10) / 10,
      query: found.get(v.id),
      thumbnail: bestThumbnail(v.snippet.thumbnails),
    }));
}

async function rising(trackedTitles) {
  const videos = await searchVideos(SEARCHES, { order: "viewCount", after: Date.now() - 60 * DAY_MS, max: 15, skip: (s) => trackedTitles.has(s.channelTitle) });
  const best = new Map();
  for (const v of videos) {
    const subscribers = v.subscribers ?? 0;
    if (subscribers >= RISING_MAX_SUBS || v.views < RISING_MIN_VIEWS || v.views < RISING_MULTIPLE * Math.max(subscribers, 1)) continue;
    const prev = best.get(v.channelId);
    if (!prev || v.views > prev.views) best.set(v.channelId, { ...v, subscribers });
  }
  return [...best.values()].sort((a, b) => b.views / Math.max(b.subscribers, 1) - a.views / Math.max(a.subscribers, 1)).slice(0, 12);
}

async function saveThumbs(videos) {
  const thumbs = THUMBS_DIR;
  mkdirSync(thumbs, { recursive: true });
  let saved = 0;
  for (const v of videos) {
    const file = join(thumbs, `${v.id}.jpg`);
    if (!v.thumbnail || existsSync(file)) continue;
    try {
      const res = await fetch(v.thumbnail, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) continue;
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      saved++;
    } catch {
      // A missing thumbnail only leaves a gap in the mock feed.
    }
  }
  return saved;
}

function report(data, previous) {
  const lines = [`# Competitor watch, ${data.date}`, "", `Public numbers from the YouTube Data API for ${data.channels.length} channels in our niche (channels/<slug>/channel.json). "Usual" is the median views of a channel's long uploads 3 weeks to 4 months old (to a year when it has fewer than 5).`, ""];
  lines.push("## Hits from the last 90 days", "", `Long videos at ${HIT}× their channel's usual or more (${EARLY_HIT}× while under 3 weeks old), at most ${PER_CHANNEL} a channel. Thumbnails are in \`../thumbs/<id>.jpg\`.`, "");
  lines.push("| × usual | Views | Age | Length | Channel (subscribers) | Title |", "|---|---|---|---|---|---|");
  for (const v of data.hits) lines.push(`| ${v.multiple.toFixed(1)}×${v.early ? " (early)" : ""} | ${compact(v.views)} | ${Math.round(v.ageDays)} d | ${minutes(v.seconds)} | ${v.channel} (${compact(v.subscribers)}) | [${v.title.replace(/\|/g, "/")}](${v.url}) |`);
  if (!data.hits.length) lines.push("| | | | | | none this time |");
  lines.push("");
  if (data.risers.length) {
    lines.push(`## Fastest since ${previous.date}`, "", "| Views a day | Gained | Channel | Title |", "|---|---|---|---|");
    for (const v of data.risers) lines.push(`| ${compact(v.perDay)} | ${compact(v.gained)} | ${v.channel} | [${v.title.replace(/\|/g, "/")}](${v.url}) |`);
    lines.push("");
  }
  lines.push("## Rising channels", "");
  if (data.rising == null) lines.push("Skipped (--no-search).");
  else if (!data.rising.length) lines.push(`None found this time: no channel under ${compact(RISING_MAX_SUBS)} subscribers had a video on these searches with twice its subscriber count in views.`);
  else {
    lines.push(`Smaller channels whose video on one of our kinds of story has at least ${RISING_MULTIPLE}× their subscriber count in views (searches in src/niche.mjs, last 60 days, English, no live streams). Search results can be off topic: skip those.`, "", "| Views ÷ subscribers | Views | Channel (subscribers) | Title | Search |", "|---|---|---|---|---|");
    for (const v of data.rising) lines.push(`| ${(v.views / Math.max(v.subscribers, 1)).toFixed(1)}× | ${compact(v.views)} | ${v.channel} (${compact(v.subscribers)}) | [${v.title.replace(/\|/g, "/")}](${v.url}) | ${v.query} |`);
  }
  lines.push("", "## Tracked channels", "", "| Channel | Subscribers | Usual views | Long uploads, last 30 days | Typical length |", "|---|---|---|---|---|");
  for (const c of [...data.channels].sort((a, b) => b.subscribers - a.subscribers)) lines.push(`| ${c.title} | ${compact(c.subscribers)} | ${c.usual ? compact(c.usual) : "?"} | ${c.uploads30} | ${minutes(c.typicalSeconds)} |`);
  lines.push("", "## Next", "", "The channel review reads this folder: what the hits share (topic, title wording, thumbnail, length) goes into the Topic and Packaging lessons. Public data can't show their retention or editing pace; for that, the owner points at a video to study.");
  return `${lines.join("\n")}\n`;
}

async function main() {
  if (!hasYouTubeKey()) throw new Error("No YOUTUBE_API_KEY in .env. See .env.example for where to get a free one.");
  const search = !process.argv.includes("--no-search");
  console.log(`Reading the latest uploads of ${CHANNELS.length} channels...`);
  const channels = await tracked();
  const all = channels.flatMap((c) => c.recent);
  const perChannel = {};
  const hits = all
    .filter((v) => v.multiple != null && v.multiple >= (v.early ? EARLY_HIT : HIT))
    .sort((a, b) => b.multiple - a.multiple)
    .filter((v) => (perChannel[v.channel] = (perChannel[v.channel] ?? 0) + 1) <= PER_CHANNEL);

  const history = competitorSnapshots().filter((s) => s.date < today());
  const previous = history.at(-1) ?? null;
  let risers = [];
  if (previous) {
    const before = new Map(previous.data.channels.flatMap((c) => c.recent).map((v) => [v.id, v.views]));
    const days = Math.max(1, (Date.parse(today()) - Date.parse(previous.date)) / DAY_MS);
    risers = all
      .filter((v) => before.has(v.id))
      .map((v) => ({ ...v, gained: v.views - before.get(v.id), perDay: Math.round((v.views - before.get(v.id)) / days) }))
      .sort((a, b) => b.perDay - a.perDay)
      .slice(0, 10);
  }
  let risingChannels = null;
  if (search) {
    console.log(`Searching for rising channels (${SEARCHES.length} searches)...`);
    risingChannels = await rising(new Set(channels.map((c) => c.title)));
  }

  const date = today();
  const dir = join(COMPETITORS_DIR, date);
  mkdirSync(dir, { recursive: true });
  const byId = new Map(all.map((v) => [v.id, v]));
  const forThumbs = [...hits, ...(risingChannels ?? []), ...channels.flatMap((c) => c.latest.map((id) => byId.get(id)).filter(Boolean))];
  const saved = await saveThumbs(forThumbs);
  const data = { date, takenAt: new Date().toISOString(), channels, hits, risers, rising: risingChannels };
  writeFileSync(join(dir, "competitors.json"), `${JSON.stringify(data, null, 2)}\n`);
  writeFileSync(join(dir, "report.md"), report(data, previous));

  console.log(`\nDone: ${hits.length} hits from the last ${RECENT_DAYS} days${previous ? `, the ${risers.length} fastest since ${previous.date}` : ""}${risingChannels ? `, ${risingChannels.length} rising channels` : ""}; ${saved} thumbnails saved.`);
  for (const v of hits.slice(0, 5)) console.log(`  ${v.multiple.toFixed(1)}× ${v.channel}: "${v.title}"`);
  console.log(`  Report: media/channel/competitors/${date}/report.md`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
