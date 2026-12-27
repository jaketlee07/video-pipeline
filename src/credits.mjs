// Credits for what's on screen: every photo, video, logo or seal whose license asks
// for one, plus lines for the aerial imagery, flyovers and map data. For a video's
// description (src/package.mjs), or for just the pictures a Short shows
// (src/short.mjs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beatLogos, beatPictures } from "./beats.mjs";
import { decodeEntities, USER_AGENT } from "./commons.mjs";

export const NEEDS_CREDIT = (license) => license && !/^(public domain|cc0|pixabay)/i.test(license);

// Wikimedia's own short link (w.wiki) for a Wikimedia page, so a credit costs about
// 20 characters of the description instead of 100. Permanent, and kept in
// media/.cache/short-links.json; the long link if the shortener can't be reached.
const SHORT_LINKS = fileURLToPath(new URL("../media/.cache/short-links.json", import.meta.url));
export async function shortLink(url) {
  if (!/^https:\/\/[a-z.]*wiki(media|pedia|data)\.org\//.test(url ?? "")) return url;
  const cache = existsSync(SHORT_LINKS) ? JSON.parse(readFileSync(SHORT_LINKS, "utf8")) : {};
  if (cache[url]) return cache[url];
  // The shortener takes about ten links every two minutes, so it waits and tries again.
  for (let attempt = 0; attempt < 12; attempt++) {
    let reply;
    let res;
    try {
      res = await fetch("https://meta.wikimedia.org/w/api.php", {
        method: "POST",
        headers: { "User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ action: "shortenurl", format: "json", url }),
        signal: AbortSignal.timeout(20000),
      });
      reply = await res.json();
    } catch {
      // Past its limit it can also answer 429 with a page instead of JSON.
      if (res?.status !== 429) return url;
      reply = { error: { code: "urlshortener-ratelimit" } };
    }
    const short = reply.shortenurl?.shorturl;
    if (short) {
      mkdirSync(join(SHORT_LINKS, ".."), { recursive: true });
      writeFileSync(SHORT_LINKS, `${JSON.stringify({ ...cache, [url]: short }, null, 2)}\n`);
      return short;
    }
    if (reply.error?.code !== "urlshortener-ratelimit") return url;
    if (!shortLink.waited) console.log("Shortening the credit links (Wikimedia allows about ten every two minutes)...");
    shortLink.waited = true;
    await new Promise((r) => setTimeout(r, 30000));
  }
  return url;
}

// Wikimedia Commons is the default source, so only other sources are named. A
// long aside in brackets after the name ("Mr. Matté (if there is an issue with this
// image, contact me…)") is dropped, since cutting it at 60 characters left half of it.
const authorName = (author) => decodeEntities(author ?? "unknown").replace(/\s*\([^)]{20,}(\)|$).*$/s, "").slice(0, 60).replace(/[\s;,]+$/, "");
const creditLine = async (what, c) =>
  `${what}: ${authorName(c.author)}, ${c.license}${c.source === "Wikimedia Commons" ? "" : `, ${c.source}`}: ${await shortLink(c.pageURL)}`;

/**
 * Credit lines with the same kind, author and license joined into one ("Photos: Name,
 * CC BY 4.0: link, link (cropped)"), each link once with what was changed. A video
 * with sixty photos otherwise runs past YouTube's 5,000 characters on credits alone.
 */
export function joinCredits(lines) {
  const groups = new Map();
  for (const line of lines) {
    const [, what, who, change, link] = line.match(/^(Photo|Video|Logo|Seal): (.+?)(?: \(((?:cropped|sky extended)[^()]*)\))?: (https?:\/\/\S+)$/) ?? [];
    const key = what ? `${what}|${who}` : line;
    const group = groups.get(key) ?? { what, who, line, links: new Map() };
    groups.set(key, group);
    if (!what) continue;
    const changes = group.links.get(link) ?? new Set();
    if (change) changes.add(change);
    group.links.set(link, changes);
  }
  return [...groups.values()].map(({ what, who, line, links }) =>
    what ? `${what}${links.size > 1 ? "s" : ""}: ${who}: ${[...links].map(([link, changes]) => `${link}${changes.size ? ` (${[...changes].join(", ")})` : ""}`).join(", ")}` : line,
  );
}

/**
 * Where each picture of a video came from, by its file (relative to media/<slug>/):
 * the photo library's records, and the footage step's picks and logos.
 */
export function pictureRecords(dir) {
  const read = (name) => (existsSync(join(dir, name)) ? JSON.parse(readFileSync(join(dir, name), "utf8")) : null);
  const records = new Map();
  for (const e of read("footage.json")?.scenes ?? []) {
    for (const p of [e.pick, e.then, e.standIn].filter(Boolean).flatMap((x) => (x.kind === "set" ? x.shots : [x]))) for (const { file } of [p, ...(p.levels ?? [])]) if (file) records.set(file, p);
  }
  // The companies' logos the footage step found (src/logos.mjs).
  for (const l of read("footage.json")?.logos ?? []) if (l.file) records.set(l.file, { ...l, kind: l.kind ?? "logo" });
  for (const r of read("photos/library.json") ?? []) if (r.file) records.set(r.file, r);
  return records;
}

// Who to name for a picture with no license line: the outlet, the brand or the site.
const hostOf = (url) => (url ? new URL(url).hostname.replace(/^www\./, "") : null);
const namedSource = (r) => (r.kind === "website" ? hostOf(r.url ?? r.pageURL) : r.source);

/** The short credit shown under a picture, or null when it needs none. */
export function onScreenCredit(r) {
  if (!r) return null;
  if (r.kind === "logo") return NEEDS_CREDIT(r.license) ? `Logo: ${authorName(r.author)} · ${r.license}` : `Logo: ${r.brand ?? r.source}`;
  if (r.credit) return r.credit;
  if (NEEDS_CREDIT(r.license)) return `Photo: ${authorName(r.author)} · ${r.license}`;
  return r.license || !namedSource(r) ? null : `Source: ${namedSource(r)}`;
}

/** The description's credit lines for these picture records, each once. */
export async function creditsForPictures(records) {
  const lines = [];
  const sources = new Set();
  for (const r of records) {
    const what = { video: "Video", logo: "Logo", seal: "Seal" }[r.kind] ?? "Photo";
    if (NEEDS_CREDIT(r.license)) lines.push(await creditLine(what, r));
    else if (r.kind === "logo") sources.add(r.brand ?? r.source);
    else if (!r.license && namedSource(r)) sources.add(namedSource(r));
  }
  const has = (kind) => records.some((r) => r.kind === kind);
  return [...new Set(lines), ...(sources.size ? [`Pictures shown from: ${[...sources].join(", ")}`] : []), ...(has("aerial") ? ["Aerial imagery: USDA NAIP, via USGS The National Map (public domain)"] : []), ...(has("change") ? ["Before-and-after aerial photos: USDA NAIP, via Microsoft Planetary Computer (public domain)"] : [])];
}

// The credit lines for the scenes in `sceneIds` (all of them when it's null), plus
// any `extraPicks` (a thumbnail's backgrounds). A scene can hold the shot of the one
// before it, so for a stretch that one counts too. Logos count when a flow diagram in
// the stretch names their brand, or when one slides in over a shot there.
export async function creditsFor({ dir, plan, footage, sceneIds = null, extraPicks = [] }) {
  let shown = (id) => true;
  if (sceneIds) {
    const order = plan.scenes.map((s) => s.id);
    const ids = new Set(sceneIds);
    const first = order.findIndex((id) => ids.has(id));
    if (first > 0) ids.add(order[first - 1]);
    shown = (id) => ids.has(id);
  }
  const scenes = footage.scenes.filter((e) => shown(e.id));
  const credited = new Map();
  // A scene's second picture and a stand-in (src/splits.mjs) count like its pick.
  for (const p of [...scenes.flatMap((e) => [e.pick, e.then, e.standIn]).filter(Boolean), ...extraPicks].flatMap((p) => (p.kind === "set" ? p.shots : [p]))) {
    if (p.kind === "aerial" || !NEEDS_CREDIT(p.license) || credited.has(p.id)) continue;
    credited.set(p.id, await creditLine(p.kind === "video" ? "Video" : "Photo", p));
  }
  // Logos and seals in the flow diagrams.
  const brands = new Set(plan.scenes.filter((s) => shown(s.id)).flatMap((s) => s.flow?.parties ?? []).map((p) => p.brand).filter(Boolean));
  for (const l of footage.logos ?? []) {
    if (sceneIds && !brands.has(l.brand)) continue;
    if (!l.file || !NEEDS_CREDIT(l.license) || credited.has(l.file)) continue;
    credited.set(l.file, await creditLine(l.kind === "seal" ? "Seal" : "Logo", l));
  }
  // Logos that slide in over a shot as they're named (src/beats.mjs).
  for (const { scene, logo } of beatLogos(dir)) {
    if (!shown(scene) || !NEEDS_CREDIT(logo.license) || credited.has(logo.file)) continue;
    credited.set(logo.file, await creditLine(logo.kind === "seal" ? "Seal" : "Logo", logo));
  }
  // The product photo a graphic cuts up (src/beats.mjs), from the photo library.
  const library = pictureRecords(dir);
  for (const { scene, image } of beatPictures(dir)) {
    const r = [...library.values()].find((x) => x.frontFile === image);
    if (!shown(scene) || !r || !NEEDS_CREDIT(r.license) || credited.has(r.id)) continue;
    credited.set(r.id, (await creditLine("Photo", r)).replace(/: (https?:\/\/\S+)$/, " (cropped): $1"));
  }
  const credits = joinCredits(credited.values());
  // Clips and stills from official meeting recordings, credited to whoever posted
  // them, with the meetings' dates; and news photos shown inside their articles,
  // credited to the outlet. Neither has a license line, but both are named.
  const clipsPath = join(dir, "clips", "clips.json");
  const meetings = new Map();
  // A source whose every clip is sound only (an earnings call) is credited as audio.
  const heard = new Map();
  for (const c of existsSync(clipsPath) ? JSON.parse(readFileSync(clipsPath, "utf8")) : []) {
    if (!c.source) continue;
    heard.set(c.source, (heard.get(c.source) ?? true) && Boolean(c.soundOnly));
    const [body, date] = (c.where ?? "").split(" · ");
    const list = meetings.get(c.source) ?? new Map();
    if (!list.has(body)) list.set(body, new Set());
    if (date) list.get(body).add(date);
    meetings.set(c.source, list);
  }
  const picksShown = scenes.map((e) => e.pick).filter(Boolean).flatMap((p) => (p.kind === "set" ? p.shots : [p]));
  for (const p of picksShown.filter((p) => p.local && !p.clipping && /^Video: /.test(p.credit ?? ""))) {
    const source = p.credit.replace(/^Video: /, "");
    if (!meetings.has(source)) meetings.set(source, new Map());
  }
  for (const [source, bodies] of meetings) {
    const what = [...bodies].map(([body, dates]) => `${body}${dates.size ? `, ${[...dates].join("; ")}` : ""}`).join("; ");
    credits.push(`${heard.get(source) ? "Audio" : "Meeting video"}: ${source}${what ? ` (${what})` : ""}`);
  }
  const outlets = [...new Set(picksShown.filter((p) => p.clipping && !p.newspaper).map((p) => p.source))];
  if (outlets.length) credits.push(`News photos shown in their articles: ${outlets.join(", ")}`);
  if (scenes.some((e) => e.pick?.kind === "aerial")) credits.push("Aerial imagery: USDA NAIP, via USGS The National Map (public domain)");
  if (scenes.some((e) => e.pick?.kind === "change")) credits.push("Before-and-after aerial photos: USDA NAIP, via Microsoft Planetary Computer (public domain)");
  // Flyovers carry Google Earth's attribution on screen; the description names it too.
  const earthPath = join(dir, "earth.json");
  const flown = existsSync(earthPath) ? Object.keys(JSON.parse(readFileSync(earthPath, "utf8")).clips ?? {}) : [];
  if (flown.some((id) => shown(Number(id)))) credits.push("3D flyovers: Google Earth Studio (imagery attribution shown on screen)");
  // A map before a scene's own shot (render.mjs, `lead`) names where its figures
  // come from (each place's own source goes in sources.txt).
  for (const s of plan.scenes.filter((x) => shown(x.id) && x.lead?.map?.credit)) credits.push(s.lead.map.credit);
  // The 3D relief maps and the then-and-now maps (src/relief.mjs, src/oldmap.mjs).
  const styles = new Set(plan.scenes.filter((s) => shown(s.id) && s.type === "map").map((s) => s.map?.style));
  if (styles.has("relief")) credits.push("Terrain: USGS 3D Elevation Program; imagery: USDA, USGS The National Map (public domain)");
  if (styles.has("then")) credits.push("Historical maps: USGS Historical Topographic Map Collection (public domain), via Esri; today's imagery: USDA, USGS The National Map");
  // A closing map names where its stores come from (src/graphics.mjs, closingMap).
  for (const c of new Set(plan.scenes.filter((s) => shown(s.id) && s.map?.style === "closing" && s.map.credit).map((s) => s.map.credit))) credits.push(c);
  if (styles.has("sanborn")) credits.push("Fire insurance maps: Library of Congress, Geography and Map Division, Sanborn Maps Collection");
  // Charts filled from official data (src/officialdata.mjs).
  const data = [...new Set(plan.scenes.filter((s) => shown(s.id) && s.type === "chart" && s.chart?.data && s.chart.source).map((s) => `${s.chart.source.replace(/\s*\(.*\)$/, "")}${s.chart.data.note ? " (counts before 2000 as tabled on Wikipedia, checked against the Bureau's)" : ""}`))];
  if (data.length) credits.push(`Chart data: ${data.join("; ")}`);
  // Outlines of towns and buildings, and the places on maps, come from OpenStreetMap,
  // whose license (ODbL) asks for this credit.
  if (scenes.some((e) => ["aerial", "change"].includes(e.pick?.kind)) || plan.scenes.some((s) => shown(s.id) && s.type === "map")) {
    credits.push("Map data: © OpenStreetMap contributors (ODbL)");
  }
  return credits;
}
