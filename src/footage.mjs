// Footage (guide stages 6 and 7): for every stock and image scene, gathers
// candidates from Pixabay (videos and photos), Coverr (videos, when COVERR_API_KEY
// is set; see src/coverr.mjs), Wikimedia Commons (real videos and
// photos of the places and companies named), the Library of Congress (old photos
// with no known restrictions; src/loc.mjs) and, for scenes about the past, the
// Internet Archive (public-domain old film) and old newspaper pages from Chronicling
// America (for a dated event before 1964), has Claude pick the best from a still
// of each (a sheet of numbered stills for a Commons or Archive video, one per
// uninterrupted stretch), and downloads the pick to media/<slug>/footage/. Photos
// get a slow pan and zoom in the render. Aerial scenes fly down onto the real place
// using US aerial imagery (src/aerial.mjs), and look for a photo only if the place
// can't be found. The story's own photos (photos/library.json) are offered to every
// scene they fit and preferred over stock. Claude then looks again at each new pick
// from outside them for the wrong place or time (src/prompts/vet.md), and drops it
// if it finds plates, signs or script from abroad, masks or another brand. No pick
// beats a loose one. A picture that would stay up past about 8 s gets a second
// picture or a stand-in from the approved library (src/splits.mjs). footage.json lists
// each pick with its runners-up, plus the credits for the video description.
// Scenes where nothing fits hold the shot before them or get a graphic.
//
//   npm run footage                     the row with Status "Approved"
//   npm run footage -- walmart          the row with "walmart" in its title
//   npm run footage -- walmart --redo=19,28   pick scenes 19 and 28 again (say, after
//                                       changing the prompts); the rest stay as they are
//
// Scenes already in footage.json are kept. To swap a pick, copy one of the scene's
// alternates into its "pick" and run this again; to re-pick from scratch, delete the
// scene's entry.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, prompt, totalSpent } from "./claude.mjs";
import { prepareAerials } from "./aerial.mjs";
import { searchArchive } from "./archive.mjs";
import { findFiling, formOf, isSEC, looksLikeFiling } from "./edgar.mjs";
import { loadEnv } from "./env.mjs";
import { watchClips } from "./gemini-watch.mjs";
import { searchLocPhotos, searchNewspapers, trimBorders } from "./loc.mjs";
import { agentFor, photoURL, politeFetch, savedSearch, searchCommons, searchCommonsPeople, searchCommonsVideos } from "./commons.mjs";
import { coverrPage, searchCoverr } from "./coverr.mjs";
import { prepareLogos } from "./logos.mjs";
import { captureWebsites, dateOf } from "./website.mjs";
import { APPROVED, findVideo } from "./notion.mjs";
import { MIN_SHOTS } from "./photos.mjs";
import { videoDir } from "./paths.mjs";
import { rendition, searchPhotos, searchVideos, tagScore } from "./pixabay.mjs";
import { downloadStretch, shotSheet } from "./shots.mjs";
import { fitScore, planSplits, repeatedLibrary, SPLIT_SECONDS } from "./splits.mjs";

const args = process.argv.slice(2);
const force = args.includes("--force");
// Scene numbers to pick again even though nothing in them changed, e.g. after editing the prompts.
const redo = new Set((args.find((a) => a.startsWith("--redo="))?.slice(7) ?? "").split(",").filter(Boolean).map(Number));
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;

const FOOTAGE_TYPES = ["stock", "image", "aerial"];
// Scenes that show a graphic over a shot of their own, found the way an image
// scene's is: a number over the place or thing it's about.
const BACKDROP_TYPES = ["number"];
// Most candidates per scene from each source. Aerial scenes only use Commons: stock
// drone shots can't show the actual place.
const PER_SCENE = { company: 3, video: 4, coverr: 3, commonsVideo: 2, archive: 2, loc: 2, newspaper: 2, pixabayPhoto: 2, commons: 3, aerialCommons: 5 };
// An Archive film runs ten to twenty minutes, so its sheet samples more of it.
const ARCHIVE_STILLS = 12;
const PER_QUERY = 2;
const PER_UPLOADER = 2;
const MIN_TAG_SCORE = 0.5;
const SCENES_PER_CALL = 8;
// In the video's first minute, every picture is the main place itself (lesson 7):
// Walmart's biggest drop came over two other towns' Walmarts in its first 30 s.
const HOOK_SECONDS = 60;

// US states, for telling a stand-in from somewhere else by its title
// ("Walmart in Newton, Mississippi", "Walmart Supercenter - Quincy, FL").
const STATES = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
// The states a title names, in full or as a postal code after a comma.
function statesIn(text) {
  const found = new Set();
  // The longer names first, so "West Virginia" isn't also read as "Virginia".
  let rest = text;
  for (const [code, name] of Object.entries(STATES).sort((a, b) => b[1].length - a[1].length)) {
    const re = new RegExp(`(^|[^\\p{L}])${name}($|[^\\p{L}])`, "iu");
    if (re.test(rest)) {
      found.add(code);
      rest = rest.replace(new RegExp(name, "ig"), " ");
    }
  }
  for (const m of text.matchAll(/,\s*([A-Z]{2})\b/g)) if (STATES[m[1]]) found.add(m[1]);
  return found;
}

/**
 * The first-minute rule (lesson 7: no stand-ins in the hook). Which scenes start
 * in the first HOOK_SECONDS, and which candidates may show there: never stock
 * (it can't be the main place), and never a picture whose title puts it in
 * another state. The main place's names come from the draft (main-place.txt), or
 * else from the place the plan points the most scenes at, which also gives its
 * state. A photo of a named person, and an aerial of the place, are exempt.
 */
export function hookRule(plan, timed, names = []) {
  const starts = new Map();
  let clock = 0;
  for (const s of plan.scenes) {
    starts.set(s.id, clock);
    clock += timed.get(s.id) ?? s.estSeconds ?? 0;
  }
  const count = {};
  for (const s of plan.scenes) if (s.place) count[s.place] = (count[s.place] ?? 0) + 1;
  const places = Object.entries(count).sort((a, b) => b[1] - a[1]).map(([p]) => p);
  if (!names.length && places[0]) names = [places[0].split(",")[0].trim()];
  if (!names.length) return null;
  const full = places.find((p) => p.toLowerCase().startsWith(names[0].toLowerCase())) ?? "";
  const home = statesIn(full);
  const early = (scene) => scene.type !== "aerial" && !scene.person && (starts.get(scene.parent ?? scene.id) ?? Infinity) < HOOK_SECONDS;
  const allowed = (c) => {
    if (["Pixabay", "Coverr"].includes(c.source)) return false;
    const elsewhere = [...statesIn(`${c.title ?? ""} ${c.about ?? ""}`)].filter((st) => !home.has(st));
    return home.size === 0 || elsewhere.length === 0;
  };
  return { names, early, allowed };
}
// A clip can be slowed to fill a slightly longer scene.
const MIN_LENGTH_SHARE = 0.75;
const SYSTEM = "You choose footage for a faceless YouTube channel of case studies on how the world really works.";

const Picks = z.object({
  picks: z.array(
    z.object({
      scene: z.number().int(),
      candidate: z.number().int().describe("Candidate number, or 0 if none fit"),
      shot: z.number().int().describe("For a video shown as numbered stills, the number of the still to use; otherwise 0"),
      fit: z
        .enum(["exact", "close", "loose"])
        .describe("How well the pick fits: exact (it shows what the line is about), close (the right kind of thing, and nothing in it says otherwise), loose (only the least wrong of the set: a viewer could notice). For 0, loose"),
    }),
  ),
});
const Searches = z.object({ scenes: z.array(z.object({ scene: z.number().int(), queries: z.array(z.string()) })) });
const NewsSearches = z.object({
  scenes: z.array(
    z.object({
      scene: z.number().int(),
      query: z.string().describe("Two to four words a headline or story of the time would print, like 'Southdale opens' or 'steel mill strike Fairfield'"),
      from: z.number().int().describe("The first year to search"),
      to: z.number().int().describe("The last year to search, 1963 at the latest"),
    }),
  ),
});
const CommonsPlan = z.object({
  company: z.string().nullable(),
  companySearches: z.array(z.string()),
  scenes: z.array(z.object({ scene: z.number().int(), queries: z.array(z.string()), company: z.boolean() })),
});

// Runs `fn` over `items`, `size` at a time.
async function inGroups(items, size, fn) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
}

// A still shrunk to 480 pixels wide (about 190 tokens instead of 1,200), or null if
// it can't be fetched or read. It goes through a temp file: piping it into ffmpeg
// can deadlock.
let stills = 0;
async function still(url) {
  const local = !/^https?:/.test(url);
  const source = local ? url : join(tmpdir(), `video-pipeline-still-${process.pid}-${stills++}`);
  if (!local) {
    // A download cut off partway ("terminated") counts as no still, like a refused one:
    // left uncaught, it ended a run after five batches of picks (2026-12-17).
    const res = await fetch(url, { headers: { "User-Agent": agentFor(url) } }).catch(() => null);
    const body = res?.ok ? await res.arrayBuffer().catch(() => null) : null;
    if (!body) return null;
    writeFileSync(source, Buffer.from(body));
  }
  try {
    const args = ["-v", "error", "-nostdin", "-i", source, "-vf", "scale=480:-2", "-frames:v", "1", "-f", "image2", "-c:v", "mjpeg", "-q:v", "4", "-"];
    return execFileSync("ffmpeg", args, { timeout: 30_000, stdio: ["ignore", "pipe", "ignore"] }).toString("base64");
  } catch {
    return null;
  } finally {
    if (!local) rmSync(source, { force: true });
  }
}

// A look at each new pick from outside the story's own photos, for what gives it
// away as the wrong place or time: plates, signs or script from abroad, traffic on
// the left, masks, another brand (src/prompts/vet.md). The pick prompt's own rules
// didn't hold: the mall video got a Russian mall, a masked shopper and a yellow
// European plate. One to three stills each, about 640 pixels wide.
const Vetting = z.object({
  picks: z.array(
    z.object({
      scene: z.number().int(),
      problem: z.string().nullable().describe("What gives it away as the wrong place or time, in a few words, or null if nothing does"),
    }),
  ),
});
const VET_PER_CALL = 8;
const isSingle = (pick) => Boolean(pick) && ["photo", "video"].includes(pick.kind);
function stillsOf(dir, pick, seconds) {
  const file = join(dir, pick.file ?? "");
  if (!pick.file || !existsSync(file)) return [];
  const grab = (at) => {
    try {
      const seek = at == null ? [] : ["-ss", at.toFixed(2)];
      const args = ["-v", "error", "-nostdin", ...seek, "-i", file, "-vf", "scale=640:-2", "-frames:v", "1", "-f", "image2", "-c:v", "mjpeg", "-q:v", "4", "-"];
      return execFileSync("ffmpeg", args, { timeout: 30_000, stdio: ["ignore", "pipe", "ignore"] }).toString("base64") || null;
    } catch {
      return null;
    }
  };
  if (pick.kind !== "video") return [grab(null)].filter(Boolean);
  // What plays: a stretch is cut to length already; a whole clip starts half a second in.
  const skip = pick.encodings ? 0 : 0.5;
  const span = Math.max(0.5, Math.min((pick.duration ?? seconds) - skip, seconds));
  return [0.15, 0.5, 0.85].map((k) => grab(skip + span * k)).filter(Boolean);
}
// Returns a Map of scene id to the problem found, or null for none; a pick with no
// readable still isn't in it.
async function vetPicks(dir, title, places, list) {
  const problems = new Map();
  const groups = [];
  for (let i = 0; i < list.length; i += VET_PER_CALL) groups.push(list.slice(i, i + VET_PER_CALL));
  await inGroups(groups, 3, async (group) => {
    const content = [{ type: "text", text: prompt("vet", { title, places }, { lessons: false }) }];
    const shown = new Set();
    for (const { scene, entry } of group) {
      const frames = stillsOf(dir, entry.pick, scene.seconds);
      if (!frames.length) continue;
      shown.add(scene.id);
      content.push({ type: "text", text: `\n## Scene ${scene.id}\nLine: ${scene.narration}\nPicture: ${entry.pick.kind} from ${entry.pick.source}, ${entry.pick.about ?? entry.pick.title ?? ""}` });
      for (const data of frames) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
    }
    if (!shown.size) return;
    const reply = await ask({
      label: `footage check, scenes ${group[0].scene.id}-${group.at(-1).scene.id}`,
      effort: "low",
      maxTokens: 8000,
      system: SYSTEM,
      user: content,
      format: betaZodOutputFormat(Vetting),
    });
    for (const { scene, problem } of Vetting.parse(JSON.parse(reply)).picks) if (shown.has(scene)) problems.set(scene, problem?.trim() || null);
  });
  return problems;
}

const sceneKey = (scene) => JSON.stringify([scene.visual, scene.search, ...(scene.change ? [scene.change] : []), ...(scene.photos ? [scene.photos] : [])]);

// Each shot of a photo set (src/photos.mjs) is found like a scene of its own,
// under an ID of its own: scene 78's second shot is 78002.
const SHOT_IDS = 1000;
const shotId = (id, k) => id * SHOT_IDS + k + 1;

// Commons photos of a named person, kept only when they're plainly that person:
// several people share a name (a Fargo mayor and a Florida congressman are both
// Tim Mahoney), so with more than one person under the name, only titles that
// also say who this one is (a place or organization from their role) are kept,
// and with none that do, none at all.
const GENERIC = new Set(["mayor", "former", "time", "then", "city", "town", "county", "state", "council", "board", "member", "professor", "president", "chief", "executive", "officer", "director", "official", "representative", "speaking", "photo", "portrait", "with", "from", "that", "this"]);
function whoTheyAre(shot, photos) {
  if (photos.length <= 1) return photos;
  const name = new Set(shot.person.toLowerCase().match(/\p{L}+/gu));
  const context = new Set([...`${shot.role ?? ""} ${shot.visual}`.toLowerCase().matchAll(/\p{L}{4,}/gu)].map((m) => m[0]).filter((w) => !name.has(w) && !GENERIC.has(w)));
  return photos.filter((p) => [...context].some((w) => p.title.toLowerCase().includes(w)));
}

// Real photos gathered for this video by hand or by src/library.mjs, in
// photos/library.json: portraits and press-kit headshots, stills from official
// meeting recordings, clippings of news articles with their photo.
function loadLibrary(dir) {
  const path = join(dir, "photos", "library.json");
  if (!existsSync(path)) return [];
  return JSON.parse(readFileSync(path, "utf8")).filter((e) => e.file && existsSync(join(dir, e.file)));
}
const fromLibrary = (dir, e) => ({
  id: `l-${e.id}`,
  source: e.source,
  kind: "photo",
  about: `Title: ${e.shows}${e.kind === "clipping" ? " (a clipping of the news article, its photo and headline)" : e.kind === "still" ? " (a still from the official recording)" : e.kind === "logo" ? " (the company's own logo, cut out on a clear background)" : ""}`,
  title: e.shows,
  pageURL: e.pageURL ?? null,
  author: e.author ?? e.source,
  license: e.license ?? null,
  credit: e.credit ?? null,
  person: e.person ?? null,
  width: e.width,
  height: e.height,
  thumbnail: join(dir, e.file),
  file: e.file,
  local: true,
  clipping: e.kind === "clipping",
  query: "library",
});
// A caption planned for a shot shows only when the photo found is of the thing
// it names (it shares a word with the photo's title), so a stand-in is never
// labelled as the real place.
const labelFits = (label, pick) => {
  const words = (label.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !["sept", "nov", "dec", "oct", "aug"].includes(w));
  const title = `${pick.title ?? ""} ${pick.about ?? ""}`.toLowerCase();
  return words.some((w) => title.includes(w));
};
const sameName = (a, b) => Boolean(a && b) && a.toLowerCase().split(/\s+/).at(-1) === b.toLowerCase().split(/\s+/).at(-1);

// Candidates the picker let through despite its rules, filtered out before it sees
// them: clips tagged as horror, clips tagged with a place outside the US (unless the
// scene is about that place), and scanned maps or records offered as a photo of a place.
const OFF_TONE = ["horror", "halloween", "scary", "spooky", "creepy", "zombie", "ghost", "haunted", "blood", "monster", "nightmare", "demon", "skull"];
const ABROAD = [
  "europe", "european", "germany", "deutschland", "berlin", "munich", "hamburg", "frankfurt", "cologne", "düsseldorf", "france", "paris",
  "italy", "rome", "spain", "madrid", "barcelona", "portugal", "lisbon", "england", "london", "britain", "uk", "scotland", "ireland",
  "dublin", "netherlands", "amsterdam", "belgium", "brussels", "austria", "vienna", "switzerland", "zurich", "poland", "warsaw", "czech",
  "prague", "hungary", "budapest", "croatia", "bosnia", "sarajevo", "serbia", "romania", "bulgaria", "greece", "athens", "istanbul",
  "russia", "moscow", "ukraine", "kyiv", "sweden", "stockholm", "norway", "oslo", "denmark", "copenhagen", "finland", "helsinki",
  "iceland", "india", "mumbai", "delhi", "beijing", "shanghai", "hong kong", "japan", "tokyo", "korea", "seoul", "vietnam", "thailand",
  "bangkok", "indonesia", "bali", "philippines", "malaysia", "singapore", "australia", "sydney", "melbourne", "new zealand", "brazil",
  "argentina", "mexico", "canada", "ontario", "quebec", "alberta", "british columbia", "toronto", "vancouver", "montreal", "africa", "nigeria", "kenya", "egypt", "cairo", "morocco",
  "dubai", "israel", "iran", "isfahan", "tehran", "iraq", "baghdad", "najaf", "pakistan", "bangladesh", "nepal",
];
// Commons videos that are never the footage this channel wants: police bodycams and
// chases, trailers, product reviews and sit-down interviews.
const VIDEO_JUNK = /\b(bodycam|body cam|dashcam|shooting|shoots?|police|sheriff|deputy|officers?|suspect|pursuit|chase|pit maneuver|arrest|busted|stealing|trailer|review|interview|endorses|gameplay)\b/i;
const MAPLIKE = /\b(maps?|census|plat|survey|enumeration|diagram|blueprint|floor plan|site plan|locator)\b/i;
function allowed(scene, text, kind) {
  const about = `${scene.narration} ${scene.place ?? ""} ${scene.visual}`.toLowerCase();
  // US places that contain a foreign name.
  const t = text.toLowerCase().replace(/\bnew (mexico|england|london|york|jersey|hampshire|orleans)\b/g, "");
  const named = (word) => new RegExp(`(^|[^\\p{L}])${word}($|[^\\p{L}])`, "u").test(t) && !about.includes(word);
  if (OFF_TONE.some(named) || ABROAD.some(named)) return false;
  return kind !== "commons" || !MAPLIKE.test(text) || (scene.type !== "aerial" && /\bmap\b/i.test(scene.visual));
}

// Logos, seals, icons and cut-outs aren't photos of anything. Shown full-frame as
// a 3D photo, Moody's logo (a wide transparent PNG) read "OODY", and a Pixabay
// magnifying-glass cut-out streaked the frame (fixes.md, 2026-12-04). A scene that
// asks for a logo or a seal can still have one.
const NOT_A_PHOTO = /\b(logos?|logotype|wordmark|seal|emblem|insignia|icons?|coat of arms|clip ?art|cut-?out|isolated|transparent|vector|png|svg)\b/i;
function photoLike(scene, text, url = "") {
  if (/\b(logo|seal|emblem|insignia|coat of arms)\b/i.test(scene.visual ?? "")) return true;
  return !NOT_A_PHOTO.test(text ?? "") && !/\.(png|svg|gif)(\?|$)/i.test(url || text || "");
}

// Pixabay hits whose tags match the query, best matches first.
const byTags = (hits, q) =>
  hits
    .map((hit) => ({ hit, score: tagScore(hit, q) }))
    .filter((m) => m.score >= MIN_TAG_SCORE)
    .sort((a, b) => b.score - a.score)
    .map((m) => m.hit);

const PIXABAY_LICENSE = "Pixabay Content License";
function fromVideo(hit, query) {
  const v = rendition(hit);
  return {
    id: String(hit.id),
    source: "Pixabay",
    kind: "video",
    about: `${hit.duration} seconds. Tags: ${hit.tags}`,
    pageURL: hit.pageURL,
    author: hit.user,
    license: PIXABAY_LICENSE,
    duration: hit.duration,
    width: v.width,
    height: v.height,
    url: v.url,
    thumbnail: hit.videos.tiny.thumbnail,
    query,
  };
}
const fromPixabayPhoto = (hit, query) => ({
  id: `p${hit.id}`,
  source: "Pixabay",
  kind: "photo",
  about: `Tags: ${hit.tags}`,
  pageURL: hit.pageURL,
  author: hit.user,
  license: PIXABAY_LICENSE,
  width: 1280,
  height: Math.round((1280 * hit.imageHeight) / hit.imageWidth),
  url: hit.largeImageURL,
  thumbnail: hit.webformatURL,
  query,
});
const fromCoverr = (hit, query) => ({
  id: `cv${hit.id}`,
  source: "Coverr",
  kind: "video",
  about: `${Math.round(hit.duration)} seconds. Title: ${hit.title}. Tags: ${(hit.tags ?? []).join(", ")}`,
  title: hit.title,
  pageURL: coverrPage(hit),
  author: "Coverr",
  license: "Coverr License",
  duration: Number(hit.duration),
  width: hit.max_width,
  height: hit.max_height,
  url: hit.urls.mp4_download,
  thumbnail: hit.poster ?? hit.thumbnail,
  query,
});
const fromCommons = (photo, query) => ({
  id: `c${photo.pageid}`,
  source: "Wikimedia Commons",
  kind: "photo",
  about: `Title: ${photo.title}`,
  title: photo.title,
  pageURL: photo.pageURL,
  author: photo.author,
  license: photo.license,
  width: photo.width,
  height: photo.height,
  thumbnail: photo.thumbnail,
  query,
});

const fromCommonsVideo = (video, query) => ({
  id: `v${video.pageid}`,
  pageid: video.pageid,
  source: "Wikimedia Commons",
  kind: "video",
  about: `Title: ${video.title}. ${Math.round(video.duration)} seconds at ${video.width}×${video.height}, shown as numbered stills, one from each uninterrupted stretch long enough for the scene`,
  title: video.title,
  pageURL: video.pageURL,
  author: video.author,
  license: video.license,
  width: video.width,
  height: video.height,
  encodings: video.encodings,
  videoLength: video.duration,
  query,
});

const fromArchive = (film, query) => ({
  id: `a${film.identifier}`,
  pageid: `ia-${film.identifier}`,
  source: "Internet Archive",
  kind: "video",
  about: `Title: ${film.title} (${film.year ?? "year unknown"}), from ${film.collection}. ${Math.round(film.duration)} seconds of old film at ${film.width}×${film.height}, shown as numbered stills, one from each uninterrupted stretch long enough for the scene. The catalog says: ${film.description || "nothing"}`,
  title: film.title,
  year: film.year,
  pageURL: film.pageURL,
  author: film.author,
  license: film.license,
  width: film.width,
  height: film.height,
  encodings: film.encodings,
  videoLength: film.duration,
  stills: ARCHIVE_STILLS,
  query,
});

// The Library of Congress (src/loc.mjs): old photos it marks "No known
// restrictions", credited to their collection, and newspaper pages from
// Chronicling America cropped around the words searched, which land as a print
// like any clipping.
const titleCase = (s = "") => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase()).replace(/\b(And|Of|The|In|On|For)\b/g, (w) => w.toLowerCase());
const fromLoc = (photo, query) => ({
  id: `loc-${photo.id}`,
  source: "Library of Congress",
  kind: "photo",
  about: `Title: ${photo.title}${photo.date ? ` (${String(photo.date).slice(0, 4)})` : ""}${photo.states.length ? `, in ${photo.states.join(", ")}` : ""}, from the ${titleCase(photo.collection)}`,
  title: photo.title,
  year: Number(String(photo.date ?? "").slice(0, 4)) || null,
  pageURL: photo.pageURL,
  author: titleCase(photo.collection),
  license: "No known restrictions",
  width: photo.width,
  height: photo.height,
  url: photo.url,
  thumbnail: photo.thumbnail,
  query,
});
const fromNewspaper = (page, query) => ({
  id: `news-${page.id}`,
  source: "Library of Congress, Chronicling America",
  kind: "photo",
  about: `A crop of a newspaper page, ${page.title}, around the words "${query}"${page.states.length ? ` (a paper in ${page.states.join(", ")})` : ""}. Its text reads: ${page.snippet}`,
  title: page.title,
  year: Number(String(page.date ?? "").slice(0, 4)) || null,
  pageURL: page.pageURL,
  author: page.title,
  license: "No known restrictions",
  width: page.width,
  height: page.height,
  url: page.url,
  thumbnail: page.thumbnail,
  clipping: true,
  newspaper: true,
  query,
});

const sceneList = (scenes, tried = new Map()) =>
  scenes
    .map((s) => {
      const lines = [`## Scene ${s.id} (${s.type})`, `On screen: ${s.visual}`, `Narration: ${s.narration}`];
      if (s.place) lines.push(`Place: ${s.place}`);
      if (tried.has(s.id)) lines.push(`Already searched: ${tried.get(s.id).join(" | ")}`);
      return lines.join("\n");
    })
    .join("\n\n");

// The search plans and picks paid for so far in this run, kept in footage/searches.json
// until the run is done: a run that stops partway (Wikimedia Commons too busy,
// 2026-12-16; a download cut off, 2026-12-17) then picks up with the same answers,
// whose finished searches are cached, instead of paying for them again. A pick's
// key covers its pictures too, so it's reused only for the same candidates.
let plansPath = null;
const readPlans = () => (plansPath && existsSync(plansPath) ? JSON.parse(readFileSync(plansPath, "utf8")) : {});
async function planned(request) {
  const asked = typeof request.user === "string" ? request.user : JSON.stringify(request.user);
  const key = createHash("sha256").update(`${request.label}\n${asked}`).digest("hex").slice(0, 16);
  const kept = readPlans()[key];
  if (kept) {
    console.log(`   ${request.label}: kept from the run that stopped`);
    return kept;
  }
  const reply = await ask(request);
  if (plansPath) {
    // Read again: calls running side by side each add their own answer.
    mkdirSync(dirname(plansPath), { recursive: true });
    writeFileSync(plansPath, JSON.stringify({ ...readPlans(), [key]: reply }));
  }
  return reply;
}

// Wikimedia Commons searches. While nothing but search plans has been paid for, one
// that's refused stops the run (it picks up later with the same plans). Once Claude
// has picked footage, which isn't saved until every pick is in, the run goes on
// without asking Commons again instead of losing the picks. --saved-commons starts that
// way, for a day when Commons is busy for hours (Rite Aid, 2026-12-27). Searches
// already answered are used either way.
const commons = { optional: false, down: args.includes("--saved-commons"), skipped: 0 };
async function fromCommonsSearch(search, q) {
  if (commons.down) {
    const saved = savedSearch(search, q);
    if (!saved) commons.skipped++;
    return saved ?? [];
  }
  return search(q).catch((err) => {
    if (!commons.optional) throw err;
    commons.down = true;
    console.log(`  ${err.message} Searching the other sources only, so the picks so far are kept.`);
    return [];
  });
}

// Asks Claude for searches, scene by scene. Returns scene ID → queries.
async function suggestSearches(label, promptName, title, scenes, tried = new Map()) {
  const reply = await planned({
    label,
    effort: "medium",
    maxTokens: 16000,
    system: SYSTEM,
    user: prompt(promptName, { title, scenes: sceneList(scenes, tried) }),
    format: betaZodOutputFormat(Searches),
  });
  return new Map(Searches.parse(JSON.parse(reply)).scenes.map((s) => [s.scene, s.queries.slice(0, 3)]));
}

// Newspaper searches for the scenes about a dated event before 1964. Returns scene
// ID → { query, from, to }.
async function planNewspapers(title, scenes) {
  const reply = await planned({
    label: "newspaper searches",
    effort: "medium",
    maxTokens: 8000,
    system: SYSTEM,
    user: prompt("newspapers", { title, scenes: sceneList(scenes) }),
    format: betaZodOutputFormat(NewsSearches),
  });
  const ids = new Set(scenes.map((s) => s.id));
  return new Map(
    NewsSearches.parse(JSON.parse(reply))
      .scenes.filter((s) => ids.has(s.scene) && s.query.trim() && s.from <= 1963)
      .map((s) => [s.scene, { query: s.query.trim(), from: Math.max(1770, s.from), to: Math.min(1963, Math.max(s.from, s.to)) }]),
  );
}

// Commons searches scene by scene and, when the video is about a company, searches
// for that company's own recognizable things and which scenes are about it.
async function planCommons(title, scenes) {
  const reply = await planned({
    label: "commons searches",
    effort: "medium",
    maxTokens: 16000,
    system: SYSTEM,
    user: prompt("commons", { title, scenes: sceneList(scenes) }),
    format: betaZodOutputFormat(CommonsPlan),
  });
  const plan = CommonsPlan.parse(JSON.parse(reply));
  const company = plan.company?.trim() || null;
  return {
    queries: new Map(plan.scenes.map((s) => [s.scene, s.queries.slice(0, 3)])),
    company,
    companySearches: company ? plan.companySearches.slice(0, 8) : [],
    companyScenes: new Set(company ? plan.scenes.filter((s) => s.company).map((s) => s.scene) : []),
  };
}

// Commons photos and videos whose title names the company: its vans, trucks,
// buildings, signs. Offered to every scene about it, so a viewer sees who the
// story is about instead of an unbranded stand-in.
async function companyPool(company, searches) {
  const named = new RegExp(`(^|[^\\p{L}])${company.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu");
  const pool = [];
  const seen = new Set();
  for (const q of searches) {
    for (const v of await searchCommonsVideos(q)) {
      if (named.test(v.title) && !VIDEO_JUNK.test(v.title) && !seen.has(v.title)) pool.push({ video: v, query: q }), seen.add(v.title);
    }
    for (const p of await searchCommons(q)) {
      if (named.test(p.title) && !MAPLIKE.test(p.title) && !seen.has(p.title)) pool.push({ photo: p, query: q }), seen.add(p.title);
    }
  }
  return pool;
}

// The pool's items in order of how many words they share with the scene.
function forScene(scene, pool) {
  const words = (text) => new Set(text.toLowerCase().match(/\p{L}{4,}/gu) ?? []);
  const about = words(`${scene.visual} ${scene.narration} ${(scene.search ?? []).join(" ")}`);
  const score = (item) => [...words(`${(item.photo ?? item.video).title} ${item.query}`)].filter((w) => about.has(w)).length;
  return pool.map((item, i) => ({ item, i, s: score(item) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.item);
}

// Claude picks each scene's footage from a still of every candidate. Returns scene
// ID → the chosen candidate, or null where none fit. In the first minute, only
// candidates of the main place itself are offered (`hook`, from hookRule()).
export async function pickFootage(title, scenes, all, hook) {
  const chosen = new Map();
  const loose = [];
  const candidates = new Map([...all].map(([id, list]) => [id, list ?? []]));
  for (const scene of scenes.filter((s) => hook?.early(s))) {
    const list = candidates.get(scene.id) ?? [];
    const kept = list.filter(hook.allowed);
    candidates.set(scene.id, kept);
    if (list.length && !kept.length) console.log(`  Scene ${scene.id} is in the first minute, and all ${list.length} of its candidates are stock or from another state, so it gets none (lesson 7: no stand-ins in the hook). Better: plan it as ${hook.names[0]}'s aerial, map or photo.`);
  }
  const choosable = scenes.filter((s) => candidates.get(s.id)?.length);
  if (!choosable.length) return chosen;
  console.log(`Choosing footage for ${choosable.length} scenes...`);
  const groups = [];
  for (let i = 0; i < choosable.length; i += SCENES_PER_CALL) groups.push(choosable.slice(i, i + SCENES_PER_CALL));
  await inGroups(groups, 3, async (group) => {
    const content = [{ type: "text", text: prompt("footage", { title }) }];
    const shown = new Map();
    for (const scene of group) {
      const place = scene.place ? `\nPlace: ${scene.place}` : "";
      const person = scene.person
        ? `\nPerson: ${scene.person}${scene.role ? ` (${scene.role})` : ""}. Pick only a photo of this person, one whose title names them and fits who they are (other people can share the name); answer 0 if none does.`
        : "";
      const first = hook?.early(scene) ? `\nFirst minute: only ${hook.names[0]} itself (its own buildings, streets, stores, products, people or documents). Answer 0 rather than pick anything else, even another branch of the same chain passed off as this one.` : "";
      content.push({ type: "text", text: `\n## Scene ${scene.id} (${scene.type}, ${scene.seconds} seconds)\nOn screen: ${scene.visual}${place}${person}${first}\nNarration: ${scene.narration}` });
      const list = [];
      for (const c of candidates.get(scene.id)) {
        const sheet = c.encodings ? await shotSheet(c, scene.seconds, c.stills).catch(() => null) : null;
        const image = c.encodings ? sheet?.image : await still(c.thumbnail);
        if (!image) continue;
        list.push(sheet ? { ...c, windows: sheet.windows } : c);
        const own = c.query === "library" ? " (one of this story's own photos, approved for this video)" : "";
        content.push({ type: "text", text: `Candidate ${list.length}: ${c.kind} from ${c.source}${own}, ${c.about}` });
        content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } });
      }
      shown.set(scene.id, list);
    }
    const reply = await planned({
      label: `footage, scenes ${group[0].id}-${group.at(-1).id}`,
      effort: "medium",
      maxTokens: 16000,
      system: SYSTEM,
      user: content,
      format: betaZodOutputFormat(Picks),
    });
    for (const { scene, candidate, shot, fit } of Picks.parse(JSON.parse(reply)).picks) {
      // No pick rather than the least wrong one (the 2026-12-08 review): the scene then
      // gets an approved library photo or holds the shot before it (src/splits.mjs).
      if (candidate && fit === "loose") {
        loose.push(scene);
        chosen.set(scene, null);
        continue;
      }
      const c = shown.get(scene)?.[candidate - 1] ?? null;
      if (!c?.windows) {
        chosen.set(scene, c);
        continue;
      }
      // A Commons or Archive video plays just the chosen stretch.
      const { windows, stills, ...pick } = c;
      const w = windows[shot - 1] ?? windows[0];
      chosen.set(scene, { ...pick, start: w.start, duration: w.end - w.start });
    }
  });
  if (loose.length) console.log(`  Only a loose fit for scenes ${loose.sort((a, b) => a - b).join(", ")}, so they get none.`);
  return chosen;
}

async function main() {
  const video = await findVideo(query, "Approved");
  if (!APPROVED.includes(video.status) && !force) {
    throw new Error(`"${video.title}" is "${video.status}". Approve the script in Notion first, or add --force.`);
  }
  const dir = videoDir(video.slug);
  const planPath = join(dir, "scenes.json");
  if (!existsSync(planPath)) throw new Error(`"${video.title}" has no scenes yet. Run npm run scenes first.`);
  const plan = JSON.parse(readFileSync(planPath, "utf8"));
  // Real scene lengths once the narration exists, estimates before.
  const timingPath = join(dir, "timing.json");
  const timedScenes = existsSync(timingPath) ? JSON.parse(readFileSync(timingPath, "utf8")).scenes : [];
  const timed = new Map(timedScenes.map((s) => [s.id, s.end - s.start]));
  // Each scene's start: the narration's, or the estimates added up.
  const startOf = new Map();
  let clock = 0;
  for (const s of plan.scenes) {
    const voiced = timedScenes.find((x) => x.id === s.id);
    startOf.set(s.id, voiced ? voiced.start : clock);
    clock = voiced ? voiced.end : clock + (s.estSeconds ?? 0);
  }
  const footageDir = join(dir, "footage");
  mkdirSync(footageDir, { recursive: true });
  const footagePath = join(dir, "footage.json");
  plansPath = join(dir, "footage", "searches.json");
  const before = existsSync(footagePath) ? JSON.parse(readFileSync(footagePath, "utf8")) : {};
  const previous = before.scenes ?? [];

  const scenes = plan.scenes
    .filter((s) => FOOTAGE_TYPES.includes(s.type) || BACKDROP_TYPES.includes(s.type))
    .map((s) => ({
      ...s,
      ...(BACKDROP_TYPES.includes(s.type) ? { type: "image", behind: s.type } : {}),
      seconds: Math.round((timed.get(s.id) ?? s.estSeconds) * 10) / 10,
    }));
  const kept = new Map();
  for (const entry of previous) {
    const scene = scenes.find((s) => s.id === entry.id);
    // Aerial scenes picked before the aerial zooms existed get one now.
    if (scene && !redo.has(scene.id) && entry.key === sceneKey(scene) && (scene.type !== "aerial" || entry.zoomTried)) kept.set(scene.id, entry);
  }
  const todo = scenes.filter((s) => !kept.has(s.id));
  console.log(`Footage for "${video.title}": ${scenes.length} scenes${kept.size ? ` (${kept.size} already picked)` : ""}.`);
  // The shots of each photo set still to find, each searched like a scene.
  const shots = todo
    .filter((s) => s.photos)
    .flatMap((s) =>
      s.photos.shots.map((shot, k) => ({
        id: shotId(s.id, k),
        parent: s.id,
        type: "image",
        visual: shot.visual,
        person: shot.person,
        role: shot.role,
        narration: s.narration,
        place: s.place,
        search: [],
        seconds: Math.round(Math.max(2, s.seconds / s.photos.shots.length) * 10) / 10,
      })),
    );
  const library = loadLibrary(dir);
  if (library.length) console.log(`  ${library.length} real photos in photos/library.json to choose from`);
  // Library photos (not of a person) that fit what the scene shows or says: two
  // shared words at least, one of them a name ("Rolling Meadows", "Lansing"), so a
  // photo of one town's meeting is never offered for another's (src/splits.mjs).
  // The narration counts too, so a stock scene under a line about the place is
  // offered the place's own photos first (the 2026-12-08 review: eleven hand swaps
  // from stock to the library in the mall video).
  // `handOnly: true` on a library photo keeps it to the scenes it's placed on by
  // hand: Staples' press photos all say "Party City", which every line of that video
  // shares, so they were offered as the second picture on 14 scenes (2026-12-29).
  const libraryFor = (scene) =>
    library
      .filter((e) => !e.person && !e.handOnly)
      .map((e) => ({ e, n: fitScore(`${scene.visual} ${scene.place ?? ""} ${scene.narration ?? ""}`, e.shows) }))
      .filter((x) => x.n)
      .sort((a, b) => b.n - a.n)
      .slice(0, 4)
      .map((x) => fromLibrary(dir, x.e));

  // Each candidate goes to one scene only, and each uploader gets at most two slots
  // per scene, since popular results are often one shoot.
  const taken = new Set([...kept.values()].flatMap((e) => [e.pick, ...e.alternates].filter(Boolean).map((c) => c.id)));
  async function gather(scene, pixabayQueries, commonsQueries, archiveQueries = [], pool = [], news = null) {
    const found = { library: [], company: [], video: [], coverr: [], commonsVideo: [], archive: [], newspaper: [], loc: [], pixabayPhoto: [], commons: [] };
    const add = (bucket, limit, candidate) => {
      const list = found[bucket];
      const sameAuthor = list.filter((c) => c.author === candidate.author).length;
      if (list.length >= limit || taken.has(candidate.id) || sameAuthor >= PER_UPLOADER) return false;
      list.push(candidate);
      taken.add(candidate.id);
      return true;
    };
    const take = (bucket, limit, items) => {
      let added = 0;
      for (const item of items) if (added < PER_QUERY && add(bucket, limit, item)) added++;
    };
    const commonsLimit = scene.type === "aerial" ? PER_SCENE.aerialCommons : PER_SCENE.commons;
    // The story's own photos go to every scene they fit, not just the first.
    found.library.push(...libraryFor(scene));
    for (const { photo, video, query } of forScene(scene, pool)) {
      if (photo && allowed(scene, photo.title, "commons") && photoLike(scene, photo.title)) add("company", PER_SCENE.company, fromCommons(photo, query));
      if (video && video.duration >= scene.seconds * MIN_LENGTH_SHARE && (scene.type !== "stock" || video.width >= 1280) && allowed(scene, video.title, "commons")) {
        add("company", PER_SCENE.company, fromCommonsVideo(video, query));
      }
    }
    for (const q of commonsQueries) {
      const photos = (await fromCommonsSearch(searchCommons, q)).filter((p) => allowed(scene, p.title, "commons") && photoLike(scene, p.title));
      take("commons", commonsLimit, photos.map((p) => fromCommons(p, q)));
    }
    if (scene.type !== "aerial") {
      for (const q of commonsQueries) {
        // Stock scenes need sharp footage; real footage of a named place can be older.
        const videos = (await fromCommonsSearch(searchCommonsVideos, q)).filter(
          (v) => (scene.type !== "stock" || v.width >= 1280) && v.duration >= scene.seconds * MIN_LENGTH_SHARE && !VIDEO_JUNK.test(v.title) && allowed(scene, v.title, "commons"),
        );
        take("commonsVideo", PER_SCENE.commonsVideo, videos.map((v) => fromCommonsVideo(v, q)));
      }
      for (const q of archiveQueries) {
        const films = (await searchArchive(q).catch(() => [])).filter(
          (f) => f.duration >= scene.seconds * MIN_LENGTH_SHARE && !VIDEO_JUNK.test(f.title) && allowed(scene, f.title, "archive"),
        );
        take("archive", PER_SCENE.archive, films.map((f) => fromArchive(f, q)));
      }
      // Library of Congress photos: of the place by name (its first Commons search),
      // and of the kind of place back then for a scene about the past.
      for (const q of [...commonsQueries.slice(0, 1), ...archiveQueries.slice(0, 1)]) {
        const photos = (await searchLocPhotos(q).catch(() => [])).filter((p) => allowed(scene, `${p.title} ${p.states.join(" ")}`, "commons") && photoLike(scene, p.title));
        take("loc", PER_SCENE.loc, photos.map((p) => fromLoc(p, q)));
      }
      if (news) {
        const pages = await searchNewspapers(news.query, news).catch((err) => {
          console.log(`  Scene ${scene.id}: the newspaper search failed (${err.message}).`);
          return [];
        });
        take("newspaper", PER_SCENE.newspaper, pages.filter((p) => allowed(scene, p.title)).map((p) => fromNewspaper(p, news.query)));
      }
      // One Coverr search a scene, since the free plan allows 50 an hour. No
      // AI-generated clips: the channel shows real things.
      for (const q of pixabayQueries.slice(0, 1)) {
        const clips = (await searchCoverr(q)).filter(
          (h) =>
            h.urls?.mp4_download && !h.is_vertical && h.max_width > h.max_height && h.max_width >= 1280 && h.is_ai_generated !== true && h.is_premium !== true &&
            h.duration >= scene.seconds * MIN_LENGTH_SHARE && allowed(scene, `${h.title} ${(h.tags ?? []).join(" ")}`),
        );
        take("coverr", PER_SCENE.coverr, clips.map((h) => fromCoverr(h, q)));
      }
      for (const q of pixabayQueries) {
        const videos = (await searchVideos(q)).filter((h) => {
          const v = rendition(h);
          return v && v.width > v.height && v.width >= 1280 && !h.isAiGenerated && !h.isLowQuality && h.duration >= scene.seconds * MIN_LENGTH_SHARE && allowed(scene, h.tags);
        });
        take("video", PER_SCENE.video, byTags(videos, q).map((h) => fromVideo(h, q)));
        const photos = (await searchPhotos(q)).filter((h) => h.imageWidth > h.imageHeight && h.imageWidth >= 1920 && !h.isAiGenerated && allowed(scene, h.tags) && photoLike(scene, h.tags, h.largeImageURL));
        take("pixabayPhoto", PER_SCENE.pixabayPhoto, byTags(photos, q).map((h) => fromPixabayPhoto(h, q)));
      }
    }
    return [...found.library, ...found.company, ...found.commonsVideo, ...found.archive, ...found.newspaper, ...found.loc, ...found.coverr, ...found.video, ...found.commons, ...found.pixabayPhoto];
  }

  // A photo set's shot: real photos only. A person's comes from the library or
  // Commons photos titled with their name (the same one can serve several
  // scenes); a place's or event's from the library and Commons.
  async function gatherShot(shot, commonsQueries) {
    const list = [];
    const add = (c, reuse = false) => {
      if (list.length >= 6 || list.some((x) => x.id === c.id) || (!reuse && taken.has(c.id))) return;
      list.push(c);
      if (!reuse) taken.add(c.id);
    };
    if (shot.person) {
      for (const e of library.filter((e) => sameName(e.person, shot.person))) add(fromLibrary(dir, e), true);
      for (const p of whoTheyAre(shot, await searchCommonsPeople(shot.person).catch(() => [])).slice(0, 4)) add(fromCommons(p, shot.person), true);
      return list;
    }
    // The library photo that best fits this shot, leaving the others for the set's other shots.
    for (const c of libraryFor(shot).filter((c) => !taken.has(c.id)).slice(0, 1)) add(c);
    for (const q of commonsQueries) {
      const photos = (await fromCommonsSearch(searchCommons, q)).filter((p) => allowed(shot, p.title, "commons") && photoLike(shot, p.title));
      for (const p of photos.slice(0, PER_QUERY)) add(fromCommons(p, q));
    }
    return list;
  }

  // Aerial scenes fly down onto the real place; only where it can't be found do
  // they look for a photo.
  const prior = [...kept.values()].filter((e) => e.pick?.kind === "aerial").map((e) => ({ id: e.id, key: `${e.pick.label}|${e.pick.sublabel ?? e.pick.label}` }));
  const zooms = await prepareAerials(video, dir, todo.filter((s) => s.type === "aerial"), prior);
  const searching = [...todo.filter((s) => !zooms.get(s.id)), ...shots];
  const candidates = new Map([...todo, ...shots].map((s) => [s.id, []]));
  if (searching.length) {
    console.log(`Planning Wikimedia Commons searches for ${searching.length} scenes${shots.length ? ` and photo-set shots` : ""}...`);
    const { queries: commonsQueries, company, companySearches, companyScenes } = await planCommons(video.title, searching.filter((s) => !s.person));
    const pool = company && companyScenes.size ? await companyPool(company, companySearches) : [];
    if (pool.length) console.log(`  ${pool.length} Wikimedia Commons photos and videos of ${company} itself, offered to the ${companyScenes.size} scenes about it`);
    // Only scenes about the past get old film; Claude leaves the rest without searches.
    const archiveScenes = searching.filter((s) => s.type !== "aerial" && !s.parent);
    const archiveQueries = archiveScenes.length ? await suggestSearches("archive searches", "archive", video.title, archiveScenes) : new Map();
    const looking = [...archiveQueries.values()].filter((q) => q.length).length;
    // Old newspapers only for scenes about a dated event before 1964 that papers
    // would have printed; Claude leaves the rest out.
    const newsSearches = archiveScenes.length ? await planNewspapers(video.title, archiveScenes) : new Map();
    if (newsSearches.size) console.log(`Searching old newspapers (Chronicling America) for ${newsSearches.size} ${newsSearches.size === 1 ? "scene" : "scenes"}; each search takes a minute or two...`);
    console.log(`Searching Pixabay, Wikimedia Commons and the Library of Congress${looking ? `, and the Internet Archive for ${looking} ${looking === 1 ? "scene" : "scenes"} about the past` : ""}...`);
    // A set's own shots first, so its scene's fallback search doesn't take their photos.
    for (const scene of [...searching.filter((s) => s.parent), ...searching.filter((s) => !s.parent)]) {
      if (scene.parent) {
        candidates.set(scene.id, await gatherShot(scene, commonsQueries.get(scene.id) ?? []));
        continue;
      }
      const offered = companyScenes.has(scene.id) && scene.type !== "aerial" ? pool : [];
      candidates.set(scene.id, await gather(scene, scene.search, commonsQueries.get(scene.id) ?? [], archiveQueries.get(scene.id) ?? [], offered, newsSearches.get(scene.id)));
    }
  }
  if (commons.skipped) console.log(`  ${commons.skipped} Wikimedia Commons searches had no saved answer and were skipped.`);
  // The first minute shows only the main place (lesson 7).
  const placePath = join(dir, "main-place.txt");
  const hook = hookRule(plan, timed, existsSync(placePath) ? readFileSync(placePath, "utf8").split("|").map((n) => n.trim()).filter(Boolean) : []);
  const chosen = await pickFootage(video.title, searching, candidates, hook);
  for (const [id, zoom] of zooms) if (zoom) chosen.set(id, zoom);

  // Where nothing fit, search again with simpler words, as an editor would.
  const retry = searching.filter((s) => !chosen.get(s.id) && !s.person);
  commons.optional = true;
  if (retry.length) {
    console.log(`Nothing fit for ${retry.length} scenes; searching again with simpler words...`);
    const tried = new Map(retry.map((s) => [s.id, [...new Set([...s.search, ...candidates.get(s.id).map((c) => c.query)])]]));
    const queries = await suggestSearches("new searches", "requery", video.title, retry, tried);
    const more = new Map();
    for (const scene of retry) more.set(scene.id, scene.parent ? await gatherShot(scene, queries.get(scene.id) ?? []) : await gather(scene, queries.get(scene.id) ?? [], queries.get(scene.id) ?? []));
    for (const [id, pick] of await pickFootage(video.title, retry, more, hook)) chosen.set(id, pick);
    for (const scene of retry) candidates.set(scene.id, [...candidates.get(scene.id), ...more.get(scene.id)]);
  }

  // A library photo picked for two scenes close together stays with the first.
  const inOrder = plan.scenes.map((s) => ({ id: s.id, start: startOf.get(s.id), pick: chosen.has(s.id) ? chosen.get(s.id) : kept.get(s.id)?.pick }));
  for (const id of repeatedLibrary(inOrder).filter((id) => chosen.has(id))) {
    console.log(`  Scene ${id}: "${chosen.get(id).title}" is on screen just before, so this scene gets none.`);
    chosen.set(id, null);
  }

  // A photo set with enough of its shots found shows them; with too few, the
  // scene shows its own single pick.
  for (const s of todo.filter((x) => x.photos)) {
    const found = s.photos.shots.map((shot, k) => ({ shot, pick: chosen.get(shotId(s.id, k)) })).filter((x) => x.pick);
    const enough = found.length >= MIN_SHOTS[s.photos.layout];
    const shown = found.map(({ shot, pick }, k) => ({ ...pick, cue: k === 0 ? null : shot.cue, person: shot.person, role: shot.role, label: shot.label && labelFits(shot.label, pick) ? shot.label : null }));
    if (enough) chosen.set(s.id, { id: `set-${s.id}`, kind: "set", layout: s.photos.layout, shots: shown });
    // One photo of a named person, or one clipping, still comes in as a print.
    else if (found.length === 1 && (shown[0].person || shown[0].clipping)) chosen.set(s.id, { id: `set-${s.id}`, kind: "set", layout: shown[0].person ? "person" : "prints", shots: shown });
    // One other real photo of the set beats nothing.
    else if (found.length && !chosen.get(s.id)) chosen.set(s.id, found[0].pick);
    const missed = s.photos.shots
      .map((shot, k) => ({ shot, id: shotId(s.id, k) }))
      .filter(({ id }) => !chosen.get(id))
      .map(({ shot, id }) => `${shot.person ?? shot.visual.slice(0, 40)} (${candidates.get(id)?.length ?? 0} offered)`);
    console.log(`  Scene ${s.id} (${s.photos.layout}): ${found.length} of ${s.photos.shots.length} photos found${enough ? "" : ", so it shows one picture"}${missed.length ? `; none for ${missed.join(", ")}` : ""}`);
  }
  for (const sh of shots) {
    chosen.delete(sh.id);
    candidates.delete(sh.id);
  }

  // Website scenes show the real page: your own screenshot when there's one in
  // screenshots/<scene>.png (or .jpg, with its marks in <scene>.json), otherwise a capture (src/website.mjs), or
  // with `dates`, the page on each date. Document scenes whose source is a web
  // page or a PDF show the real article or pages, with the quoted words
  // highlighted, whenever the quote is really on it; otherwise they keep the
  // paper card.
  // A document quoting an SEC filing, with no link to the filing itself, is shown
  // as the real filing when EDGAR's full-text search finds the quote (src/edgar.mjs).
  for (const s of plan.scenes.filter((s) => s.type === "document" && s.document?.quote && looksLikeFiling(s.document) && !isSEC(s.document.url ?? ""))) {
    const year = String(s.document.date ?? "").match(/\b(19|20)\d\d\b/)?.[0] ?? null;
    const filing = await findFiling({ quote: s.document.quote, company: s.document.source, year, form: formOf(s.document) }).catch(() => null);
    if (!filing) continue;
    console.log(`  Scene ${s.id}: the quote is in ${filing.company}'s ${filing.form} of ${filing.date} on EDGAR; showing that filing.`);
    s.document = { ...s.document, url: filing.url, date: s.document.date ?? filing.date };
  }
  const webScenes = plan.scenes.filter((s) => (s.type === "website" && s.website) || (s.type === "document" && s.document?.url));
  const requestFor = (s) => {
    if (s.type === "website") return { id: s.id, ...s.website };
    const { url, date, quote = null, highlight = null } = s.document;
    return { id: s.id, url, date: dateOf(date), quote, highlight: quote ? highlight : null, article: true };
  };
  const webKey = (s) => (s.type === "website" ? JSON.stringify(s.website) : JSON.stringify(requestFor(s)));
  const webEntries = new Map();
  const capturing = [];
  for (const s of webScenes) {
    const own = s.type === "website" && ["png", "jpg", "jpeg"].map((ext) => `screenshots/${s.id}.${ext}`).find((f) => existsSync(join(dir, f)));
    if (own) {
      const [width, height] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", join(dir, own)], { encoding: "utf8" }).trim().split(",").map(Number);
      // Shown at a browser's width; a Retina screenshot is twice that.
      const scale = width > 2000 ? 2 : 1;
      // screenshots/<scene>.json, if there is one: the words to mark, as rectangles
      // in the picture's pixels, how ("highlight" or "underline"), and when it was
      // taken ("December 2026"), for the caption.
      const notes = join(dir, `screenshots/${s.id}.json`);
      const { marks = null, mark = "highlight", taken = null } = existsSync(notes) ? JSON.parse(readFileSync(notes, "utf8")) : {};
      const shown = marks?.length ? { marks: marks.map((m) => ({ x: m.x / scale, y: m.y / scale, width: m.width / scale, height: m.height / scale })), mark } : {};
      if (shown.marks) {
        const [x, y] = [Math.min(...shown.marks.map((m) => m.x)), Math.min(...shown.marks.map((m) => m.y))];
        shown.focus = { x, y, width: Math.max(...shown.marks.map((m) => m.x + m.width)) - x, height: Math.max(...shown.marks.map((m) => m.y + m.height)) - y };
      }
      webEntries.set(s.id, { id: s.id, type: "website", key: webKey(s), pick: { id: `web-${s.id}`, kind: "website", source: "Screenshot", file: own, url: s.website.url, pageURL: s.website.url, archived: null, title: null, width: width / scale, height: height / scale, box: null, taken, ...shown } });
      continue;
    }
    // A capture that failed isn't tried again (the document keeps its card)
    // unless the scene changes or is listed in --redo.
    const old = previous.find((e) => e.id === s.id);
    const usable = !old?.pick || (old.pick.kind === "website" && old.pick.source !== "Screenshot" && existsSync(join(dir, old.pick.file)));
    if (old?.key === webKey(s) && usable && !redo.has(s.id)) webEntries.set(s.id, old);
    else capturing.push(s);
  }
  if (capturing.length) {
    const pages = capturing.filter((s) => s.type === "website").length;
    const articles = capturing.length - pages;
    console.log(
      `Capturing ${[pages && `${pages} web ${pages === 1 ? "page" : "pages"}`, articles && `${articles} ${articles === 1 ? "source" : "sources"} for document scenes`].filter(Boolean).join(" and ")} (Wayback Machine copies where there are any)...`,
    );
    // A document's heading is how a PDF's title is found on its first page.
    const shots = await captureWebsites(capturing.map((s) => ({ ...requestFor(s), heading: s.document?.heading ?? null })), dir);
    const marked = { highlight: "quote highlighted", underline: "headline underlined", circle: "words circled" };
    const what = (pick) => {
      if (pick.versions) return `the page on ${pick.versions.map((v) => v.archived).join(", then ")}`;
      const from = pick.source === "Live page" ? "live page" : pick.source === "PDF" ? "PDF" : `archived ${pick.archived}`;
      const pages = pick.pages ? `, ${pick.pages.length > 1 ? `pages ${pick.pages.join(" and ")}` : "first page"}` : "";
      return `${from}${pages}${pick.marks?.length ? `, ${pick.pages && pick.mark === "underline" ? "title underlined" : marked[pick.mark]}` : ""}`;
    };
    for (const s of capturing) {
      const { pick = null, error, note } = shots.get(s.id) ?? {};
      if (error) console.log(`  Scene ${s.id}: ${s.type === "website" ? "no picture of" : "keeps its paper card, no page for"} ${requestFor(s).url}: ${error}`);
      else console.log(`  Scene ${s.id}: ${what(pick)}${note ? ` (${note})` : ""}`);
      webEntries.set(s.id, { id: s.id, type: s.type, key: webKey(s), pick });
    }
  }

  // Logos and seals for the named parties in flow diagrams (src/logos.mjs).
  const flows = plan.scenes.filter((s) => s.type === "flow" && s.flow);
  const logos = await prepareLogos(dir, flows, before.logos ?? []);

  // Download the picks, including any swapped in by hand.
  const entries = new Map(kept);
  for (const scene of todo) {
    const pick = chosen.get(scene.id) ?? null;
    entries.set(scene.id, {
      id: scene.id,
      type: scene.behind ?? scene.type,
      seconds: scene.seconds,
      key: sceneKey(scene),
      pick,
      alternates: candidates.get(scene.id).filter((c) => c.id !== pick?.id),
      ...(scene.type === "aerial" ? { zoomTried: true } : {}),
    });
  }
  // A photo set's shots each get a file of their own; library photos are already here.
  const fileable = ({ id, pick }) => (pick.kind === "set" ? pick.shots.map((p, k) => ({ id, pick: p, k })) : [{ id, pick }]);
  const toFetch = [...entries.values()].filter((e) => e.pick && !["aerial", "change", "website"].includes(e.pick.kind)).flatMap(fileable);
  for (const { id, pick, k } of toFetch) {
    // A library photo captured again (or cropped) since it was picked keeps its new size.
    const fresh = pick.local ? library.find((e) => e.file === pick.file) : null;
    if (fresh) Object.assign(pick, { width: fresh.width, height: fresh.height });
    if (pick.local) continue;
    // A Commons file's title ends in its extension; other sources' links do.
    const ext = pick.kind === "video" ? ".mp4" : extname(pick.source === "Wikimedia Commons" ? pick.title : new URL(pick.url).pathname).toLowerCase();
    pick.file = `footage/${id}-${k === undefined ? "" : `${k + 1}-`}${pick.id}${ext}`;
  }
  // footage.json, written before the downloads too, so picks that cost Claude
  // aren't lost when a download fails: the next run keeps them and fetches only
  // the files still missing.
  const save = () => {
    const all = [...scenes.map((s) => entries.get(s.id)), ...webEntries.values()].sort((a, b) => a.id - b.id);
    const sets = all.filter((e) => e.pick?.kind === "set");
    const picks = all.filter((e) => e.pick).flatMap((e) => (e.pick.kind === "set" ? e.pick.shots : [e.pick]));
    // All the aerial zooms share one credit, and all the before-and-afters another.
    // Public-domain and CC0 picks are listed too, which costs nothing and answers a
    // copyright claim on them.
    const creditKey = (p) => ({ aerial: "usgs", change: "naip" })[p.kind] ?? p.id;
    const credit = (p) => ({ source: p.source, title: p.title, author: p.author, license: p.license, pageURL: p.pageURL });
    // A second picture or a stand-in (src/splits.mjs) is credited like a pick.
    const extras = all.flatMap((e) => [e.then, e.standIn]).filter(Boolean);
    const credits = [...new Map([...picks, ...extras].filter((p) => p.kind !== "website").map((p) => [creditKey(p), credit(p)])).values(), ...logos.filter((l) => l.file).map(credit)];
    writeFileSync(footagePath, `${JSON.stringify({ title: video.title, slug: video.slug, fetchedAt: new Date().toISOString(), scenes: all, logos, credits }, null, 2)}\n`);
    return { all, sets, picks, credits };
  };
  save();
  rmSync(plansPath, { force: true });
  const downloads = toFetch.filter(({ pick }) => !pick.local && !existsSync(join(dir, pick.file)));
  let bytes = 0;
  if (downloads.length) console.log(`Downloading ${downloads.length} files...`);
  await inGroups(downloads, 4, async ({ id, pick }) => {
    if (pick.encodings) {
      // An alternate swapped in by hand plays from the start.
      if (pick.start === undefined) Object.assign(pick, { start: 0.5, duration: Math.min(pick.videoLength - 0.5, entries.get(id).seconds + 1) });
      await downloadStretch(pick, join(dir, pick.file));
      bytes += statSync(join(dir, pick.file)).size;
      return;
    }
    const url = pick.source === "Wikimedia Commons" ? await photoURL(pick.title) : pick.url;
    const res = await politeFetch(url);
    if (!res.ok) throw new Error(`Couldn't download the ${pick.source} ${pick.kind} for scene ${id}: HTTP ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    writeFileSync(join(dir, pick.file), data);
    bytes += data.length;
    // A Library of Congress scan often shows the print's mount, the negative's edge
    // or, on a newspaper crop, the scanner's black margin past the page.
    if (pick.source.startsWith("Library of Congress")) {
      const trimmed = trimBorders(join(dir, pick.file), { light: !pick.newspaper });
      if (trimmed) Object.assign(pick, { width: trimmed.width, height: trimmed.height });
    }
  });

  // The new picks from outside the story's own photos, looked at for the wrong place or time.
  const vetting = todo
    .filter((s) => !s.person && !s.photos)
    .map((s) => ({ scene: s, entry: entries.get(s.id) }))
    .filter(({ entry }) => isSingle(entry?.pick) && !entry.pick.local && !entry.pick.vetted);
  if (vetting.length) {
    const places = [...new Set([...(hook?.names ?? []), ...plan.scenes.map((s) => s.place).filter(Boolean)])].slice(0, 6).join("; ") || "the United States";
    console.log(`Checking ${vetting.length} picks for the wrong place or time (plates, signs, masks)...`);
    const problems = await vetPicks(dir, video.title, places, vetting);
    for (const { scene, entry } of vetting) {
      if (!problems.has(scene.id)) continue;
      const problem = problems.get(scene.id);
      if (!problem) {
        entry.pick.vetted = true;
        continue;
      }
      // Kept first among the alternates, to swap back by hand if the check was wrong.
      console.log(`  Scene ${scene.id}: dropped "${String(entry.pick.title ?? entry.pick.about ?? "").replace(/^(File:|Title: )/, "").slice(0, 60)}" (${problem})`);
      entry.rejected = { id: entry.pick.id, problem };
      entry.alternates = [entry.pick, ...entry.alternates.filter((c) => c.id !== entry.pick.id)];
      entry.pick = null;
    }
  }

  // Gemini watches each new video pick that passed, since stills can't show a
  // clip drifting, a caption fading in or a presenter turning to the camera
  // (src/gemini-watch.mjs).
  const watching = todo
    .filter((s) => !s.person && !s.photos)
    .map((s) => ({ scene: s, entry: entries.get(s.id) }))
    .filter(({ entry }) => entry?.pick?.kind === "video" && !entry.pick.local && !entry.pick.watched && entry.pick.file && existsSync(join(dir, entry.pick.file)));
  if (watching.length && loadEnv().GEMINI_API_KEY) {
    console.log(`Gemini is watching ${watching.length} video ${watching.length === 1 ? "pick" : "picks"}...`);
    const verdicts = await watchClips(
      watching.map(({ scene, entry }) => ({ id: scene.id, file: join(dir, entry.pick.file), visual: scene.visual, narration: scene.narration, place: scene.place ?? null })),
      video.title,
    );
    for (const { scene, entry } of watching) {
      if (!verdicts.has(scene.id)) continue;
      const problem = verdicts.get(scene.id);
      if (!problem) {
        entry.pick.watched = true;
        continue;
      }
      console.log(`  Scene ${scene.id}: Gemini dropped "${String(entry.pick.title ?? entry.pick.about ?? "").replace(/^(File:|Title: )/, "").slice(0, 60)}" (${problem})`);
      entry.rejected = { id: entry.pick.id, problem: `Gemini: ${problem}` };
      entry.alternates = [entry.pick, ...entry.alternates.filter((c) => c.id !== entry.pick.id)];
      entry.pick = null;
    }
  }

  // No picture up much past SPLIT_SECONDS (src/splits.mjs).
  for (const s of scenes) if (entries.has(s.id)) entries.get(s.id).seconds = s.seconds;
  const splits = planSplits(plan.scenes, entries, startOf, library.filter((e) => !e.person && !e.handOnly).map((e) => fromLibrary(dir, e)));
  const nameOf = (p) => String(p.title ?? p.about ?? "").replace(/^(File:|Title: )/, "").slice(0, 60);
  for (const s of splits) {
    if (s.kind === "then") console.log(`  Scene ${s.id}: cuts halfway to "${nameOf(s.pick)}" (one picture for ${s.seconds.toFixed(1)} s otherwise)`);
    else console.log(`  Scene ${s.id}: shows "${nameOf(s.pick)}" rather than hold the shot before for ${s.seconds.toFixed(1)} s`);
  }
  const long = scenes.filter((s) => ["image", "stock"].includes(entries.get(s.id)?.type) && isSingle(entries.get(s.id)?.pick) && !entries.get(s.id).then && s.seconds > SPLIT_SECONDS && !s.person);
  if (long.length) console.log(`  One picture for over ${SPLIT_SECONDS} s with no library photo to cut to: scenes ${long.map((s) => s.id).join(", ")} (photos push in at the middle; a second library photo would be better)`);

  const { all, sets, picks, credits } = save();

  // Files no scene uses any more, e.g. after a swap.
  const filesOf = (p) => (p.kind === "aerial" ? p.levels.map((l) => l.file) : p.kind === "change" ? [p.before.file, p.after.file] : p.versions ? p.versions.map((v) => v.file) : [p.file]);
  // The Earth Studio flyovers (src/earth.mjs) are cut into footage/ too, listed in earth.json.
  const earthPath = join(dir, "earth.json");
  const flyovers = existsSync(earthPath) ? Object.values(JSON.parse(readFileSync(earthPath, "utf8")).clips ?? {}).map((c) => c.file) : [];
  const used = new Set([...picks.flatMap(filesOf), ...logos.map((l) => l.file), ...flyovers].filter((f) => f?.startsWith("footage/")).map((f) => f.replace("footage/", "")));
  // Only files: folders such as parallax/ (the 3D photos' cache) stay.
  const unused = readdirSync(footageDir, { withFileTypes: true }).filter((d) => d.isFile() && !used.has(d.name)).map((d) => d.name);
  for (const f of unused) rmSync(join(footageDir, f));

  const docs = all.filter((e) => e.type === "document");
  const missing = all.filter((e) => !e.pick && e.type !== "document" && !BACKDROP_TYPES.includes(e.type));
  const bare = all.filter((e) => !e.pick && BACKDROP_TYPES.includes(e.type));
  const count = (fn) => picks.filter((p) => fn(p) && !docs.some((d) => d.pick === p)).length;
  console.log(`
Done: ${all.filter((e) => e.pick).length - docs.filter((d) => d.pick).length} of ${all.length - docs.length} scenes have footage${sets.length ? ` (${sets.length} of them photo sets)` : ""}: ${count((p) => p.kind === "aerial")} aerial zooms, ${count((p) => p.kind === "change")} before-and-afters, ${count((p) => p.kind === "video" && p.source === "Wikimedia Commons")} Wikimedia Commons videos, ${count((p) => p.source === "Internet Archive")} Internet Archive films, ${count((p) => p.source === "Coverr")} Coverr videos, ${count((p) => p.kind === "video" && p.source === "Pixabay")} Pixabay videos, ${count((p) => p.kind === "photo" && p.source === "Wikimedia Commons")} Wikimedia Commons photos, ${count((p) => p.source === "Pixabay" && p.kind === "photo")} Pixabay photos${count((p) => p.kind === "website") ? `, ${count((p) => p.kind === "website")} web pages` : ""}.
${docs.length ? `  Document scenes showing the real page: ${docs.filter((d) => d.pick).length} of ${docs.length} (the rest keep the paper card)\n` : ""}${
    logos.length ? `  Logos in flow diagrams: ${logos.filter((l) => l.file).length} of ${logos.length} named parties${logos.some((l) => !l.file) ? ` (none for ${logos.filter((l) => !l.file).map((l) => `${l.brand}: ${l.reason}`).join("; ")})` : ""}\n` : ""
  }  Downloaded: ${downloads.length} files, ${(bytes / 1e6).toFixed(0)} MB, to media/${video.slug}/footage/${unused.length ? ` (removed ${unused.length} unused)` : ""}${
    missing.length ? `\n  Nothing fit (none rather than the wrong place), so these take a stand-in, hold the shot before or get a graphic: scenes ${missing.map((e) => `${e.id}${e.standIn ? " (stand-in)" : ""}`).join(", ")}` : ""
  }${bare.length ? `\n  Numbers with no shot of their own (they go over the shot before, or the plain background): scenes ${bare.map((e) => e.id).join(", ")}` : ""}
  Credits needed in the description: ${credits.filter((c) => c.source !== "Pixabay" && c.license && !/^(CC0|Public domain)/i.test(c.license)).length} Wikimedia Commons, Internet Archive and Coverr videos and photos
  Claude cost: about $${totalSpent().toFixed(2)}
  Saved: media/${video.slug}/footage.json`);
}

// Run as a stage; imported (src/model-test.mjs) it only lends pickFootage and hookRule.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
