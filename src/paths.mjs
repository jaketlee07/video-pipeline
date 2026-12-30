import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { attachVideo } from "./ledger.mjs";

// media/<slug>/ holds everything generated for one video. It's gitignored and
// mounted into n8n at /files. The run is logged against this video
// (src/ledger.mjs).
export function videoDir(slug) {
  attachVideo(slug);
  const dir = fileURLToPath(new URL(`../media/${slug}/`, import.meta.url));
  mkdirSync(dir, { recursive: true });
  return dir;
}

// Before a file is replaced: moves it to earlier/ beside it, stamped with the time,
// so no version is ever lost.
export function keepEarlier(path) {
  if (!existsSync(path)) return;
  const earlier = join(dirname(path), "earlier");
  mkdirSync(earlier, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  renameSync(path, join(earlier, basename(path).replace(/(\.\w+)?$/, `-${stamp}$1`)));
}

// The title a video is made for: the pitch's title 1 (media/<slug>/pitch/pitch.json),
// else the Notion row's. A row often keeps a working title the pitch moved past
// ("Why Six Flags Is Getting Rid of Its Parks" became "Is Six Flags Going Bankrupt
// Again?"), and the hooks and the director wrote for the old one (2026-12-14).
// The row's title still finds the video and names its folder.
export function workingTitle(video) {
  const file = fileURLToPath(new URL(`../media/${video.slug}/pitch/pitch.json`, import.meta.url));
  try {
    return pitchTitle(JSON.parse(readFileSync(file, "utf8"))) || video.title;
  } catch {
    return video.title;
  }
}

/** A pitch's best title: its best pair's (since 2026-12-28), else its title 1. */
export function pitchTitle(pitch) {
  const first = pitch?.pairs?.[0] ?? pitch?.titles?.[0];
  const title = typeof first === "string" ? first : first?.title;
  return title?.trim() || null;
}
