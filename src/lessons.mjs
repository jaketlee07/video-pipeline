// What the channel's own numbers have taught so far, for the stages that can act
// on it. src/prompts/lessons.md is written by the youtube-reviewer agent's channel
// review and split into "## " sections, one per kind of decision. Each prompt
// below gets only the sections it can act on; src/claude.mjs's prompt() adds them.
//
// The Shorts section is read by the new-short skill, since no prompt writes a Short.
// Other sections (the evidence so far, what to check at the next review) are for
// the reviewer and reach no prompt. Footage picks get no lessons: they choose
// among candidates for a scene the planner already shaped by the Visuals lessons,
// and a block on each of their ~100 calls would cost more than it adds.
import { existsSync, readFileSync } from "node:fs";

const PATH = new URL("./prompts/lessons.md", import.meta.url);

export const SECTIONS = ["Topic", "Research", "Hook", "Script", "Visuals", "Sound", "Packaging", "Shorts"];

export const READS = {
  ideas: ["Topic"],
  "pitch-material": ["Research", "Visuals"],
  pitch: ["Topic", "Hook", "Packaging"],
  hooks: ["Hook"],
  "hook-critic": ["Hook", "Packaging"],
  brief: ["Topic", "Research", "Hook", "Script", "Visuals"],
  script: ["Hook", "Script"],
  scenes: ["Hook", "Script", "Visuals"],
  "scene-details": ["Visuals"],
  "map-details": ["Visuals"],
  "photo-details": ["Visuals"],
  "scene-picture": ["Visuals"],
  graphics: ["Visuals"],
  beats: ["Hook", "Visuals"],
  clips: ["Sound"],
  music: ["Sound"],
  package: ["Packaging"],
};

// lessons.md as { section name: text }, read fresh each time.
export function lessonSections() {
  if (!existsSync(PATH)) return {};
  const sections = {};
  let name = null;
  for (const line of readFileSync(PATH, "utf8").split("\n")) {
    const heading = line.match(/^##\s+(.+?)\s*$/);
    if (heading) {
      name = heading[1];
      sections[name] = [];
    } else if (name) sections[name].push(line);
  }
  return Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.join("\n").trim()]));
}

// The lessons the prompt `name` follows, as one block of text, or "" when it reads
// none (or lessons.md has none for it yet).
export function lessonsFor(name) {
  const wanted = READS[name];
  if (!wanted) return "";
  const sections = lessonSections();
  const parts = wanted.map((s) => [s, sections[s]]).filter(([, text]) => text && !/^none yet\.?$/i.test(text));
  return parts.map(([s, text]) => `### ${s}\n\n${text}`).join("\n\n");
}
