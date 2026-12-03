// Channel performance, read before every new video so the next one is planned from
// what viewers actually did. A snapshot of every video on the channel: views,
// impressions and click-through rate, average view, subscribers, where the views
// came from, and the retention curve lined up against the video's own narration
// and scenes, so each big drop shows what was said and shown at that moment.
//
//   npm run performance     a snapshot into media/channel/performance/<date>/
//                           (performance.json and report.md), compared with the
//                           snapshots before it
//   npm run performance -- --start-reach-reports
//                           once: asks YouTube to start the daily reach reports
//                           (thumbnail impressions and click-through rate), which
//                           only come as bulk reports from the YouTube Reporting
//                           API. Enable that API in the Google Cloud project first.
//                           YouTube makes the first ones within 48 hours, plus the
//                           30 days before; each is kept in performance/reach/.
//
// Signed in to Google (npm run youtube:auth), it reads YouTube Analytics. Without
// the sign-in it falls back to public views, likes and comments (YOUTUBE_API_KEY)
// and says what's missing. Read-only: nothing on YouTube is changed.
//
// Then ask Claude to run the youtube-reviewer agent's channel review. It reads the
// snapshot, writes channel-review.md beside it and updates src/prompts/lessons.md,
// which the draft step gives the brief and the script. npm run draft won't start a
// new video until that review is recent (src/draft.mjs).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { googleDownload, googleGet, googlePost, hasGoogleSignIn } from "./google-auth.mjs";
import { publishedVideos } from "./notion.mjs";
import { keepEarlier } from "./paths.mjs";
import { hasYouTubeKey, seconds as isoSeconds, youtube } from "./youtube.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
export const PERFORMANCE_DIR = join(MEDIA, "channel", "performance");
const ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports";
const REPORTING = "https://youtubereporting.googleapis.com/v1";
const REACH_TYPE = "channel_reach_basic_a1";
const REACH_DIR = join(PERFORMANCE_DIR, "reach");
const DATA = "https://www.googleapis.com/youtube/v3";
// A channel review older than this, or one from before the newest upload, doesn't
// count when a new video is drafted.
export const REVIEW_MAX_DAYS = 7;
const DROPS = 5; // biggest drops listed per video
const CHECKPOINTS = [30, 60, 120, 300];

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const pct = (x, digits = 0) => (x == null ? "?" : `${(x * 100).toFixed(digits)}%`);
const num = (x) => (x == null ? "?" : Number(x).toLocaleString("en-US"));
const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86_400_000);

export const videoIdOf = (link = "") => link.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/live\/)([\w-]{11})/)?.[1] ?? null;

// The YouTube Data API: with the Google sign-in when there is one (it also sees
// unlisted and scheduled videos), otherwise with the API key.
const data = (path, params) => (hasGoogleSignIn() ? googleGet(`${DATA}/${path}`, params) : youtube(path, params));

// An Analytics report as a list of objects, one per row.
async function report(params) {
  const json = await googleGet(ANALYTICS, { ids: "channel==MINE", ...params });
  const names = json.columnHeaders.map((h) => h.name);
  return (json.rows ?? []).map((row) => Object.fromEntries(row.map((v, i) => [names[i], v])));
}

// How YouTube names where views come from, in plain words.
const TRAFFIC = {
  YT_SEARCH: "YouTube search",
  SUGGESTED: "suggested videos",
  RELATED_VIDEO: "suggested videos",
  BROWSE: "home and browse",
  SUBSCRIBER: "subscriptions feed",
  NOTIFICATION: "notifications",
  EXT_URL: "outside links",
  NO_LINK_OTHER: "direct or unknown",
  NO_LINK_EMBEDDED: "embeds",
  PLAYLIST: "playlists",
  YT_CHANNEL: "the channel page",
  YT_OTHER_PAGE: "other YouTube pages",
  END_SCREEN: "end screens",
  SHORTS: "Shorts feed",
  HASHTAGS: "hashtags",
  ANNOTATION: "cards",
  CAMPAIGN_CARD: "cards",
  ADVERTISING: "ads",
};

// The video's own timeline: what was said when (timing.json) and what was on
// screen (the props of the render that was uploaded: props-published.json when
// there is one, since the render may have been redone since).
export function timelineOf(slug) {
  const dir = join(MEDIA, slug);
  const timing = readJson(join(dir, "timing.json"));
  const props = readJson(join(dir, "render", "props-published.json")) ?? readJson(join(dir, "render", "props.json"));
  const plan = readJson(join(dir, "scenes.json"));
  if (!timing && !props) return null;
  const sentences = new Map();
  for (const w of timing?.words ?? []) {
    const s = sentences.get(w.sentence) ?? sentences.set(w.sentence, { start: w.start, end: w.end, words: [] }).get(w.sentence);
    s.end = w.end;
    s.words.push(w.text);
  }
  const visual = new Map((plan?.scenes ?? []).map((s) => [s.id, s.visual]));
  const fps = props?.fps ?? 30;
  const scenes = (props?.scenes ?? []).map((s) => ({
    id: s.id,
    start: s.from / fps,
    end: (s.from + s.frames) / fps,
    kind: s.kind === "footage" ? `footage (${s.media?.kind ?? "clip"})` : s.kind,
    visual: visual.get(s.id) ?? null,
  }));
  return {
    sentences: [...sentences.values()].map((s) => ({ start: s.start, end: s.end, text: s.words.join(" ") })),
    scenes,
    duration: props?.duration ?? (timing ? timing.duration + 12 : null),
  };
}

/**
 * The retention curve laid over the video. `curve` is YouTube's
 * [{ ratio, watch }] (elapsedVideoTimeRatio, audienceWatchRatio), `duration` the
 * uploaded video's length in seconds, `timeline` from timelineOf(). Returns who's
 * still watching at set times and the biggest drops, each with what was said and
 * what was on screen then.
 */
export function mapRetention(curve, duration, timeline) {
  const points = [{ t: 0, watch: Math.max(1, curve[0]?.watch ?? 1) }, ...curve.map((p) => ({ t: p.ratio * duration, watch: p.watch }))].sort((a, b) => a.t - b.t);
  const at = (t) => {
    const i = points.findIndex((p) => p.t >= t);
    if (i <= 0) return i === 0 ? points[0].watch : points.at(-1).watch;
    const a = points[i - 1];
    const b = points[i];
    return a.watch + ((b.watch - a.watch) * (t - a.t)) / (b.t - a.t);
  };
  const still = Object.fromEntries(CHECKPOINTS.filter((t) => t < duration).map((t) => [clock(t), Math.round(at(t) * 1000) / 1000]));
  still[`${clock(duration / 2)} (half)`] = Math.round(at(duration / 2) * 1000) / 1000;

  const steps = points.slice(1).map((p, i) => ({ from: points[i].t, to: p.t, lost: points[i].watch - p.watch }));
  const drops = [];
  for (const step of [...steps].sort((a, b) => b.lost - a.lost)) {
    if (drops.length >= DROPS || step.lost <= 0.005) break;
    // Not right next to a drop already listed; that's the same moment.
    if (drops.some((d) => Math.abs(d.from - step.from) < (step.to - step.from) * 1.5)) continue;
    drops.push(step);
  }
  const overlapping = (list, d) => list.filter((x) => x.end > d.from && x.start < d.to);
  return {
    still,
    drops: drops
      .sort((a, b) => a.from - b.from)
      .map((d) => ({
        from: Math.round(d.from * 10) / 10,
        to: Math.round(d.to * 10) / 10,
        lost: Math.round(d.lost * 1000) / 1000,
        said: timeline ? overlapping(timeline.sentences, d).map((s) => s.text) : [],
        shown: timeline ? overlapping(timeline.scenes, d).map((s) => ({ scene: s.id, kind: s.kind, visual: s.visual })) : [],
      })),
  };
}

// Every snapshot so far, oldest first: [{ date, dir, snapshot }].
export function snapshots() {
  if (!existsSync(PERFORMANCE_DIR)) return [];
  return readdirSync(PERFORMANCE_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
    .map((d) => ({ date: d.name, dir: join(PERFORMANCE_DIR, d.name), snapshot: readJson(join(PERFORMANCE_DIR, d.name, "performance.json")) }))
    .filter((s) => s.snapshot)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Whether there's a channel review recent enough to start a new video from: a
 * snapshot no older than REVIEW_MAX_DAYS, with channel-review.md beside it, that
 * includes every video marked Published in Notion. Returns { ok, message }.
 */
export async function channelReviewStatus() {
  const latest = snapshots().at(-1);
  const how = "Run npm run performance, then ask Claude to run the youtube-reviewer channel review (it writes channel-review.md and updates src/prompts/lessons.md).";
  if (!latest) return { ok: false, message: `There's no channel review yet. ${how}` };
  const age = daysBetween(latest.date, today());
  if (age > REVIEW_MAX_DAYS) return { ok: false, message: `The last channel review is from ${latest.date}, ${age} days ago. ${how}` };
  if (!existsSync(join(latest.dir, "channel-review.md"))) {
    return { ok: false, message: `The ${latest.date} snapshot hasn't been reviewed yet (no channel-review.md in media/channel/performance/${latest.date}/). Ask Claude to run the youtube-reviewer channel review.` };
  }
  const covered = new Set(latest.snapshot.videos.map((v) => v.id));
  const newer = (await publishedVideos()).filter((v) => v.status === "Published" && videoIdOf(v.link ?? "") && !covered.has(videoIdOf(v.link)));
  if (newer.length) return { ok: false, message: `${newer.map((v) => `"${v.title}"`).join(" and ")} went up after the last channel review (${latest.date}). ${how}` };
  return { ok: true, message: `Channel review from ${latest.date} (${age === 0 ? "today" : `${age} day${age === 1 ? "" : "s"} ago`}).` };
}

// The channel's videos: every upload when signed in, otherwise the ones with a
// YouTube link in Notion. Each matched to its Notion row and media/<slug>/.
async function gatherVideos(missing) {
  const rows = await publishedVideos();
  const byId = new Map(rows.filter((r) => videoIdOf(r.link ?? "")).map((r) => [videoIdOf(r.link), r]));
  let ids = [...byId.keys()];
  let channel = null;
  if (hasGoogleSignIn()) {
    const channels = await data("channels", { part: "snippet,statistics,contentDetails", mine: "true" });
    channel = channels.items?.[0] ?? null;
    if (channel) {
      const uploads = [];
      let pageToken;
      do {
        const page = await data("playlistItems", { part: "contentDetails", playlistId: channel.contentDetails.relatedPlaylists.uploads, maxResults: "50", ...(pageToken && { pageToken }) });
        uploads.push(...page.items.map((item) => item.contentDetails.videoId));
        pageToken = page.nextPageToken;
      } while (pageToken);
      ids = [...new Set([...uploads, ...ids])];
    }
  }
  const videos = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = await data("videos", { part: "snippet,statistics,contentDetails,status", id: ids.slice(i, i + 50).join(",") });
    for (const v of batch.items ?? []) {
      const row = byId.get(v.id) ?? rows.find((r) => r.title.toLowerCase() === v.snippet.title.toLowerCase()) ?? null;
      const slug = row?.slug ?? null;
      videos.push({
        id: v.id,
        url: `https://youtu.be/${v.id}`,
        title: v.snippet.title,
        notionTitle: row?.title ?? null,
        slug: slug && existsSync(join(MEDIA, slug)) ? slug : null,
        published: v.snippet.publishedAt,
        privacy: v.status?.privacyStatus ?? null,
        seconds: isoSeconds(v.contentDetails.duration),
        views: Number(v.statistics.viewCount ?? 0),
        likes: v.statistics.likeCount == null ? null : Number(v.statistics.likeCount),
        comments: v.statistics.commentCount == null ? null : Number(v.statistics.commentCount),
      });
    }
  }
  const found = new Set(videos.map((v) => v.id));
  for (const [id, row] of byId) if (!found.has(id)) missing.push(`"${row.title}" (${row.link}) isn't public yet, or the link in Notion is wrong, so it's left out.`);
  if (!channel && videos.length) {
    const channelId = (await data("videos", { part: "snippet", id: videos[0].id })).items?.[0]?.snippet.channelId;
    channel = channelId ? (await data("channels", { part: "snippet,statistics", id: channelId })).items?.[0] ?? null : null;
  }
  return {
    channel: channel && {
      id: channel.id,
      title: channel.snippet.title,
      subscribers: Number(channel.statistics.subscriberCount ?? 0),
      views: Number(channel.statistics.viewCount ?? 0),
      videos: Number(channel.statistics.videoCount ?? 0),
    },
    videos: videos.sort((a, b) => a.published.localeCompare(b.published)),
  };
}

// Thumbnail impressions and click-through rate per video, summed over every daily
// reach report YouTube has made (the Reporting API's channel_reach_basic_a1; the
// Analytics API doesn't offer them). Downloaded reports are kept in
// performance/reach/ and never fetched twice. When a day was re-issued, the newest
// version counts. Returns a Map of video id → { impressions, clickRate } with a
// `days` field ({ first, last, count }), empty with a note in `missing` if there
// are no reports yet.
async function reachByVideo(ids, missing) {
  const result = new Map();
  const what = "impressions and click-through rate";
  let job;
  try {
    job = ((await googleGet(`${REPORTING}/jobs`)).jobs ?? []).find((j) => j.reportTypeId === REACH_TYPE);
  } catch (err) {
    const off = /has not been used|is disabled|SERVICE_DISABLED/i.test(err.message);
    missing.push(`${what}: ${off ? "the YouTube Reporting API isn't enabled in the Google Cloud project yet (APIs & Services → Library → YouTube Reporting API → Enable), then run npm run performance -- --start-reach-reports once." : err.message}`);
    return result;
  }
  if (!job) {
    missing.push(`${what}: YouTube only gives these as daily bulk reports, and they haven't been started. Run npm run performance -- --start-reach-reports once.`);
    return result;
  }
  const reports = [];
  let pageToken;
  do {
    const page = await googleGet(`${REPORTING}/jobs/${job.id}/reports`, pageToken ? { pageToken } : {});
    reports.push(...(page.reports ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  if (!reports.length) {
    missing.push(`${what}: the daily reports were started on ${job.createTime.slice(0, 10)}, and YouTube hasn't made the first one yet (it takes up to 48 hours, then fills in the 30 days before).`);
    return result;
  }
  const newest = new Map();
  for (const r of reports) {
    const day = r.startTime.slice(0, 10);
    if (!newest.has(day) || r.createTime > newest.get(day).createTime) newest.set(day, r);
  }
  mkdirSync(REACH_DIR, { recursive: true });
  const wanted = new Set(ids);
  const sums = new Map();
  const days = [...newest.keys()].sort();
  for (const day of days) {
    const r = newest.get(day);
    const file = join(REACH_DIR, `${day}-${r.id}.csv`);
    if (!existsSync(file)) writeFileSync(file, await googleDownload(r.downloadUrl));
    const [header, ...rows] = readFileSync(file, "utf8").trim().split("\n");
    const col = Object.fromEntries(header.split(",").map((name, i) => [name.trim(), i]));
    for (const row of rows) {
      const cells = row.split(",");
      const id = cells[col.video_id];
      if (!wanted.has(id)) continue;
      const impressions = Number(cells[col.video_thumbnail_impressions]) || 0;
      // A percentage in YouTube's docs (clicks ÷ impressions). Check the scale
      // against Studio the first time real numbers come in.
      const ctr = Number(cells[col.video_thumbnail_impressions_ctr]) || 0;
      const sum = sums.get(id) ?? { impressions: 0, clicks: 0 };
      sum.impressions += impressions;
      sum.clicks += impressions * (ctr / 100);
      sums.set(id, sum);
    }
  }
  for (const [id, { impressions, clicks }] of sums) result.set(id, { impressions, clickRate: impressions ? clicks / impressions : null });
  result.days = { first: days[0], last: days.at(-1), count: days.length };
  return result;
}

// Once: asks YouTube to start making the daily reach reports for this channel.
async function startReachReports() {
  const jobs = (await googleGet(`${REPORTING}/jobs`)).jobs ?? [];
  const existing = jobs.find((j) => j.reportTypeId === REACH_TYPE);
  if (existing) return console.log(`The daily reach reports were already started on ${existing.createTime.slice(0, 10)}.`);
  const job = await googlePost(`${REPORTING}/jobs`, { reportTypeId: REACH_TYPE, name: "Video pipeline reach" });
  console.log(`Started the daily reach reports (${job.id}). YouTube makes the first within 48 hours, then the 30 days before; npm run performance reads them from then on.`);
}

// YouTube Analytics for each video (signed in only). Anything YouTube refuses is
// noted in `missing` and the rest carries on.
async function addAnalytics(snapshot, missing) {
  const end = today();
  const start = snapshot.videos.map((v) => v.published.slice(0, 10)).sort()[0] ?? end;
  const ids = snapshot.videos.map((v) => v.id);
  const tryReport = async (what, params) => {
    try {
      return await report(params);
    } catch (err) {
      missing.push(`${what}: ${err.message}`);
      return null;
    }
  };
  const byVideo = (rows) => new Map((rows ?? []).map((r) => [r.video, r]));
  const totals = byVideo(
    await tryReport("views and watch time", {
      startDate: start,
      endDate: end,
      dimensions: "video",
      metrics: "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,subscribersLost,likes,comments,shares",
      filters: `video==${ids.join(",")}`,
      sort: "-views",
      maxResults: "200",
    }),
  );
  const reach = await reachByVideo(ids, missing);
  if (reach.size) snapshot.reachDays = reach.days;
  for (const v of snapshot.videos) {
    const t = totals.get(v.id);
    const r = reach.get(v.id);
    v.analytics = {
      views: t?.views ?? null,
      minutesWatched: t?.estimatedMinutesWatched ?? null,
      averageViewSeconds: t?.averageViewDuration ?? null,
      averageViewPercent: t?.averageViewPercentage == null ? null : t.averageViewPercentage / 100,
      subscribersGained: t?.subscribersGained ?? null,
      subscribersLost: t?.subscribersLost ?? null,
      shares: t?.shares ?? null,
      impressions: r?.impressions ?? null,
      clickRate: r?.clickRate ?? null,
    };
    const traffic = await tryReport(`where "${v.title}"'s views came from`, {
      startDate: v.published.slice(0, 10),
      endDate: end,
      dimensions: "insightTrafficSourceType",
      metrics: "views",
      filters: `video==${v.id}`,
      sort: "-views",
    });
    v.traffic = traffic?.map((row) => ({ source: TRAFFIC[row.insightTrafficSourceType] ?? row.insightTrafficSourceType.toLowerCase(), views: row.views })) ?? null;
    const curve = await tryReport(`"${v.title}"'s retention curve`, {
      startDate: v.published.slice(0, 10),
      endDate: end,
      dimensions: "elapsedVideoTimeRatio",
      metrics: "audienceWatchRatio,relativeRetentionPerformance",
      filters: `video==${v.id}`,
    });
    if (curve?.length) {
      const points = curve.map((row) => ({ ratio: row.elapsedVideoTimeRatio, watch: row.audienceWatchRatio, relative: row.relativeRetentionPerformance }));
      v.retention = { curve: points.map((p) => [p.ratio, p.watch, p.relative]), ...mapRetention(points, v.seconds, v.slug && timelineOf(v.slug)) };
    } else if (curve) {
      missing.push(`"${v.title}" has no retention curve yet (YouTube needs more views).`);
    }
  }
  const lifetime = await tryReport("channel totals", {
    startDate: start,
    endDate: end,
    metrics: "views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost",
  });
  const recentStart = new Date(Date.now() - 28 * 86_400_000).toLocaleDateString("en-CA");
  const recent = await tryReport("the last 28 days", {
    startDate: recentStart < start ? start : recentStart,
    endDate: end,
    metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost",
  });
  if (snapshot.channel) snapshot.channel.analytics = { since: start, lifetime: lifetime?.[0] ?? null, last28Days: recent?.[0] ?? null };
}

// Changes since the snapshot before this one.
function compare(snapshot, before) {
  if (!before) return null;
  const old = new Map(before.videos.map((v) => [v.id, v]));
  return {
    since: before.date,
    subscribers: snapshot.channel && before.channel ? snapshot.channel.subscribers - before.channel.subscribers : null,
    views: snapshot.channel && before.channel ? snapshot.channel.views - before.channel.views : null,
    videos: snapshot.videos.map((v) => {
      const o = old.get(v.id);
      if (!o) return { id: v.id, title: v.title, new: true };
      const diff = (a, b) => (a == null || b == null ? null : a - b);
      return {
        id: v.id,
        title: v.title,
        views: diff(v.views, o.views),
        averageViewPercent: diff(v.analytics?.averageViewPercent, o.analytics?.averageViewPercent),
        clickRate: diff(v.analytics?.clickRate, o.analytics?.clickRate),
        impressions: diff(v.analytics?.impressions, o.analytics?.impressions),
      };
    }),
  };
}

// How long a video has been up, in whole days ("under a day" before the first).
const daysUp = (published, now) => {
  const days = Math.floor((new Date(now) - new Date(published)) / 86_400_000);
  return days < 1 ? "under a day" : `${days} day${days === 1 ? "" : "s"}`;
};

const signed = (x, format = num) => (x == null ? "?" : `${x >= 0 ? "+" : "−"}${format(Math.abs(x))}`);

function reportMarkdown(snapshot, history) {
  const lines = [`# Channel performance, ${snapshot.date}`, ""];
  lines.push(
    snapshot.source === "analytics"
      ? "From YouTube Analytics (signed in). Analytics runs two or three days behind, so the newest days may be missing."
      : "Public numbers only (not signed in to Google): no impressions, click-through rate, average view, retention or traffic sources. Run `npm run youtube:auth` once to get them.",
    "",
  );
  if (snapshot.reachDays) lines.push(`Impressions and click rate: summed from ${snapshot.reachDays.count} daily reach reports, ${snapshot.reachDays.first} to ${snapshot.reachDays.last} (Pacific days).`, "");
  const c = snapshot.channel;
  if (c) {
    lines.push("## Channel", "", `- ${c.title}: ${num(c.subscribers)} subscribers, ${num(c.views)} views, ${num(c.videos)} videos`);
    const a = c.analytics;
    if (a?.lifetime) lines.push(`- Since ${a.since}: ${num(a.lifetime.views)} views, ${num(Math.round(a.lifetime.estimatedMinutesWatched / 60))} hours watched, ${clock(a.lifetime.averageViewDuration)} average view, ${signed(a.lifetime.subscribersGained - a.lifetime.subscribersLost)} subscribers`);
    if (a?.last28Days) lines.push(`- Last 28 days: ${num(a.last28Days.views)} views, ${num(Math.round(a.last28Days.estimatedMinutesWatched / 60))} hours watched, ${signed(a.last28Days.subscribersGained - a.last28Days.subscribersLost)} subscribers`);
    lines.push("");
  }
  lines.push("## Videos", "", "| Video | Up | Length | Views | Impressions | Click rate | Average view | Subscribers | Top traffic |", "|---|---|---|---|---|---|---|---|---|");
  for (const v of snapshot.videos) {
    const a = v.analytics ?? {};
    const top = v.traffic?.[0] ? `${v.traffic[0].source} (${pct(v.traffic[0].views / Math.max(1, v.traffic.reduce((s, t) => s + t.views, 0)))})` : "?";
    const avg = a.averageViewSeconds == null ? "?" : `${clock(a.averageViewSeconds)} (${pct(a.averageViewPercent)})`;
    const subs = a.subscribersGained == null ? "?" : signed(a.subscribersGained - (a.subscribersLost ?? 0));
    lines.push(`| [${v.title}](${v.url}) | ${daysUp(v.published, snapshot.takenAt)} | ${clock(v.seconds)} | ${num(v.views)} | ${num(a.impressions)} | ${pct(a.clickRate, 1)} | ${avg} | ${subs} | ${top} |`);
  }
  lines.push("");

  const withCurves = snapshot.videos.filter((v) => v.retention);
  if (withCurves.length) {
    lines.push("## Where viewers leave", "", "Share of viewers still watching (100% = everyone who started), and the biggest drops, with what was said and shown then.", "");
    for (const v of withCurves) {
      lines.push(`### ${v.title}`, "", `Still watching: ${Object.entries(v.retention.still).map(([t, w]) => `${t} ${pct(w)}`).join(", ")}`, "");
      if (!v.slug) lines.push("(No media folder matched, so there's no script or scene list to line the drops up with.)", "");
      v.retention.drops.forEach((d, i) => {
        const shown = d.shown.map((s) => `scene ${s.scene}, ${s.kind}${s.visual ? `: ${s.visual}` : ""}`).join("; ") || "?";
        lines.push(`${i + 1}. ${clock(d.from)}–${clock(d.to)}: lost ${pct(d.lost)} of viewers.`, `   - Shown: ${shown}`, `   - Said: ${d.said.length ? d.said.map((s) => `"${s}"`).join(" ") : "?"}`);
      });
      lines.push("");
    }
  }

  const delta = snapshot.sinceLast;
  if (delta) {
    lines.push(`## Since the last snapshot (${delta.since})`, "", `- Channel: ${signed(delta.subscribers)} subscribers, ${signed(delta.views)} views`);
    for (const v of delta.videos) {
      lines.push(
        v.new
          ? `- ${v.title}: new since then`
          : `- ${v.title}: ${signed(v.views)} views${v.averageViewPercent == null ? "" : `, average view ${signed(v.averageViewPercent * 100, (x) => `${x.toFixed(1)} points`)}`}${v.clickRate == null ? "" : `, click rate ${signed(v.clickRate * 100, (x) => `${x.toFixed(1)} points`)}`}`,
      );
    }
    lines.push("");
  }
  if (history.length > 1) {
    lines.push("## Over time", "", "| Snapshot | Subscribers | Views | Videos |", "|---|---|---|---|");
    for (const h of history) lines.push(`| ${h.date} | ${num(h.snapshot.channel?.subscribers)} | ${num(h.snapshot.channel?.views)} | ${h.snapshot.videos.length} |`);
    lines.push("");
  }
  if (snapshot.missing.length) lines.push("## Missing", "", ...snapshot.missing.map((m) => `- ${m}`), "");
  lines.push(
    "## Next",
    "",
    "Ask Claude to run the youtube-reviewer channel review. It reads this folder, writes `channel-review.md` here and updates `src/prompts/lessons.md`, which the next draft follows. `npm run draft` waits for it.",
  );
  return `${lines.join("\n")}\n`;
}

async function main() {
  const signedIn = hasGoogleSignIn();
  if (process.argv.includes("--start-reach-reports")) {
    if (!signedIn) throw new Error("Sign in first: npm run youtube:auth");
    return startReachReports();
  }
  if (!signedIn && !hasYouTubeKey()) throw new Error("Neither a Google sign-in (npm run youtube:auth) nor a YOUTUBE_API_KEY in .env, so there's nothing to read the channel with.");
  const missing = [];
  console.log(signedIn ? "Reading the channel from YouTube Analytics..." : "Not signed in to Google, so reading public numbers only (npm run youtube:auth gets the rest)...");
  const { channel, videos } = await gatherVideos(missing);
  if (!videos.length) throw new Error("No videos found: none is public, or none of the Published rows in Notion has its YouTube link in Notes.");
  const snapshot = { date: today(), takenAt: new Date().toISOString(), source: signedIn ? "analytics" : "public", channel, videos, missing };
  if (signedIn) await addAnalytics(snapshot, missing);
  else missing.push("Impressions, click-through rate, average view, retention curves, traffic sources and subscribers per video need the Google sign-in (npm run youtube:auth).");

  const history = snapshots().filter((s) => s.date < snapshot.date);
  snapshot.sinceLast = compare(snapshot, history.at(-1)?.snapshot);

  const dir = join(PERFORMANCE_DIR, snapshot.date);
  mkdirSync(dir, { recursive: true });
  const jsonPath = join(dir, "performance.json");
  const reportPath = join(dir, "report.md");
  keepEarlier(jsonPath);
  keepEarlier(reportPath);
  writeFileSync(jsonPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  writeFileSync(reportPath, reportMarkdown(snapshot, [...history, { date: snapshot.date, snapshot }]));
  writeFileSync(join(PERFORMANCE_DIR, "latest.json"), `${JSON.stringify({ date: snapshot.date, folder: `media/channel/performance/${snapshot.date}/` }, null, 2)}\n`);

  console.log(`\nDone: ${videos.length} video${videos.length === 1 ? "" : "s"} on ${channel?.title ?? "the channel"}${channel ? ` (${num(channel.subscribers)} subscribers)` : ""}.`);
  for (const v of videos) {
    const a = v.analytics;
    const bits = [`${num(v.views)} views`];
    if (a?.impressions != null) bits.push(`${num(a.impressions)} impressions at ${pct(a.clickRate, 1)}`);
    if (a?.averageViewPercent != null) bits.push(`${clock(a.averageViewSeconds)} average view (${pct(a.averageViewPercent)})`);
    if (v.retention) bits.push(`${pct(v.retention.still["0:30"])} still there at 0:30`);
    console.log(`  ${v.title}: ${bits.join(", ")}`);
  }
  if (snapshot.sinceLast) console.log(`  Since ${snapshot.sinceLast.since}: ${signed(snapshot.sinceLast.subscribers)} subscribers, ${signed(snapshot.sinceLast.views)} views`);
  if (missing.length) console.log(`  Missing: ${missing.length} thing${missing.length === 1 ? "" : "s"}, listed in the report`);
  console.log(`  Report: media/channel/performance/${snapshot.date}/report.md`);
  console.log("  Next: ask Claude to run the youtube-reviewer channel review. npm run draft waits for it.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
