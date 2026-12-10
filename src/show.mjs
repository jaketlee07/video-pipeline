// A video's Notion page and plans, read in the terminal, so the reading at each
// checkpoint can happen in Claude Code instead of Notion.
//
//   npm run show -- "walmart"              what there is to read, and the row's Status
//   npm run show -- "walmart" claims       one part of the page: pitch, brief, script,
//                                          claims, hooks (the other hooks), pinned
//   npm run show -- "walmart" direction    the creative director's direction.md
//   npm run show -- "walmart" review       the video review (review/review.md)
//   npm run show -- "walmart" script --save
//                                          the Script into media/<slug>/script-edit.md
//   npm run show -- "walmart" script --timed
//                                          each paragraph with its number (the claims
//                                          log's ¶) and about when it's heard, at the
//                                          narrator's pace
//
// To edit the script outside Notion: --save, change script-edit.md, then
//   npm run draft -- "walmart" --from-file=media/<slug>/script-edit.md
// puts it back on the page as a new draft (the one before is kept at the bottom)
// and checks the changed paragraphs' claims again (cents).
//
// Read-only, except --save. Run by Claude, the output reaches Claude; to see it
// yourself in Claude Code, type it with the ! prefix.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { findVideo, getMarkdown, pageSection, pageSections, unescapeMarkdown } from "./notion.mjs";
import { keepEarlier } from "./paths.mjs";
import { WORDS_PER_SECOND, parseScript, wordCount } from "./script.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
// Parts of the Notion page, by the name you type.
const ON_PAGE = { pitch: "Pitch", brief: "Brief", script: "Script", claims: "Claims", hooks: "Other hooks", pinned: "Pinned comment" };
// Files in media/<slug>/.
const FILES = { direction: "direction.md", review: "review/review.md" };
// Notes the pipeline writes into the Script, which don't belong in an edited copy.
const OWN_NOTE = /^>\s*(Checkpoint 1:|Not narrated:)/;

const clean = (markdown) =>
  unescapeMarkdown(markdown)
    .split("\n")
    .filter((line) => !/^<empty-block\/>$/.test(line.trim()))
    .join("\n")
    .trim();
const words = (text) => text.split(/\s+/).filter(Boolean).length;

async function main() {
  const args = process.argv.slice(2);
  const save = args.includes("--save");
  const timed = args.includes("--timed");
  const plain = args.filter((a) => !a.startsWith("--"));
  const part = plain.at(-1)?.toLowerCase();
  const which = part in ON_PAGE || part in FILES ? part : null;
  const query = (which ? plain.slice(0, -1) : plain).join(" ") || undefined;
  const video = await findVideo(query, "Script Ready");
  const dir = join(MEDIA, video.slug);
  const name = `"${query ?? video.title}"`;

  if (which in FILES) {
    const path = join(dir, FILES[which]);
    if (!existsSync(path)) throw new Error(`"${video.title}" has no ${FILES[which]} yet.`);
    return console.log(readFileSync(path, "utf8").trim());
  }

  const markdown = await getMarkdown(video.id);
  if (which) {
    const body = pageSection(markdown, ON_PAGE[which]);
    if (body === null) throw new Error(`"${video.title}"'s page has no "${ON_PAGE[which]}" section yet.`);
    if (which === "script" && save) {
      const script = clean(body)
        .split("\n")
        .filter((line) => !OWN_NOTE.test(line.trim()))
        .join("\n")
        .trim();
      const path = join(dir, "script-edit.md");
      if (existsSync(path) && readFileSync(path, "utf8").trim() !== script) keepEarlier(path);
      writeFileSync(path, `${script}\n`);
      return console.log(`Saved the Script (${words(script).toLocaleString("en-US")} words) to media/${video.slug}/script-edit.md
  After editing it: npm run draft -- ${name} --from-file=media/${video.slug}/script-edit.md
  (a new draft on the page, the one before kept at the bottom, and the changed paragraphs' claims checked again)`);
    }
    if (which === "script" && timed) {
      const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
      let at = 0;
      let part = null;
      const lines = [];
      for (const [i, p] of parseScript(clean(body)).entries()) {
        if (p.part !== part) lines.push(`${part === null ? "" : "\n"}## ${(part = p.part)}`);
        lines.push(`¶${i + 1} (${clock(at)}) ${p.text}`);
        at += wordCount(p.text) / WORDS_PER_SECOND;
      }
      return console.log(`${lines.join("\n")}\n\nAbout ${clock(at)} at ${Math.round(WORDS_PER_SECOND * 60)} words a minute, before pauses and clips.`);
    }
    return console.log(clean(body));
  }

  // What there is to read.
  console.log(`"${video.title}" (${video.status})\n\nOn the Notion page:`);
  const sections = pageSections(markdown).filter((s) => s.name);
  const short = Object.fromEntries(Object.entries(ON_PAGE).map(([k, v]) => [v.toLowerCase(), k]));
  if (!sections.length) console.log("  nothing yet");
  for (const s of sections) {
    const key = short[s.name.toLowerCase()];
    console.log(`  ${s.name.padEnd(28)} ${String(words(clean(s.body))).padStart(5)} words${key ? `   npm run show -- ${name} ${key}` : ""}`);
  }
  const files = Object.entries(FILES).filter(([, f]) => existsSync(join(dir, f)));
  if (files.length) {
    console.log("\nIn media/:");
    for (const [key, f] of files) console.log(`  ${f.padEnd(28)} ${String(words(readFileSync(join(dir, f), "utf8"))).padStart(5)} words   npm run show -- ${name} ${key}`);
  }
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
