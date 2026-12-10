// The channel the pipeline is making videos for. What makes one channel's videos
// different from another's lives in its own folder, channels/<slug>/:
//   - style.md, the style guide every step reads (what the channel makes, its
//     lanes, how it tells, voices, packages and pictures a story);
//   - channel.json, its name, a one-line description, and the channels and
//     searches it compares itself with (npm run ideas, npm run competitors).
// The prompts in src/prompts/ hold only the craft every channel shares, offered as
// options; the style guide says which fit. Prompts get the channel's name as
// {{channel}} and its guide as {{style}} (src/claude.mjs).
//
// CHANNEL in .env picks the folder, Everyday Case Study by default. Still shared by
// every channel, for now: the brand and looks (brand.json, looks/), the lessons
// (src/prompts/lessons.md), the music library, Notion and the YouTube sign-in.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const ROOT = fileURLToPath(new URL("../channels/", import.meta.url));
const ENV_PATH = fileURLToPath(new URL("../.env", import.meta.url));
const DEFAULT = "everyday-case-study";

export function channelSlug() {
  if (process.env.CHANNEL?.trim()) return process.env.CHANNEL.trim();
  if (existsSync(ENV_PATH)) {
    const chosen = parseEnv(readFileSync(ENV_PATH, "utf8")).CHANNEL?.trim();
    if (chosen) return chosen;
  }
  return DEFAULT;
}

let loaded;

// { slug, dir, name, description, competitors, searches, style }, read once.
export function channel() {
  if (loaded) return loaded;
  const slug = channelSlug();
  const dir = `${ROOT}${slug}/`;
  if (!existsSync(`${dir}channel.json`) || !existsSync(`${dir}style.md`)) {
    throw new Error(`No channel "${slug}": channels/${slug}/ needs channel.json and style.md (CHANNEL in .env picks the folder).`);
  }
  const config = JSON.parse(readFileSync(`${dir}channel.json`, "utf8"));
  loaded = {
    slug,
    dir,
    name: config.name,
    description: config.description,
    competitors: config.competitors?.handles ?? [],
    searches: config.searches?.terms ?? [],
    style: readFileSync(`${dir}style.md`, "utf8").trim(),
  };
  return loaded;
}
