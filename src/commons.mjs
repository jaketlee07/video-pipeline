// Wikimedia Commons search: real photos and videos of real places, stores and
// people, under free licenses. Most need a credit (author, license, link), which
// footage.json keeps for the video description.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The name requests go out under, with nothing personal in it. Wikimedia would like
// a contact as well: if it ever insists, give USER_AGENT a page of the channel's.
export const AGENT = "video-pipeline/0.1";
export const USER_AGENT = AGENT;
export const agentFor = (url) => (new URL(url).hostname.endsWith("wikimedia.org") ? USER_AGENT : AGENT);
const CACHE_DIR = fileURLToPath(new URL("../media/.cache/commons/", import.meta.url));
const DAY_MS = 24 * 60 * 60 * 1000;
// Public domain, CC0, CC BY and CC BY-SA: free to use in a monetized video with a credit.
const FREE_LICENSE = /^(pd|cc0|cc-by-\d|cc-by-sa-\d)/i;

// Wikimedia's turns: its requests start two seconds apart, however many are asked for
// at once. Four large photos at a time got a refusal after every few (Spirit, 2026-12-16).
const GAP_MS = 2000;
let nextTurn = 0;
function turn() {
  const at = Math.max(Date.now(), nextTurn);
  nextTurn = at + GAP_MS;
  return new Promise((r) => setTimeout(r, at - Date.now()));
}

// A fetch that waits and tries again when the server says it's busy (429, 503):
// Wikimedia rate-limits a burst of downloads. It waits as long as Retry-After
// asks (at most a minute), or 5, 10, 20 and 40 seconds, then gives up.
export async function politeFetch(url, init = {}) {
  for (let attempt = 0; ; attempt++) {
    if (new URL(url).hostname.endsWith("wikimedia.org")) await turn();
    let res;
    try {
      res = await fetch(url, { ...init, headers: { "User-Agent": agentFor(url), ...init.headers } });
    } catch (err) {
      // A dropped connection ("fetch failed") gets the same waits: one ended a whole
      // footage run (Rite Aid, 2026-12-27).
      if (attempt === 4 || init.signal?.aborted) throw err;
      await new Promise((r) => setTimeout(r, 5000 * 2 ** attempt));
      continue;
    }
    if (![429, 503].includes(res.status) || attempt === 4) return res;
    const asked = Number(res.headers.get("retry-after"));
    await new Promise((r) => setTimeout(r, 1000 * (Number.isFinite(asked) && asked > 0 ? Math.min(60, asked) : 5 * 2 ** attempt)));
  }
}

// Commons also refuses with an ordinary 200 and an error inside ("Search is
// currently too busy"). Read as an answer, that's no photos found, kept in the
// cache for a day (Spirit, 2026-12-16). So it waits `wait` seconds and asks again,
// doubling up to a minute, and after ten tries (about six minutes) it stops the run
// instead. Questions go one at a time, each after the last was answered: sent two
// seconds apart whatever was still open, they were refused run after run (Girl
// Scout cookies, 2026-12-17).
const BUSY = /too-busy|ratelimited|maxlag|readonly|timeout/i;
const TRIES = 10;
let asking = Promise.resolve();
export function api(params, options) {
  const answer = asking.then(() => askCommons(params, options));
  asking = answer.catch(() => {});
  return answer;
}
async function askCommons(params, { wait = 5 } = {}) {
  const url = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params })}`;
  for (let attempt = 1; ; attempt++) {
    const res = await politeFetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`Wikimedia Commons ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    if (!data.error) return data;
    if (!BUSY.test(data.error.code ?? "") || attempt === TRIES) throw new Error(`Wikimedia Commons: ${data.error.info ?? data.error.code}`);
    await new Promise((r) => setTimeout(r, 1000 * Math.min(60, wait * 2 ** (attempt - 1))));
  }
}

// Commons gives authors as HTML: "Peter &amp; Joyce Grace" went into a description and
// onto the screen (Girl Scouts, 2026-12-17). Tags are dropped and entities decoded.
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const decodeEntities = (text = "") =>
  String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()] ?? m));
export const plainText = (html = "") => decodeEntities(html.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

// Search results are cached for a day, in `dir`.
export function cached(dir, kind, query) {
  const path = join(dir, `${createHash("sha256").update(`${kind}:${query}`).digest("hex").slice(0, 16)}.json`);
  const hit = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
  return {
    results: hit && Date.now() - hit.fetchedAt < DAY_MS ? hit.results : null,
    save: (results) => {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path, JSON.stringify({ query, fetchedAt: Date.now(), results }));
      return results;
    },
  };
}

// Landscape photos at least 1,920 pixels wide matching `query`, most relevant first.
export async function searchCommons(query) {
  const cache = cached(CACHE_DIR, "photos", query);
  if (cache.results) return cache.results;
  const data = await api({
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: "20",
    gsrsearch: `${query} filetype:bitmap filew:>1919`,
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "640",
    iiextmetadatafilter: "LicenseShortName|License|Artist",
  });
  const photos = (data.query?.pages ?? [])
    .sort((a, b) => a.index - b.index)
    .flatMap((page) => {
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata ?? {};
      if (!info || info.width <= info.height || !/jpeg|png/.test(info.mime) || !FREE_LICENSE.test(meta.License?.value ?? "")) return [];
      return [
        {
          title: page.title.replace(/^File:/, ""),
          pageid: page.pageid,
          pageURL: info.descriptionurl,
          author: plainText(meta.Artist?.value) || "unknown",
          license: meta.LicenseShortName?.value,
          width: info.width,
          height: info.height,
          thumbnail: info.thumburl,
        },
      ];
    });
  return cache.save(photos);
}

// Photos of a named person: any shape, at least 400 pixels tall, under a free
// license, whose title names them (by surname at least), most relevant first.
// Portraits are usually taller than wide and smaller than a landscape photo,
// which the search above leaves out.
export async function searchCommonsPeople(name) {
  const cache = cached(CACHE_DIR, "people", name);
  if (cache.results) return cache.results;
  const surname = name.trim().split(/\s+/).at(-1).toLowerCase();
  const data = await api({
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: "20",
    gsrsearch: `"${name}" filetype:bitmap`,
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "640",
    iiextmetadatafilter: "LicenseShortName|License|Artist",
  });
  const photos = (data.query?.pages ?? [])
    .sort((a, b) => a.index - b.index)
    .flatMap((page) => {
      const info = page.imageinfo?.[0];
      const meta = info?.extmetadata ?? {};
      if (!info || info.height < 400 || !/jpeg|png/.test(info.mime) || !FREE_LICENSE.test(meta.License?.value ?? "")) return [];
      if (!page.title.toLowerCase().includes(surname)) return [];
      return [
        {
          title: page.title.replace(/^File:/, ""),
          pageid: page.pageid,
          pageURL: info.descriptionurl,
          author: plainText(meta.Artist?.value) || "unknown",
          license: meta.LicenseShortName?.value,
          width: info.width,
          height: info.height,
          thumbnail: info.thumburl,
        },
      ];
    });
  return cache.save(photos);
}

// Landscape videos at least 480 pixels wide and 4 seconds to 20 minutes long
// matching `query`, most relevant first, with the encodings Commons serves.
export async function searchCommonsVideos(query) {
  const cache = cached(CACHE_DIR, "videos", query);
  if (cache.results) return cache.results;
  const data = await api({
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: "20",
    gsrsearch: `${query} filetype:video`,
    prop: "videoinfo",
    viprop: "url|size|mime|extmetadata|derivatives",
    viurlwidth: "640",
    viextmetadatafilter: "LicenseShortName|License|Artist",
  });
  const videos = (data.query?.pages ?? [])
    .sort((a, b) => a.index - b.index)
    .flatMap((page) => {
      const info = page.videoinfo?.[0];
      const meta = info?.extmetadata ?? {};
      if (!info || info.width <= info.height || info.width < 480 || !(info.duration >= 4 && info.duration <= 1200)) return [];
      if (!FREE_LICENSE.test(meta.License?.value ?? "")) return [];
      const encodings = (info.derivatives ?? [])
        .filter((d) => d.width && /^video\/(webm|mp4|quicktime)/.test(d.type))
        .map((d) => ({ width: d.width, height: d.height, url: d.src }))
        .sort((a, b) => a.width - b.width);
      if (!encodings.length) return [];
      return [
        {
          title: page.title.replace(/^File:/, ""),
          pageid: page.pageid,
          pageURL: info.descriptionurl,
          author: plainText(meta.Artist?.value) || "unknown",
          license: meta.LicenseShortName?.value,
          width: info.width,
          height: info.height,
          duration: info.duration,
          encodings,
        },
      ];
    });
  return cache.save(videos);
}

// The saved answer to a photo or video search, without asking Commons: null when
// there's none from the last day.
export const savedSearch = (search, query, dir = CACHE_DIR) => cached(dir, search === searchCommonsVideos ? "videos" : "photos", query).results;

// The URL of a copy to download: 3,840 pixels wide, or 1,920 when the photo is
// narrower than that. These are sizes Wikimedia keeps ready; it refuses downloads of
// originals in bulk (429, "use thumbnail images in sizes listed", 2026-12-16), so the
// original is only for a photo under 1,920, which has no bigger copy.
export async function photoURL(title) {
  for (const width of [3840, 1920]) {
    const data = await api({ titles: `File:${title}`, prop: "imageinfo", iiprop: "url|size", iiurlwidth: String(width) });
    const info = data.query?.pages?.[0]?.imageinfo?.[0];
    if (!info) throw new Error(`Wikimedia Commons has no file "${title}".`);
    if (info.width >= width) return info.thumburl ?? info.url;
    if (width === 1920) return info.url;
  }
}
