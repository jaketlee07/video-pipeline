// Before scenes are planned, tidies the lines Jake changed or added in the approved
// script so the narrator reads them cleanly, and writes them back to Notion so the
// page shows exactly what will be said.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, prompt } from "./claude.mjs";
import { getMarkdown, pageSection, setSection } from "./notion.mjs";
import { parseScript } from "./script.mjs";
import { workingTitle } from "./paths.mjs";

const Cleaned = z.object({ lines: z.array(z.object({ id: z.number().int(), text: z.string() })) });

// Escapes text so Notion stores it as plain words rather than formatting.
const escapeMarkdown = (text) => text.replace(/([\\`*_[\]<>])/g, "\\$1").replace(/^([#>+-]|\d+\.)/, "\\$1");

// Takes the script's paragraphs ({ part, text, raw }) and returns them with Jake's
// edits cleaned up.
export async function cleanEdits(video, dir, paragraphs) {
  const draftPath = join(dir, "script-draft.md");
  const cleanedPath = join(dir, "cleaned-lines.json");
  if (!existsSync(draftPath)) {
    console.log("No script draft on file to compare against, so your edits weren't cleaned up.");
    return paragraphs;
  }

  // Lines matching any of Claude's drafts (the latest and the earlier ones kept as
  // script-draft-1.md, -2, ...), or cleaned on an earlier run, are left alone.
  const cleanedBefore = existsSync(cleanedPath) ? JSON.parse(readFileSync(cleanedPath, "utf8")) : [];
  const drafts = readdirSync(dir).filter((f) => /^script-draft(-\d+)?\.md$/.test(f));
  const fromDrafts = drafts.flatMap((f) => parseScript(readFileSync(join(dir, f), "utf8")).map((p) => p.text));
  const known = new Set([...fromDrafts, ...cleanedBefore]);
  const edited = paragraphs.flatMap((p, index) => (known.has(p.text) ? [] : [{ ...p, index }]));
  if (!edited.length) {
    console.log("No edits of yours to clean up.");
    return paragraphs;
  }

  console.log(`Cleaning up ${edited.length} line(s) you changed or added...`);
  const edits = edited
    .map((p, n) =>
      [
        `<edit id="${n + 1}">`,
        `<before>${paragraphs[p.index - 1]?.text ?? "(start of script)"}</before>`,
        `<line>${p.text}</line>`,
        `<after>${paragraphs[p.index + 1]?.text ?? "(end of script)"}</after>`,
        "</edit>",
      ].join("\n"),
    )
    .join("\n\n");
  const reply = await ask({
    label: "cleanup",
    effort: "medium",
    maxTokens: 16000,
    system: prompt("channel"),
    user: prompt("cleanup", { title: workingTitle(video), edits }),
    format: betaZodOutputFormat(Cleaned),
  });
  const cleaned = new Map(Cleaned.parse(JSON.parse(reply)).lines.map((l) => [l.id, l.text.replace(/\s+/g, " ").trim()]));

  const result = [...paragraphs];
  const changes = [];
  edited.forEach((p, n) => {
    const text = cleaned.get(n + 1);
    if (!text || text === p.text) return;
    // Keep the line's [pause] marker, written the way it was on the page.
    const marker = p.raw.match(/^\\?\[(?:long )?pause\\?\]\s*/i)?.[0] ?? "";
    result[p.index] = { part: p.part, text, raw: marker + escapeMarkdown(text), beat: p.beat };
    changes.push({ before: p.text, after: text, raw: p.raw, to: marker + escapeMarkdown(text) });
  });

  const warnings = changes.length ? await writeBack(video.id, changes) : [];
  writeFileSync(cleanedPath, `${JSON.stringify([...cleanedBefore, ...edited.map((p) => result[p.index].text)], null, 2)}\n`);

  const unchanged = edited.length - changes.length;
  console.log(
    changes.length
      ? `Cleaned ${changes.length} line(s) and updated them on your Notion page${unchanged ? ` (${unchanged} already fine)` : ""}:`
      : `All ${edited.length} of your edited line(s) were already fine.`,
  );
  for (const { before, after } of changes) console.log(`  before: ${before}\n  after:  ${after}\n`);
  for (const w of warnings) console.log(`  Couldn't update the page: ${w.message}`);
  return result;
}

// Puts the cleaned lines into the page's Script section, matching whole lines
// there only. A page-wide match isn't unique: the Claims section quotes short
// lines word for word (a one-sentence paragraph broke the mall video's scenes).
async function writeBack(pageId, changes) {
  const script = pageSection(await getMarkdown(pageId), "Script");
  if (!script) return [{ message: "the page has no Script section." }];
  const lines = script.split("\n");
  const warnings = [];
  for (const c of changes) {
    const at = lines.flatMap((line, i) => (line.trim() === c.raw ? [i] : []));
    if (at.length !== 1) {
      warnings.push({ message: `"${c.before.slice(0, 60)}…" is in the Script ${at.length} times, so it was left as it was.` });
      continue;
    }
    lines[at[0]] = c.to;
  }
  if (warnings.length < changes.length) warnings.push(...((await setSection(pageId, "Script", lines.join("\n"))) ?? []));
  return warnings;
}
