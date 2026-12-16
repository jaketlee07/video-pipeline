// Builds a Short from its folder: the plan with its pictures found, sized and credited
// (planOf), and the one folder of files its render reads (stage). Used by the command
// (src/short.mjs) and the reference render (src/reference-render.mjs).
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { onScreenCredit, pictureRecords } from "./credits.mjs";
import { playable } from "./music.mjs";
import { buildShot, filesOf, problemsOf, timeShots, wantsOf } from "./short-plan.mjs";
import { findSubjects } from "./subjects.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);

export const ffmpeg = (...a) => execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", ...a], { maxBuffer: 1 << 30 });

// A file's loudness over its whole length, in LUFS. The meter also prints a running
// value for every moment, starting at -70, so this reads its closing summary.
export function loudness(file) {
  const log = spawnSync("ffmpeg", ["-nostdin", "-hide_banner", "-i", file, "-vn", "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 }).stderr;
  const lufs = Number(log.slice(log.lastIndexOf("Summary:")).match(/I:\s+(-?[\d.]+) LUFS/)?.[1]);
  if (!Number.isFinite(lufs) || lufs <= -70) throw new Error(`Couldn't measure the loudness of ${file}.`);
  return lufs;
}

const sizeIn = (base) => {
  const sizes = new Map();
  return (file) => {
    if (!sizes.has(file)) {
      if (!existsSync(join(base, file))) throw new Error(`shots.json: there's no ${file} in the video's folder.`);
      const [w, h] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", join(base, file)], { encoding: "utf8" }).trim().split(",").map(Number);
      sizes.set(file, { w, h });
    }
    return sizes.get(file);
  };
};

const withSizes = (sizeOf) => {
  const sized = (o) => (Array.isArray(o) ? o.map(sized) : o && typeof o === "object" ? { ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, sized(v)])), ...(o.file && sizeOf(o.file)) } : o);
  return sized;
};

// The thumbnail: one shot with no voice, from thumbnail.json, drawn as the Short's own
// pictures are. No credit is written on it, so each picture has to be one a thumbnail may
// adapt (no share-alike), with a record for the description's credits.
export async function thumbnailOf(dir, base) {
  const shot = readJson(join(dir, "thumbnail.json"));
  if (!shot) return null;
  const records = pictureRecords(base);
  const files = filesOf(shot);
  for (const f of files) {
    const r = records.get(f);
    if (!r) throw new Error(`thumbnail.json: ${f} has no record of where it came from, so it can't be credited.`);
    if (/\b(SA|NC|ND)\b/i.test(r.license ?? "")) throw new Error(`thumbnail.json: ${f} is ${r.license}, which a thumbnail can't use. Pick another picture.`);
  }
  const sizeOf = sizeIn(base);
  const isPage = (file) => records.get(file)?.kind === "clipping";
  const find = await findSubjects(base, wantsOf([shot], isPage));
  const built = buildShot(shot, 0, { find, sizeOf, isLogo: (f) => records.get(f)?.kind === "logo", isPage });
  const timed = timeShots(withSizes(sizeOf)([{ still: true, ...built, credit: undefined }]), { words: [], duration: 1 });
  return { timed: { ...timed, sfx: [] }, files, pictures: files.map((f) => records.get(f)) };
}

// Every shot written out, with its times, its pictures' sizes and what looks wrong.
export async function planOf(dir, base) {
  const timing = readJson(join(dir, "timing.json"));
  const plan = readJson(join(dir, "shots.json"));
  if (!timing) throw new Error("It isn't voiced yet (--voice), so the shots have no times.");
  if (!plan) throw new Error(`No shots.json at ${dir}/.`);
  if (plan.music) {
    const [mood, title] = plan.music.track.replace(/\.\w+$/, "").split("/");
    if (!playable([{ mood, title }]).length) throw new Error(`${plan.music.track} has drums, which the owner doesn't want under the voice. Pick a track music-library.json doesn't mark with them.`);
  }
  const records = pictureRecords(base);
  const sizeOf = sizeIn(base);
  const isLogo = (file) => records.get(file)?.kind === "logo";
  const isPage = (file) => records.get(file)?.kind === "clipping";
  const find = await findSubjects(base, wantsOf(plan.shots, isPage));
  const creditOf = (shot) => [...new Set(filesOf(shot).map((f) => onScreenCredit(records.get(f))).filter(Boolean))].join(" · ") || undefined;
  const timed = timeShots(withSizes(sizeOf)(plan.shots.map((s, i) => buildShot(s, i, { find, sizeOf, isLogo, isPage, creditOf }))), timing);
  const files = filesOf(timed.shots);
  const problems = [...problemsOf(timed), ...files.filter((f) => !records.has(f)).map((f) => `${f} has no record of where it came from, so it can't be credited.`)];
  return { plan, timed, words: timing.words, files, records, problems };
}

// What the render needs in one folder, and the props that name it there.
export function stage(dir, base, { plan = {}, timed }, { note = true } = {}) {
  const pub = join(dir, ".public");
  rmSync(pub, { recursive: true, force: true });
  mkdirSync(join(pub, "sfx"), { recursive: true });
  const files = new Map();
  const use = (file) => {
    if (!files.has(file)) {
      const as = `${files.size}-${file.split("/").at(-1)}`;
      linkSync(join(base, file), join(pub, as));
      files.set(file, as);
    }
    return files.get(file);
  };
  const withFiles = (o) => (Array.isArray(o) ? o.map(withFiles) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === "file" ? use(v) : withFiles(v)])) : o);
  const props = { ...timed, shots: withFiles(timed.shots), music: Boolean(plan.music) };
  for (const x of new Set(timed.sfx.map((e) => e.sound))) copyFileSync(join(ROOT, "assets/sfx", `${x}.mp3`), join(pub, "sfx", `${x}.mp3`));
  linkSync(join(dir, "narration.wav"), join(pub, "narration.wav"));
  if (plan.music) {
    // Tracks sit at -23 LUFS, then 14 dB down: 23 dB under the voice (src/music.mjs).
    const track = join(ROOT, "media/music", plan.music.track);
    const gain = -23 - loudness(track) - 14;
    ffmpeg("-ss", String(plan.music.from ?? 0), "-t", String(timed.duration), "-i", track, "-af", `volume=${gain.toFixed(1)}dB,afade=t=out:st=${(timed.duration - 0.6).toFixed(2)}:d=0.6`, "-ar", "44100", "-ac", "2", join(pub, "music.wav"));
  }
  if (note) writeFileSync(join(dir, "props.json"), `${JSON.stringify(props, null, 1)}\n`);
  return { pub, props };
}
