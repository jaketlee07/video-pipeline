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
import { allShorts } from "./shorts-list.mjs";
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
const SHORT_CHECKPOINTS = [1, 3, 5, 10, 20, 30, 45];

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
  // YouTube's docs: "feeds on the YouTube homepage or ... subscription features".
  // With no subscribers, that's the home feed: cold viewers, not subscribers.
  SUBSCRIBER: "home and subscription feeds",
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

// A footage pick's name as its source titles it ("Walmart Supercenter - Quincy, FL").
// Stock comes titled by its tags: the first few say what it is.
const pickName = (c) => {
  const name = (c.title ?? c.about ?? "").replace(/^(File:|Title: )/, "").replace(/\.(jpe?g|png|tiff?|webm|ogv|ogg|mp4|mov)$/i, "").trim();
  const tags = name.match(/Tags: (.*)$/)?.[1];
  return tags ? `stock: ${[...new Set(tags.split(/,\s*/))].slice(0, 5).join(", ")}` : name;
};

// What a rendered scene really showed, from its props and the footage picks
// (footage.json), rather than what the planner asked for: a stand-in (another
// town's store, stock from somewhere else) then reads as one. Null when the scene
// is a graphic, which is what the plan says it is.
function airedOf(scene, footage) {
  const files = new Map();
  for (const sc of footage?.scenes ?? []) for (const c of [sc.pick, ...(sc.alternates ?? [])]) if (c?.file) files.set(c.file, c);
  const fromPick = (media, id) => {
    if (!media?.src) return null;
    // A 3D photo is a clip made from the pick (footage/parallax/<scene>-<hash>.mp4):
    // the scene's own pick, when its author is the one credited.
    const pick =
      files.get(media.src) ??
      [footage?.scenes?.find((x) => x.id === id)?.pick].find((c) => c && (!c.author || (media.credit ?? "").includes(c.author)));
    if (pick) return `${pick.kind === "video" ? "clip" : "photo"} "${pickName(pick)}" (${pick.source})`;
    return media.credit ? `${media.kind === "video" ? "clip" : "photo"}, ${media.credit}` : null;
  };
  const named = (m) => [m.label, m.sublabel].filter(Boolean).join(", ");
  const marks = (sat) => [...(sat.pins ?? []).map((p) => p.label), ...(sat.areas ?? []).map((a) => a.label)].filter(Boolean);
  const m = scene.media;
  if (scene.kind === "footage" && m) {
    if (m.earth) return `3D flyover of ${named(m)}`;
    if (m.kind === "aerial") return m.move === "map" ? `satellite map${marks(m).length ? ` marking ${marks(m).join(", ")}` : ""}` : `aerial of ${named(m) || "the site"}`;
    if (m.kind === "change") return `${named(m)} from above, ${m.before?.year} then ${m.after?.year}`;
    return fromPick(m, scene.id);
  }
  if (scene.kind === "map" && scene.map?.sat) return `satellite map${marks(scene.map.sat).length ? ` marking ${marks(scene.map.sat).join(", ")}` : ""}`;
  if (scene.kind === "photos") return `photos: ${scene.photos.shots.map((x) => x.person ?? x.label ?? x.title ?? x.src).join("; ")}`;
  if (scene.kind === "website" && scene.website) return `web page ${scene.website.url}`;
  if (scene.kind === "document" && scene.document) return `document "${scene.document.heading}" (${scene.document.source})`;
  const under = scene.media ?? scene.backdrop;
  return under?.src ? `${scene.kind} over ${fromPick(under, scene.id)}` : null;
}

// The video's own timeline: what was said when and what was on screen (the props
// of the render that was uploaded: props-published.json when there is one, since
// the render may have been redone since). The words come from render/timing.json,
// which has the cuts made and the meeting clips in. The timing.json beside it is
// the narration as voiced, so it's only for renders from before that file existed.
export function timelineOf(slug, media = MEDIA) {
  const dir = join(media, slug);
  const timing = readJson(join(dir, "render", "timing.json")) ?? readJson(join(dir, "timing.json"));
  const props = readJson(join(dir, "render", "props-published.json")) ?? readJson(join(dir, "render", "props.json"));
  const plan = readJson(join(dir, "scenes.json"));
  const footage = readJson(join(dir, "footage.json"));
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
    aired: airedOf(s, footage),
    visual: visual.get(s.id) ?? null,
  }));
  return {
    sentences: [...sentences.values()].map((s) => ({ start: s.start, end: s.end, text: s.words.join(" ") })),
    scenes,
    duration: props?.duration ?? (timing ? timing.duration + 12 : null),
  };
}

// A Short's own timeline, in the same shape: its sentences, and its shots by what each
// shows and what's written on it. From the plan and words it went up with (kept by
// npm run short -- --up), since the Short may have been changed since.
export function shortTimeline(dir) {
  const kept = (name) => readJson(join(dir, `${name}-published.json`)) ?? readJson(join(dir, `${name}.json`));
  const timing = kept("timing");
  const props = kept("props");
  if (!timing && !props) return null;
  const sentences = [];
  let open = null;
  for (const w of timing?.words ?? []) {
    if (!open) sentences.push((open = { start: w.start, end: w.end, text: "" }));
    open.text = `${open.text} ${w.text}`.trim();
    open.end = w.end;
    if (/[.?!]["'”’)]*$/.test(w.text)) open = null;
  }
  // Files are staged under a number: 3-mickeys-moose-logo.png (src/short-build.mjs).
  const named = (file) => file.split("/").at(-1).replace(/^\d+-/, "").replace(/\.\w+$/, "");
  const scenes = (props?.shots ?? []).map((s, i) => {
    const pictures = [...new Set([s, ...(s.parts ?? [])].map((p) => p.file).filter(Boolean).map(named))];
    const written = (s.parts ?? []).flatMap((p) => (p.type === "count" ? [`${p.prefix ?? "$"}${p.value}${p.suffix ?? ""}`] : ["text", "stamp"].includes(p.type) ? [p.text.replace(/\s+/g, " ")] : []));
    return { id: i + 1, start: s.at, end: s.end, kind: "shot", aired: [pictures.join(" + "), written.length && `written: ${written.join(" / ")}`].filter(Boolean).join("; ") || null, visual: null };
  });
  return { sentences, scenes, duration: props?.duration ?? timing?.duration ?? null };
}

/**
 * The retention curve laid over the video. `curve` is YouTube's
 * [{ ratio, watch }] (elapsedVideoTimeRatio, audienceWatchRatio), `duration` the
 * uploaded video's length in seconds, `timeline` from timelineOf() or shortTimeline(),
 * `checkpoints` the times to read it at. Returns who's
 * still watching at set times and the biggest drops, each with what was said and
 * what was on screen then.
 */
export function mapRetention(curve, duration, timeline, checkpoints = CHECKPOINTS) {
  const points = [{ t: 0, watch: Math.max(1, curve[0]?.watch ?? 1) }, ...curve.map((p) => ({ t: p.ratio * duration, watch: p.watch }))].sort((a, b) => a.t - b.t);
  const at = (t) => {
    const i = points.findIndex((p) => p.t >= t);
    if (i <= 0) return i === 0 ? points[0].watch : points.at(-1).watch;
    const a = points[i - 1];
    const b = points[i];
    return a.watch + ((b.watch - a.watch) * (t - a.t)) / (b.t - a.t);
  };
  const still = Object.fromEntries(checkpoints.filter((t) => t < duration).map((t) => [clock(t), Math.round(at(t) * 1000) / 1000]));
  still[`${clock(duration / 2)} (half)`] = Math.round(at(duration / 2) * 1000) / 1000;

  const steps = points.slice(1).map((p, i) => ({ from: points[i].t, to: p.t, lost: points[i].watch - p.watch }));
  // The biggest steps, each widened over the neighbours that lost at least half
  // as much: a drop that runs over two steps of the curve (0:10–0:20, then
  // 0:20–0:30) is one drop, not a big one with its first half left out.
  const drops = [];
  const used = new Set();
  const order = steps.map((_, i) => i).sort((a, b) => steps[b].lost - steps[a].lost);
  for (const i of order) {
    if (drops.length >= DROPS || steps[i].lost <= 0.005) break;
    // Not right next to a drop already listed; that's the same moment.
    if (used.has(i - 1) || used.has(i) || used.has(i + 1)) continue;
    const joins = (j) => j >= 0 && j < steps.length && !used.has(j) && steps[j].lost >= steps[i].lost / 2;
    let [a, b] = [i, i];
    while (joins(a - 1)) a--;
    while (joins(b + 1)) b++;
    for (let j = a; j <= b; j++) used.add(j);
    drops.push({ from: steps[a].from, to: steps[b].to, lost: steps.slice(a, b + 1).reduce((sum, s) => sum + s.lost, 0) });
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
        shown: timeline ? overlapping(timeline.scenes, d).map((s) => ({ scene: s.id, kind: s.kind, aired: s.aired, visual: s.visual })) : [],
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
 * includes every video marked Published in Notion. A newer snapshot taken after
 * it (a re-run, a weekly) doesn't cancel it; a newer upload does. Returns
 * { ok, message }.
 */
export async function channelReviewStatus() {
  const all = snapshots();
  const latest = all.at(-1);
  const reviewed = all.findLast((s) => existsSync(join(s.dir, "channel-review.md")));
  const how = "Run npm run performance, then ask Claude to run the youtube-reviewer channel review (it writes channel-review.md and updates src/prompts/lessons.md).";
  if (!latest) return { ok: false, message: `There's no channel review yet. ${how}` };
  const unreviewed = `The ${latest.date} snapshot hasn't been reviewed yet (no channel-review.md in media/channel/performance/${latest.date}/). Ask Claude to run the youtube-reviewer channel review.`;
  if (!reviewed) return { ok: false, message: unreviewed };
  const age = daysBetween(reviewed.date, today());
  if (age > REVIEW_MAX_DAYS) return { ok: false, message: reviewed === latest ? `The last channel review is from ${reviewed.date}, ${age} days ago. ${how}` : unreviewed };
  const covered = new Set(reviewed.snapshot.videos.map((v) => v.id));
  const newer = (await publishedVideos()).filter((v) => v.status === "Published" && videoIdOf(v.link ?? "") && !covered.has(videoIdOf(v.link)));
  if (newer.length) return { ok: false, message: `${newer.map((v) => `"${v.title}"`).join(" and ")} went up after the last channel review (${reviewed.date}). ${how}` };
  const later = reviewed === latest ? "" : ` The ${latest.date} snapshot after it isn't reviewed; the next review reads it.`;
  return { ok: true, message: `Channel review from ${reviewed.date} (${age === 0 ? "today" : `${age} day${age === 1 ? "" : "s"} ago`}).${later}` };
}

// A Short: under three minutes (YouTube's own limit, and no full video of ours is near
// it), or one noted as up by npm run short -- --up. Kept apart from the videos
// everywhere, since a view in the Shorts feed isn't a click on a thumbnail.
const SHORT_SECONDS = 180;
export const isShort = (v, known = new Map()) => known.has(v.id) || (v.seconds > 0 && v.seconds <= SHORT_SECONDS);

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
        publishAt: v.status?.publishAt ?? null,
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
      // Clicks ÷ impressions as a fraction, not a percentage: the first real rows
      // (2026-12-02) gave 0.0140186… on 214 impressions, exactly 3 clicks, and
      // 0.5 on 2, exactly 1.
      const ctr = Number(cells[col.video_thumbnail_impressions_ctr]) || 0;
      const sum = sums.get(id) ?? { impressions: 0, clicks: 0, days: {} };
      sum.impressions += impressions;
      sum.clicks += impressions * ctr;
      const d = (sum.days[day] ??= { impressions: 0, clicks: 0 });
      d.impressions += impressions;
      d.clicks += impressions * ctr;
      sums.set(id, sum);
    }
  }
  for (const [id, { impressions, clicks, days: byDay }] of sums) {
    const perDay = Object.fromEntries(Object.entries(byDay).map(([d, x]) => [d, { impressions: x.impressions, clicks: Math.round(x.clicks) }]));
    result.set(id, { impressions, clicks: Math.round(clicks), clickRate: impressions ? clicks / impressions : null, days: perDay });
  }
  result.days = { first: days[0], last: days.at(-1), count: days.length, list: days };
  return result;
}

// A snapshot's click rate. Snapshots before 2026-12-04 (the ones without
// `clicks`) read YouTube's fraction as a percentage, a hundredth of its value.
export const clickRateOf = (a) => (a?.clickRate == null ? null : "clicks" in a ? a.clickRate : a.clickRate * 100);

// YouTube's reach reports run on Pacific days.
const pacificDay = (date) => new Date(date).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

// A video's first Pacific day up, from the reach reports, or null until YouTube
// has sent it. At our size most of a video's impressions come that day, so its
// click rate is the real test of the title and thumbnail (channel review
// 2026-12-07).
export function launchDay(published, days) {
  const day = pacificDay(published);
  const d = days?.[day];
  return d ? { day, impressions: d.impressions, clicks: d.clicks, clickRate: d.impressions ? d.clicks / d.impressions : null } : null;
}

// How many of a video's full days up (Pacific, from the day it went up to
// yesterday) the reach reports cover so far: YouTube sends them a day or two
// late, and fills in the earlier ones over the first weeks.
export function reachCoverage(published, reportDays, now = new Date()) {
  const up = pacificDay(published);
  const yesterday = pacificDay(new Date(now) - 86_400_000);
  const covered = reportDays.filter((d) => d >= up && d <= yesterday).length;
  return { covered, of: Math.max(covered, daysBetween(up, yesterday) + 1, 0) };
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
async function addAnalytics(snapshot, missing, known) {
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
      metrics: "views,engagedViews,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,subscribersLost,likes,comments,shares",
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
      engagedViews: t?.engagedViews ?? null,
      minutesWatched: t?.estimatedMinutesWatched ?? null,
      averageViewSeconds: t?.averageViewDuration ?? null,
      averageViewPercent: t?.averageViewPercentage == null ? null : t.averageViewPercentage / 100,
      subscribersGained: t?.subscribersGained ?? null,
      subscribersLost: t?.subscribersLost ?? null,
      shares: t?.shares ?? null,
      impressions: r?.impressions ?? null,
      clicks: r?.clicks ?? null,
      clickRate: r?.clickRate ?? null,
      reachDays: reach.days ? reachCoverage(v.published, reach.days.list) : null,
      launch: r ? launchDay(v.published, r.days) : null,
      reachByDay: r?.days ?? null,
    };
    const traffic = await tryReport(`where "${v.title}"'s views came from`, {
      startDate: v.published.slice(0, 10),
      endDate: end,
      dimensions: "insightTrafficSourceType",
      metrics: "views,engagedViews,estimatedMinutesWatched",
      filters: `video==${v.id}`,
      sort: "-views",
    });
    v.traffic = traffic?.map((row) => ({ source: TRAFFIC[row.insightTrafficSourceType] ?? row.insightTrafficSourceType.toLowerCase(), views: row.views, engagedViews: row.engagedViews, minutesWatched: row.estimatedMinutesWatched })) ?? null;
    const curve = await tryReport(`"${v.title}"'s retention curve`, {
      startDate: v.published.slice(0, 10),
      endDate: end,
      dimensions: "elapsedVideoTimeRatio",
      metrics: "audienceWatchRatio,relativeRetentionPerformance",
      filters: `video==${v.id}`,
    });
    if (curve?.length) {
      const points = curve.map((row) => ({ ratio: row.elapsedVideoTimeRatio, watch: row.audienceWatchRatio, relative: row.relativeRetentionPerformance }));
      v.retention = { curve: points.map((p) => [p.ratio, p.watch, p.relative]), ...(isShort(v, known) ? mapRetention(points, v.seconds, known.has(v.id) && shortTimeline(known.get(v.id).dir), SHORT_CHECKPOINTS) : mapRetention(points, v.seconds, v.slug && timelineOf(v.slug))) };
    } else if (curve) {
      missing.push(`"${v.title}" has no retention curve yet (YouTube needs more views).`);
    }
  }
  const lifetime = await tryReport("channel totals", {
    startDate: start,
    endDate: end,
    metrics: "views,engagedViews,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost",
  });
  const recentStart = new Date(Date.now() - 28 * 86_400_000).toLocaleDateString("en-CA");
  const recent = await tryReport("the last 28 days", {
    startDate: recentStart < start ? start : recentStart,
    endDate: end,
    metrics: "views,engagedViews,estimatedMinutesWatched,subscribersGained,subscribersLost",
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
        engagedViews: diff(v.analytics?.engagedViews, o.analytics?.engagedViews),
        minutesWatched: diff(v.analytics?.minutesWatched, o.analytics?.minutesWatched),
        averageViewPercent: diff(v.analytics?.averageViewPercent, o.analytics?.averageViewPercent),
        // Only between two rates on enough impressions: Walmart's "−29.5 points"
        // compared with a rate built on 3.
        clickRate: enough(v.analytics) && enough(o.analytics) ? diff(clickRateOf(v.analytics), clickRateOf(o.analytics)) : null,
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

// A click rate, or the clicks themselves when there are too few impressions for a rate.
const FEW_IMPRESSIONS = 100;
const enough = (a) => (a?.impressions ?? 0) >= FEW_IMPRESSIONS;
const clickRateText = (a) =>
  a.clickRate == null ? "?" : a.impressions < FEW_IMPRESSIONS && a.clicks != null ? `${a.clicks} of ${num(a.impressions)}` : pct(a.clickRate, 1);
// The launch day's click rate and impressions ("1.5% of 400", or "3 of 80").
export const launchText = (l) => (!l ? "?" : l.impressions < FEW_IMPRESSIONS ? `${l.clicks} of ${num(l.impressions)}` : `${pct(l.clickRate, 1)} of ${num(l.impressions)}`);

// Views with the engaged ones beside them ("111 (29 engaged)"); snapshots from
// before 2026-12-16 only have views.
export const viewsText = (a) => `${num(a?.views)}${a?.engagedViews == null ? "" : ` (${num(a.engagedViews)} engaged)`}`;
const engagedText = (a) => (a.engagedViews == null ? "?" : a.views ? `${num(a.engagedViews)} (${pct(a.engagedViews / a.views)})` : num(a.engagedViews));
// One video's part of "Where viewers leave": who's still there, and each drop with what
// aired and, when that was different footage, what the plan had asked for.
function leaving(v, { matched, unit = "scene", at = clock }) {
  const lines = [`### ${v.title}`, "", `Still watching: ${Object.entries(v.retention.still).map(([t, w]) => `${t} ${pct(w)}`).join(", ")}${unit === "shot" ? ` (${num(v.analytics?.engagedViews)} engaged views)` : ""}`, ""];
  if (!matched) lines.push("(No media folder matched, so there's no script or scene list to line the drops up with.)", "");
  v.retention.drops.forEach((d, i) => {
    const shown =
      d.shown
        .map((s) => `${unit} ${s.scene}, ${s.aired ? `${s.aired}${s.visual && s.kind.startsWith("footage") ? ` [planned: ${s.visual}]` : ""}` : `${s.kind}${s.visual ? `: ${s.visual}` : ""}`}`)
        .join("; ") || "?";
    lines.push(`${i + 1}. ${at(d.from)}–${at(d.to)}: lost ${pct(d.lost)} of viewers.`, `   - Shown: ${shown}`, `   - Said: ${d.said.length ? d.said.map((s) => `"${s}"`).join(" ") : "?"}`);
  });
  return [...lines, ""];
}

// The source most engaged views came from, and its share of them (of all views,
// when there are no engaged ones to go by).
export function topTraffic(traffic) {
  if (!traffic?.length) return "?";
  const by = traffic.some((t) => t.engagedViews) ? (t) => t.engagedViews ?? 0 : (t) => t.views;
  const top = traffic.reduce((best, t) => (by(t) > by(best) ? t : best));
  return `${top.source} (${pct(by(top) / Math.max(1, traffic.reduce((s, t) => s + by(t), 0)))})`;
}

export function reportMarkdown(snapshot, history) {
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
    if (a?.lifetime) lines.push(`- Since ${a.since}: ${num(a.lifetime.views)} views (${num(a.lifetime.engagedViews)} engaged), ${num(Math.round(a.lifetime.estimatedMinutesWatched / 60))} hours watched, ${clock(a.lifetime.averageViewDuration)} average view, ${signed(a.lifetime.subscribersGained - a.lifetime.subscribersLost)} subscribers`);
    if (a?.last28Days) lines.push(`- Last 28 days: ${num(a.last28Days.views)} views (${num(a.last28Days.engagedViews)} engaged), ${num(Math.round(a.last28Days.estimatedMinutesWatched / 60))} hours watched, ${signed(a.last28Days.subscribersGained - a.last28Days.subscribersLost)} subscribers`);
    lines.push("");
  }
  lines.push("## Videos", "", "| Video | Up | Length | Views | Engaged views | Minutes watched | Impressions | Reach days | Click rate | Launch day | Average view | Subscribers | Top traffic |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const v of snapshot.videos) {
    const a = v.analytics ?? {};
    const top = topTraffic(v.traffic);
    const avg = a.averageViewSeconds == null ? "?" : `${clock(a.averageViewSeconds)} (${pct(a.averageViewPercent)})`;
    const subs = a.subscribersGained == null ? "?" : signed(a.subscribersGained - (a.subscribersLost ?? 0));
    const reachDays = a.reachDays ? `${a.reachDays.covered} of ${a.reachDays.of}` : "?";
    lines.push(`| [${v.title}](${v.url}) | ${daysUp(v.published, snapshot.takenAt)} | ${clock(v.seconds)} | ${num(v.views)} | ${engagedText(a)} | ${num(a.minutesWatched)} | ${num(a.impressions)} | ${reachDays} | ${clickRateText(a)} | ${launchText(a.launch)} | ${avg} | ${subs} | ${top} |`);
  }
  lines.push("");
  if (snapshot.reachDays) {
    lines.push(
      "Reach days: how many of the video's full days up (Pacific) the reach reports cover so far, so the impressions are a total only when the two numbers match. A click rate on under 100 impressions is shown as clicks, since it's mostly chance. Launch day: the click rate on the video's first Pacific day up, when most of its impressions come; it's the test of the title and thumbnail.",
      "",
    );
  }

  if (snapshot.shorts?.length) {
    lines.push("## Shorts", "", "| Short | From | Up | Length | Views | Stayed | Average view | Minutes watched | Subscribers | Top traffic |", "|---|---|---|---|---|---|---|---|---|---|");
    for (const v of snapshot.shorts) {
      const a = v.analytics ?? {};
      const avg = a.averageViewSeconds == null ? "?" : `${clock(a.averageViewSeconds)} (${pct(a.averageViewPercent)})`;
      const subs = a.subscribersGained == null ? "?" : signed(a.subscribersGained - (a.subscribersLost ?? 0));
      lines.push(`| [${v.title}](${v.url}) | ${v.from ?? "?"} | ${daysUp(v.published, snapshot.takenAt)} | ${clock(v.seconds)} | ${num(v.views)} | ${engagedText(a)} | ${avg} | ${num(a.minutesWatched)} | ${subs} | ${topTraffic(v.traffic)} |`);
    }
    lines.push("", "Stayed: the views that went past the first seconds rather than swiping on. Judge a Short by that and by its average view, against the other Shorts, never against the full videos. The channel's totals above count both.", "");
  }

  if (snapshot.scheduled?.length) lines.push(`Scheduled, so not measured yet: ${snapshot.scheduled.map((v) => `${v.title} (${new Date(v.publishAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })})`).join("; ")}.`, "");

  if (snapshot.source === "analytics") {
    lines.push(
      "Engaged views: the people who stayed past the first seconds. YouTube counts a view the moment a video starts playing, but works out the average view from engaged views only, and the retention curves below rest on about that many people. So compare videos by engaged views and minutes watched, not by views. Top traffic is each source's share of the engaged views.",
      "",
    );
  }

  const withCurves = snapshot.videos.filter((v) => v.retention);
  if (withCurves.length) {
    lines.push("## Where viewers leave", "", "Share of viewers still watching (100% = everyone who started), and the biggest drops, with what was said and shown then.", "");
    for (const v of withCurves) lines.push(...leaving(v, { matched: v.slug }));
  }

  const shortCurves = (snapshot.shorts ?? []).filter((v) => v.retention);
  if (shortCurves.length) {
    lines.push(
      "## Where viewers leave the Shorts",
      "",
      "Of the people who stayed past the first seconds (the ones who swiped on are in Stayed, above), the share still watching, and the biggest drops. Over 100% means parts were watched again. On a few dozen people, one of them moves it by points.",
      "",
    );
    for (const v of shortCurves) lines.push(...leaving(v, { matched: v.from, unit: "shot", at: (s) => `${s.toFixed(1)} s` }));
  }

  const delta = snapshot.sinceLast;
  if (delta) {
    lines.push(`## Since the last snapshot (${delta.since})`, "", `- Channel: ${signed(delta.subscribers)} subscribers, ${signed(delta.views)} views`);
    for (const v of delta.videos) {
      lines.push(
        v.new
          ? `- ${v.title}: new since then`
          : `- ${v.title}: ${signed(v.views)} views${v.engagedViews == null ? "" : ` (${signed(v.engagedViews)} engaged)`}${v.minutesWatched == null ? "" : `, ${signed(v.minutesWatched)} minutes watched`}${v.averageViewPercent == null ? "" : `, average view ${signed(v.averageViewPercent * 100, (x) => `${x.toFixed(1)} points`)}`}${v.clickRate == null ? "" : `, click rate ${signed(v.clickRate * 100, (x) => `${x.toFixed(1)} points`)}`}`,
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
  const { channel, videos: uploads } = await gatherVideos(missing);
  // One waiting for its time has no viewers yet, so it's listed and not measured.
  const waiting = (v) => v.privacy === "private" && Date.parse(v.publishAt ?? "") > Date.now();
  const videos = uploads.filter((v) => !waiting(v));
  const scheduled = uploads.filter(waiting).map(({ id, title, publishAt }) => ({ id, title, publishAt })).sort((a, b) => a.publishAt.localeCompare(b.publishAt));
  const known = new Map(allShorts().filter((s) => s.id).map((s) => [s.id, s]));
  if (!videos.length) throw new Error("No videos found: none is public, or none of the Published rows in Notion has its YouTube link in Notes.");
  const snapshot = { date: today(), takenAt: new Date().toISOString(), source: signedIn ? "analytics" : "public", channel, videos, scheduled, missing };
  if (signedIn) await addAnalytics(snapshot, missing, known);
  else missing.push("Impressions, click-through rate, average view, retention curves, traffic sources and subscribers per video need the Google sign-in (npm run youtube:auth).");

  // From here on `videos` are the full ones, and the Shorts have their own list.
  snapshot.shorts = videos.filter((v) => isShort(v, known)).map((v) => ({ ...v, from: known.get(v.id)?.slug ?? null, name: known.get(v.id)?.name ?? null }));
  snapshot.videos = videos.filter((v) => !isShort(v, known));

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

  const { videos: full, shorts } = snapshot;
  console.log(`\nDone: ${full.length} video${full.length === 1 ? "" : "s"}${shorts.length ? ` and ${shorts.length} Short${shorts.length === 1 ? "" : "s"}` : ""} on ${channel?.title ?? "the channel"}${channel ? ` (${num(channel.subscribers)} subscribers)` : ""}.`);
  for (const v of [...full, ...shorts]) {
    const a = v.analytics;
    const bits = [`${num(v.views)} views${a?.engagedViews == null ? "" : ` (${num(a.engagedViews)} engaged, ${num(a.minutesWatched)} minutes watched)`}`];
    if (a?.impressions != null) {
      const days = a.reachDays ? ` over ${a.reachDays.covered} of its ${a.reachDays.of} day${a.reachDays.of === 1 ? "" : "s"}` : "";
      bits.push(a.impressions < FEW_IMPRESSIONS ? `${num(a.impressions)} impressions${days}, ${a.clicks ?? "?"} clicked` : `${num(a.impressions)} impressions${days} at ${pct(a.clickRate, 1)}`);
    }
    if (a?.averageViewPercent != null) bits.push(`${clock(a.averageViewSeconds)} average view (${pct(a.averageViewPercent)})`);
    const early = shorts.includes(v) ? "0:03" : "0:30";
    if (v.retention) bits.push(`${pct(v.retention.still[early])} still there at ${early}`);
    console.log(`  ${v.title}: ${bits.join(", ")}`);
  }
  if (snapshot.sinceLast) console.log(`  Since ${snapshot.sinceLast.since}: ${signed(snapshot.sinceLast.subscribers)} subscribers, ${signed(snapshot.sinceLast.views)} views`);
  if (scheduled.length) console.log(`  Scheduled, not measured yet: ${scheduled.length}`);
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
