// Puts a finished video on YouTube from its package, at the time the owner names.
// Everything comes from package/upload.txt, so what goes up is what the owner would
// have pasted: the title and thumbnail step 4 names, the description with its
// credits, the tags, audience, altered content, category and language, and the
// captions. YouTube makes it public at the scheduled time itself, so nothing here
// has to keep running.
//
//   npm run upload -- "<title words>" --at="2027-01-02 09:00"   scheduled, in this Mac's time zone
//   npm run upload -- "<title words>" --now                      public right away
//   npm run upload -- "<title words>" --private                  private, no time (to check it in Studio first)
//   npm run upload -- "<title words>" --dry                      what would be sent; nothing goes up
//   npm run upload -- "<title words>" --comment                  once it's public: posts the pinned comment (pin it in Studio)
//   npm run upload -- "<title words>" --short=<name> --at=...    a Short, from shorts/<name>/package (any of the above)
//   npm run upload -- "<title words>" --title="..." --thumbnail=<file>
//                                       a video that's already up (by hand too): a new title, a new
//                                       thumbnail, or both; the rest of it stays as it is. Logged in
//                                       package/changes.json, with the thumbnail copied in beside it.
//
// Run again on a video that's already up (package/uploaded.json), --at, --now and
// --private change when it goes public instead of uploading it again; YouTube only
// allows that until it has been public once. The owner decides when a video goes
// live: Claude runs this only with the time the owner named in that conversation.
//
// It can't do what the API doesn't offer: the end screen, an A/B test, a Short's
// related video and pinning the comment stay in YouTube Studio, and it lists them at
// the end. A Short's link is noted as \`npm run short -- <video> <name> --up=<link>\` does,
// in place of the Notion row (Shorts have none).
//
// Needs the Google sign-in with upload access (npm run youtube:auth). Free: uploads
// use YouTube's own quota (100 a day).
import { closeSync, copyFileSync, existsSync, openSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { accessToken, UPLOAD_SCOPE } from "./google-auth.mjs";
import { allVideos, updateVideo } from "./notion.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const RULE = /^-{20,}$/;
const CATEGORIES = { "film & animation": "1", "autos & vehicles": "2", music: "10", "pets & animals": "15", sports: "17", "travel & events": "19", gaming: "20", "people & blogs": "22", comedy: "23", entertainment: "24", "news & politics": "25", "howto & style": "26", education: "27", "science & technology": "28", "nonprofits & activism": "29" };
const LANGUAGES = { english: "en", spanish: "es", french: "fr", german: "de", portuguese: "pt" };

// upload.txt's numbered steps as { number, name, body }. A step starts with "N. NAME"
// (capitals, maybe a note in brackets) after a blank line, numbered one after
// another; lines between dashed rules are pasted text and never start a step.
export function sheetSteps(text) {
  const steps = [];
  let inBlock = false, blank = true;
  for (const line of text.split("\n")) {
    if (RULE.test(line)) inBlock = !inBlock;
    const head = !inBlock && blank && line.match(/^(\d{1,2})\. ([A-Z][A-Z/&,' -]*[A-Z])(?:\s*\(.*\))?$/);
    if (head && Number(head[1]) === steps.length + 1) steps.push({ number: Number(head[1]), name: head[2], lines: [] });
    else if (steps.length) steps.at(-1).lines.push(line);
    blank = line.trim() === "";
  }
  return steps.map(({ number, name, lines }) => ({ number, name, body: lines.join("\n").trim() }));
}

const between = (body) => {
  const lines = body.split("\n");
  const a = lines.findIndex((l) => RULE.test(l)), b = lines.findIndex((l, i) => i > a && RULE.test(l));
  return a >= 0 && b > a ? lines.slice(a + 1, b).join("\n").trim() : null;
};

// What upload.txt says to send, with `plan` (package.json) as the fallback for the
// title and thumbnail when step 4 doesn't name them.
export function readSheet(text, plan = null) {
  const steps = sheetSteps(text);
  const step = (name) => steps.find((s) => s.name.startsWith(name))?.body ?? "";
  const thumbStep = steps.find((s) => s.name.startsWith("THUMBNAIL"));
  const thumbBody = thumbStep?.body ?? "";
  const row1 = plan?.tests?.[0];
  const title = thumbBody.match(/with the title "(.+?)" in the Title box/)?.[1]
    ?? (row1 ? plan.titles?.[row1.title - 1]?.title : null)
    ?? step("TITLE").split("\n")[0]?.trim() ?? null;
  const thumbnail = thumbBody.match(/Put up (thumbnail-\d+\.jpg)/)?.[1]
    ?? (row1 ? `thumbnail-${row1.thumbnail}.jpg` : null)
    ?? thumbBody.match(/thumbnail(?:-\d+)?\.jpg/)?.[0] ?? null;
  const audience = step("AUDIENCE");
  const altered = step("ALTERED CONTENT");
  // A video's "LANGUAGE AND CATEGORY", or a Short's "LANGUAGE, CAPTIONS AND CATEGORY"
  // ("English. Category: Education. Captions: upload captions.srt, with timing.").
  const langCat = step("LANGUAGE");
  const category = langCat.match(/Category: ([^.\n]+)/)?.[1]?.trim() ?? null;
  const language = (langCat.match(/Video language: (\S+)/) ?? langCat.match(/^([A-Z][a-z]+)\./))?.[1]?.trim() ?? null;
  const pinned = step("PINNED COMMENT");
  return {
    title,
    description: between(step("DESCRIPTION")),
    thumbnail,
    abTest: Boolean(thumbStep && /A\/B/.test(thumbStep.name) && /Row 2/.test(thumbBody)),
    abRows: thumbStep && /A\/B/.test(thumbStep.name) ? thumbBody : null,
    madeForKids: /not made for kids/i.test(audience) ? false : /made for kids/i.test(audience) ? true : null,
    altered: /^yes/i.test(altered) ? true : /^no/i.test(altered) ? false : null,
    tags: (step("TAGS").split("\n")[0] ?? "").split(",").map((t) => t.trim()).filter(Boolean),
    category,
    categoryId: category ? CATEGORIES[category.toLowerCase()] ?? null : null,
    language: language ? LANGUAGES[language.toLowerCase()] ?? null : null,
    captions: /captions\.srt/.test(step("SUBTITLES")) || /captions\.srt/.test(langCat),
    endScreen: step("END SCREEN") || null,
    related: step("RELATED VIDEO") || null,
    // Between the rules, or (a Short's sheet) its first paragraph: the sheet's sign-off follows.
    pinned: between(pinned) ?? (pinned.split(/\n\s*\n/)[0].trim() || null),
  };
}

// What YouTube would refuse, or what the sheet left unclear.
export function sheetProblems(meta) {
  const problems = [];
  if (!meta.title) problems.push("no title (step 4 should name it)");
  else if (meta.title.length > 100) problems.push(`the title is ${meta.title.length} characters; YouTube takes 100`);
  if (/[<>]/.test(meta.title ?? "")) problems.push("the title has < or >, which YouTube refuses");
  if (!meta.description) problems.push("no description between the lines in step 3");
  else {
    if (Buffer.byteLength(meta.description) > 5000) problems.push(`the description is ${Buffer.byteLength(meta.description)} bytes; YouTube takes 5,000`);
    if (/[<>]/.test(meta.description)) problems.push("the description has < or >, which YouTube refuses");
  }
  // YouTube counts a tag with a space as if it were in quotes, and a comma between tags.
  const tagChars = meta.tags.reduce((n, t) => n + t.length + (t.includes(" ") ? 2 : 0), 0) + Math.max(0, meta.tags.length - 1);
  if (tagChars > 500) problems.push(`the tags come to ${tagChars} characters; YouTube takes 500`);
  if (meta.madeForKids === null) problems.push("step 5 doesn't say whether it's made for kids");
  if (meta.altered === null) problems.push("step 6 doesn't say Yes or No to altered content");
  if (!meta.categoryId) problems.push(`unknown category "${meta.category ?? ""}" in step 8`);
  if (!meta.language) problems.push("no video language in step 8");
  if (!meta.thumbnail) problems.push("no thumbnail named in the THUMBNAIL step");
  return problems;
}

// "2027-01-02 09:00" (this Mac's time zone), "2027-01-02T09:00", or a full ISO time.
export function parseWhen(text) {
  const local = text.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(text.trim());
  const when = local ? new Date(Number(local[1]), Number(local[2]) - 1, Number(local[3]), Number(local[4]), Number(local[5])) : iso ? new Date(text.trim()) : new Date(NaN);
  if (Number.isNaN(when.getTime())) throw new Error(`Couldn't read the time "${text}". Write it like --at="2027-01-02 09:00" (this Mac's time zone).`);
  if (local && (when.getMonth() !== Number(local[2]) - 1 || when.getDate() !== Number(local[3]))) throw new Error(`There's no ${local[1]}-${local[2]}-${local[3]}.`);
  return when;
}

/** A video's ID from any of its links: youtu.be/ID, youtube.com/shorts/ID or watch?v=ID. */
export function videoIdOf(link) {
  return String(link ?? "").match(/(?:youtu\.be\/|\/shorts\/|[?&]v=)([\w-]{11})/)?.[1] ?? null;
}

/** The snippet for a title change. videos.update replaces the whole snippet, and a
 * field left out is cleared, so the description, tags, category and languages go
 * back as YouTube has them. */
export function snippetWithTitle(snippet, title) {
  const keep = ["description", "tags", "categoryId", "defaultLanguage", "defaultAudioLanguage"];
  return Object.fromEntries([["title", title], ...keep.filter((k) => snippet[k] !== undefined).map((k) => [k, snippet[k]])]);
}

const shown = (date) => date.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function authed(url, init = {}, timeout = 60_000) {
  const token = await accessToken();
  if (!token) throw new Error("Not signed in to Google. Run: npm run youtube:auth");
  try {
    return await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeout) });
  } catch (err) {
    throw new Error(`Couldn't reach YouTube (${err.cause?.code ?? err.name}).`);
  }
}

async function failure(res, what) {
  let message = null;
  try {
    const json = await res.json();
    message = json.error?.message ?? json.error_description ?? null;
  } catch {}
  return new Error(`${what}: ${message ?? `HTTP ${res.status}`}`);
}

// The sign-in has to carry upload access; checked before a 400 MB upload starts.
async function checkAccess() {
  const token = await accessToken();
  if (!token) throw new Error("Not signed in to Google. Run: npm run youtube:auth");
  const res = await fetch("https://oauth2.googleapis.com/tokeninfo", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ access_token: token }), signal: AbortSignal.timeout(20_000) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !(json.scope ?? "").split(" ").includes(UPLOAD_SCOPE)) {
    throw new Error("The Google sign-in can read but not upload. Run npm run youtube:auth once and allow managing your YouTube account.");
  }
}

// Where an interrupted upload got to: { offset } to carry on from, or { video } if it finished.
async function uploadState(session, size) {
  const res = await authed(session, { method: "PUT", headers: { "Content-Range": `bytes */${size}` }, body: Buffer.alloc(0) });
  if (res.status === 200 || res.status === 201) return { video: await res.json() };
  if (res.status === 308) return { offset: nextByte(res) };
  throw await failure(res, "Checking the upload");
}
const nextByte = (res) => {
  const range = res.headers.get("range");
  return range ? Number(range.split("-")[1]) + 1 : 0;
};

// YouTube's resumable upload, in 32 MB pieces, carrying on after a dropped connection.
async function sendVideo(file, resource) {
  const size = statSync(file).size;
  const start = await authed("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": "video/mp4" },
    body: JSON.stringify(resource),
  });
  if (!start.ok) throw await failure(start, "Starting the upload");
  const session = start.headers.get("location");
  if (!session) throw new Error("YouTube gave no upload address.");
  const PIECE = 32 * 1024 * 1024; // a multiple of 256 KB, as YouTube asks
  const fd = openSync(file, "r");
  let offset = 0, tries = 0, shownTenth = -1;
  try {
    for (;;) {
      const length = Math.min(PIECE, size - offset);
      const piece = Buffer.alloc(length);
      readSync(fd, piece, 0, length, offset);
      let res = null;
      try {
        res = await authed(session, { method: "PUT", headers: { "Content-Range": `bytes ${offset}-${offset + length - 1}/${size}` }, body: piece }, 10 * 60_000);
      } catch {}
      if (res && (res.status === 200 || res.status === 201)) return res.json();
      if (res?.status === 308) {
        offset = nextByte(res);
        tries = 0;
        const tenth = Math.floor((offset / size) * 10);
        if (tenth > shownTenth) {
          shownTenth = tenth;
          console.log(`  ${tenth * 10}% sent`);
        }
        continue;
      }
      if (res && res.status < 500 && res.status !== 429) throw await failure(res, "Uploading");
      if (++tries > 8) throw new Error("The upload kept failing. Run the same command again to start over.");
      console.log(`  the connection dropped; trying again in ${2 ** tries} s`);
      await sleep(2 ** tries * 1000);
      const state = await uploadState(session, size).catch(() => ({ offset }));
      if (state.video) return state.video;
      offset = state.offset;
    }
  } finally {
    closeSync(fd);
  }
}

async function setThumbnail(videoId, file) {
  const res = await authed(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}&uploadType=media`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: readFileSync(file) });
  if (!res.ok) throw await failure(res, "The thumbnail");
}

async function addCaptions(videoId, file, language) {
  const boundary = `cc${randomBytes(12).toString("hex")}`;
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ snippet: { videoId, language, name: "" } })}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`),
    readFileSync(file),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await authed("https://www.googleapis.com/upload/youtube/v3/captions?uploadType=multipart&part=snippet", { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body });
  if (!res.ok) throw await failure(res, "The captions");
}

async function videoStatus(videoId) {
  const res = await authed(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${videoId}`);
  if (!res.ok) throw await failure(res, "Reading the video");
  const item = (await res.json()).items?.[0];
  if (!item) throw new Error(`YouTube has no video ${videoId} on this channel any more.`);
  return item.status;
}

// The whole status goes in an update (a field left out goes back to YouTube's default).
async function setWhen(videoId, meta, when) {
  const status = { privacyStatus: when.public ? "public" : "private", selfDeclaredMadeForKids: meta.madeForKids, containsSyntheticMedia: meta.altered };
  if (when.at) status.publishAt = when.at.toISOString();
  const res = await authed("https://www.googleapis.com/youtube/v3/videos?part=status", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: videoId, status }) });
  if (!res.ok) throw await failure(res, "Changing when it goes public");
}

// The Notion row: Scheduled or Published, with the link at the top of Notes.
async function recordInNotion(video, link, status) {
  const notes = video.notes ?? "";
  const rest = notes.replace(/^YouTube: \S+\n?/, "");
  await updateVideo(video.id, { status, text: { Notes: `YouTube: ${link}${rest ? `\n${rest}` : ""}` } });
}

function studioList(meta, record, words, short) {
  const items = [];
  if (meta.related) items.push(`Related video (Shorts, under the description): ${meta.related.split("\n").join(", ")}`);
  if (meta.endScreen) items.push(`End screen (Video elements):\n${meta.endScreen.split("\n").map((l) => `     ${l}`).join("\n")}`);
  if (meta.abTest) items.push("A/B test (under the thumbnail, A/B Testing): the rows are in upload.txt step 4.");
  if (meta.pinned) items.push(`Pinned comment: once it's public, npm run upload -- "${words}"${short ? ` --short=${short}` : ""} --comment posts it; then pin it (Studio, Comments, or the ⋮ beside it).`);
  items.push(`Glance at Copyright and Ad suitability in Studio before it goes public: ${record.studio}`);
  return items.map((t, i) => `  ${i + 1}. ${t}`).join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const words = args.filter((a) => !a.startsWith("--")).join(" ").toLowerCase();
  if (!words) throw new Error('Name the video: npm run upload -- "<title words>" --at="2027-01-02 09:00" (or --now, --private, --dry, --comment)');
  const atArg = args.find((a) => a.startsWith("--at="))?.slice(5);
  const short = args.find((a) => a.startsWith("--short="))?.slice(8) ?? null;
  const now = args.includes("--now"), privately = args.includes("--private"), dry = args.includes("--dry"), comment = args.includes("--comment");
  const newTitle = args.find((a) => a.startsWith("--title="))?.slice(8).trim() || null;
  const newThumb = args.find((a) => a.startsWith("--thumbnail="))?.slice(12) || null;
  const changing = Boolean(newTitle || newThumb);
  if ([Boolean(atArg), now, privately, comment, changing].filter(Boolean).length > 1) throw new Error("Choose one of --at, --now, --private, --comment, and a change (--title, --thumbnail).");
  if (!atArg && !now && !privately && !comment && !changing && !dry) throw new Error('Say when it goes public: --at="2027-01-02 09:00" (this Mac\'s time zone), --now, or --private to check it in Studio first.');
  const at = atArg ? parseWhen(atArg) : null;
  if (at && at.getTime() < Date.now() + 60_000) throw new Error(`${shown(at)} has passed. For right away, use --now.`);

  const terms = words.split(/\s+/);
  const matches = (await allVideos()).filter((v) => v.status !== "Idea" && terms.every((w) => v.title.toLowerCase().includes(w) || v.slug.includes(w)));
  if (matches.length !== 1) throw new Error(matches.length ? `${matches.length} videos match "${words}".` : `No video matches "${words}".`);
  const video = matches[0];
  const shortDir = short ? join(MEDIA, video.slug, "shorts", short) : null;
  const pkg = short ? join(shortDir, "package") : join(MEDIA, video.slug, "package");
  if (!existsSync(join(pkg, "upload.txt"))) throw new Error(short ? `No package for the "${short}" Short yet. Run: npm run short -- ${video.slug} ${short} --package` : `No package for "${video.title}" yet. Run: npm run package -- "${words}"`);
  const plan = !short && existsSync(join(pkg, "package.json")) ? JSON.parse(readFileSync(join(pkg, "package.json"), "utf8")) : null;
  const linkOf = (id) => (short ? `https://youtube.com/shorts/${id}` : `https://youtu.be/${id}`);
  // Where the upload is noted: the Notion row for a video, youtube.json for a Short.
  const note = async (link, status) => {
    if (!short) return recordInNotion(video, link, status);
    execFileSync(process.execPath, [fileURLToPath(new URL("./short.mjs", import.meta.url)), video.slug, short, `--up=${link}`], { stdio: "ignore" });
  };
  const noted = short ? "Noted in the Short's youtube.json" : null;
  const meta = readSheet(readFileSync(join(pkg, "upload.txt"), "utf8"), plan);
  const recordFile = join(pkg, "uploaded.json");
  const record = existsSync(recordFile) ? JSON.parse(readFileSync(recordFile, "utf8")) : null;
  const save = () => writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`);

  // --comment: the pinned comment, once the video is public.
  if (comment) {
    if (!record) throw new Error(`"${video.title}" hasn't been uploaded from here (no package/uploaded.json).`);
    if (record.comment) throw new Error(`The pinned comment is already posted: ${record.comment}`);
    if (!meta.pinned) throw new Error("upload.txt has no pinned comment.");
    if (dry) return console.log(`Would post on ${record.link}:\n\n${meta.pinned}`);
    await checkAccess();
    const status = await videoStatus(record.videoId);
    if (status.privacyStatus !== "public") throw new Error(`It isn't public yet${status.publishAt ? ` (it goes public ${shown(new Date(status.publishAt))})` : ""}; YouTube takes no comments until then.`);
    const res = await authed("https://www.googleapis.com/youtube/v3/commentThreads?part=snippet", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ snippet: { videoId: record.videoId, topLevelComment: { snippet: { textOriginal: meta.pinned } } } }) });
    if (!res.ok) throw await failure(res, "Posting the comment");
    const thread = await res.json();
    record.comment = `https://www.youtube.com/watch?v=${record.videoId}&lc=${thread.id}`;
    save();
    return console.log(`Posted: ${record.comment}\nNow pin it: Studio, Comments (or on the video, the ⋮ beside the comment), Pin.`);
  }

  // --title, --thumbnail: a video that's already up gets a new title or thumbnail.
  if (changing) {
    const shortLink = short && existsSync(join(shortDir, "youtube.json")) ? JSON.parse(readFileSync(join(shortDir, "youtube.json"), "utf8")).link : null;
    const link = record?.link ?? (short ? shortLink : video.link);
    const videoId = videoIdOf(link);
    if (!videoId) throw new Error(`${short ? `The "${short}" Short` : `"${video.title}"`} isn't on YouTube yet (no link${short ? " in its youtube.json" : " in its Notion Notes"}).`);
    if (newTitle && newTitle.length > 100) throw new Error(`The title is ${newTitle.length} characters; YouTube takes 100 at most.`);
    const thumbFile = newThumb ? resolve(newThumb) : null;
    if (thumbFile && !existsSync(thumbFile)) throw new Error(`No thumbnail at ${newThumb}.`);
    if (thumbFile && statSync(thumbFile).size > 2 * 1024 * 1024) throw new Error(`${newThumb} is over 2 MB, YouTube's limit.`);
    const res = await authed(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${videoId}`);
    if (!res.ok) throw await failure(res, "Reading the video");
    const item = (await res.json()).items?.[0];
    if (!item) throw new Error(`YouTube has no video ${videoId} on this channel.`);
    const was = item.snippet.title;
    console.log(`${linkOf(videoId)}\n  title: ${newTitle ? `"${was}" → "${newTitle}"` : `"${was}" (stays)`}\n  thumbnail: ${thumbFile ? newThumb : "stays"}`);
    if (dry) return console.log("\n--dry: nothing was sent.");
    await checkAccess();
    if (newTitle && newTitle !== was) {
      const put = await authed("https://www.googleapis.com/youtube/v3/videos?part=snippet", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: videoId, snippet: snippetWithTitle(item.snippet, newTitle) }) });
      if (!put.ok) throw await failure(put, "Changing the title");
    }
    const changedAt = new Date().toISOString();
    let kept = null;
    if (thumbFile) {
      await setThumbnail(videoId, thumbFile);
      kept = `thumbnail-${changedAt.slice(0, 10)}${basename(thumbFile).match(/\.\w+$/)?.[0] ?? ".jpg"}`;
      copyFileSync(thumbFile, join(pkg, kept));
    }
    const logFile = join(pkg, "changes.json");
    const log = existsSync(logFile) ? JSON.parse(readFileSync(logFile, "utf8")) : [];
    log.push({ at: changedAt, link: linkOf(videoId), ...(newTitle ? { title: { from: was, to: newTitle } } : {}), ...(kept ? { thumbnail: { file: kept, from: newThumb } } : {}) });
    writeFileSync(logFile, `${JSON.stringify(log, null, 2)}\n`);
    return console.log(`\nChanged at ${shown(new Date(changedAt))}. Logged in ${short ? `shorts/${short}/` : ""}package/changes.json${kept ? `, with the thumbnail as ${kept}` : ""}.\nNote the change in media/channel/tests.md, so the numbers before and after can be compared.`);
  }

  const when = now ? { public: true } : at ? { at } : { private: true };
  const whenText = now ? "public right away" : at ? `scheduled to go public ${shown(at)} (${at.toISOString()})` : "private, with no time set";

  // Already up: change when it goes public.
  if (record) {
    if (dry) return console.log(`Already on YouTube (${record.link}). Would make it ${whenText}.`);
    await checkAccess();
    const status = await videoStatus(record.videoId);
    if (status.privacyStatus === "public") throw new Error(`It's already public: ${record.link}`);
    await setWhen(record.videoId, meta, when);
    Object.assign(record, { privacy: when.public ? "public" : "private", publishAt: at?.toISOString() ?? null, changedAt: new Date().toISOString() });
    save();
    if (!when.private) await note(record.link, now ? "Published" : "Scheduled");
    return console.log(`${record.link} is now ${whenText}.${when.private ? "" : ` ${noted ?? `Notion: ${now ? "Published" : "Scheduled"}, with the link in Notes`}.`}`);
  }
  if (short && existsSync(join(shortDir, "youtube.json"))) throw new Error(`The "${short}" Short is already on YouTube: ${JSON.parse(readFileSync(join(shortDir, "youtube.json"), "utf8")).link}`);
  if (!short && video.link) throw new Error(`"${video.title}" is already on YouTube: ${video.link} (from its Notion Notes).`);

  const file = join(pkg, "video.mp4");
  const thumb = meta.thumbnail ? join(pkg, meta.thumbnail) : null;
  const srt = join(pkg, "captions.srt");
  const problems = sheetProblems(meta);
  if (!existsSync(file)) problems.push("no video.mp4 in the package (npm run package links the render)");
  if (thumb && !existsSync(thumb)) problems.push(`no ${meta.thumbnail} in the package`);
  else if (thumb && statSync(thumb).size > 2 * 1024 * 1024) problems.push(`${meta.thumbnail} is over 2 MB, YouTube's limit`);
  if (meta.captions && !existsSync(srt)) problems.push("the sheet names captions.srt, but it isn't in the package");

  const size = existsSync(file) ? `${Math.round(statSync(file).size / 1024 / 1024)} MB` : "?";
  console.log(`${short ? `Short "${short}": ` : ""}"${meta.title}"\n  video.mp4 (${size}), ${meta.thumbnail ?? "no thumbnail"}${meta.captions ? ", captions.srt" : ""}`);
  console.log(`  ${meta.tags.length} tags, ${meta.category} (${meta.categoryId}), language ${meta.language}, ${meta.madeForKids ? "made for kids" : "not made for kids"}, altered content ${meta.altered ? "yes" : "no"}`);
  console.log(`  description: ${meta.description?.split("\n").length ?? 0} lines, ${Buffer.byteLength(meta.description ?? "")} bytes`);
  console.log(`  ${whenText}`);
  if (problems.length) throw new Error(`Not uploading: ${problems.join("; ")}.`);
  if (dry) return console.log("\n--dry: nothing was sent.");

  await checkAccess();
  const resource = {
    snippet: { title: meta.title, description: meta.description, tags: meta.tags, categoryId: meta.categoryId, defaultLanguage: meta.language, defaultAudioLanguage: meta.language },
    status: { privacyStatus: now ? "public" : "private", selfDeclaredMadeForKids: meta.madeForKids, containsSyntheticMedia: meta.altered, ...(at ? { publishAt: at.toISOString() } : {}) },
  };
  console.log("\nUploading...");
  const uploaded = await sendVideo(file, resource);
  const videoId = uploaded.id;
  const fresh = { videoId, link: linkOf(videoId), studio: `https://studio.youtube.com/video/${videoId}/edit`, title: meta.title, privacy: resource.status.privacyStatus, publishAt: at?.toISOString() ?? null, uploadedAt: new Date().toISOString(), thumbnail: null, captions: null, comment: null };
  writeFileSync(recordFile, `${JSON.stringify(fresh, null, 2)}\n`);
  console.log(`Uploaded: ${fresh.link}`);

  // The schedule, checked: if YouTube didn't take publishAt on the upload, set it now.
  if (at) {
    const status = await videoStatus(videoId).catch(() => null);
    if (status && !status.publishAt) await setWhen(videoId, meta, when);
  }
  try {
    await setThumbnail(videoId, thumb);
    fresh.thumbnail = meta.thumbnail;
  } catch (err) {
    fresh.thumbnail = `failed: ${err.message}`;
    console.log(`  ${err.message}. Put ${meta.thumbnail} up in Studio.`);
  }
  if (meta.captions) {
    try {
      await addCaptions(videoId, srt, meta.language);
      fresh.captions = "captions.srt";
    } catch (err) {
      fresh.captions = `failed: ${err.message}`;
      console.log(`  ${err.message}. Add captions.srt in Studio (Subtitles).`);
    }
  }
  writeFileSync(recordFile, `${JSON.stringify(fresh, null, 2)}\n`);
  if (!when.private) await note(fresh.link, now ? "Published" : "Scheduled").catch((err) => console.log(`  ${short ? "youtube.json" : "Notion"} wasn't updated: ${err.message}`));

  console.log(`\nDone: ${fresh.link}, ${whenText}.`);
  console.log(`${when.private ? "" : `${noted ?? `Notion: ${now ? "Published" : "Scheduled"}, with the link at the top of Notes`}.\n`}Still to do in YouTube Studio (the API can't):\n${studioList(meta, fresh, words, short)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
