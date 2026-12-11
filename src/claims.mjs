// The claims log: every number, quote and stated decision in the script, checked
// against the research brief, so a wrong figure is caught before voicing rather
// than after (re-voicing costs credits).
//
//   npm run claims -- "<title words>"   check the Script on the Notion page
//
// Each claim is sourced, uncertain (the brief marks it ⚠️ or its sources
// disagree), a mismatch (the brief says something else) or unsourced. Only
// paragraphs that are new or changed since the last check go to Claude, so a
// check after editing a few lines costs cents. npm run draft runs it on a new
// script, and npm run voice runs it again first and stops while any claim is a
// mismatch or unsourced (--skip-claims, once you've checked them yourself).
//
// Writes media/<slug>/claims.json and claims.md, and the page's "Claims" section.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, prompt, totalSpent } from "./claude.mjs";
import { findVideo, getMarkdown, pageSection, setSection, unescapeMarkdown } from "./notion.mjs";
import { keepEarlier, videoDir } from "./paths.mjs";
import { parseScript } from "./script.mjs";

const Claims = z.object({
  claims: z.array(
    z.object({
      paragraph: z.number().int(),
      said: z.string().describe("The script's words that make the claim, copied exactly"),
      status: z.enum(["sourced", "uncertain", "mismatch", "unsourced"]),
      source: z.object({ name: z.string(), url: z.string(), date: z.string() }).nullable(),
      note: z.string().describe("For anything but sourced: what the brief says, or why it's in doubt"),
    }),
  ),
});

export const BLOCKING = ["mismatch", "unsourced"];
const MARK = { mismatch: "❌", unsourced: "❌", uncertain: "⚠️", sourced: "✓" };
const RANK = { mismatch: 0, unsourced: 1, uncertain: 2, sourced: 3 };
const hash = (text) => createHash("sha256").update(text.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 16);

// The brief to check against: the page's Brief section (with the owner's
// corrections), or brief.md.
export function briefFor(markdown, dir) {
  const onPage = pageSection(markdown, "Brief");
  if (onPage) return unescapeMarkdown(onPage);
  if (existsSync(join(dir, "brief.md"))) return readFileSync(join(dir, "brief.md"), "utf8");
  throw new Error("No brief on the page or in brief.md to check the claims against.");
}

// Checks `paragraphs` (from parseScript), reusing earlier results for paragraphs
// that haven't changed. Returns { paragraphs: [{ n, text, claims }], checked }.
export async function checkClaims({ dir, brief, paragraphs, system }) {
  const path = join(dir, "claims.json");
  const old = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { paragraphs: [] };
  const briefHash = hash(brief);
  // A changed brief means every claim is checked again.
  const known = new Map(old.brief === briefHash ? old.paragraphs.map((p) => [p.hash, p.claims]) : []);
  const current = paragraphs.map((p, i) => ({ n: i + 1, text: p.text, hash: hash(p.text) }));
  const todo = current.filter((p) => !known.has(p.hash));
  let fresh = [];
  if (todo.length) {
    const reply = await ask({
      label: "claims",
      system,
      user: prompt("claims", { brief, paragraphs: todo.map((p) => `[${p.n}] ${p.text}`).join("\n\n") }),
      format: betaZodOutputFormat(Claims),
      // A whole script checked again (a changed brief) took over 32K with its
      // thinking (Buc-ee's, 53 paragraphs, 2026-12-10), so the full default.
      maxTokens: 64000,
    });
    fresh = Claims.parse(JSON.parse(reply)).claims;
  }
  const result = {
    at: new Date().toISOString(),
    brief: briefHash,
    paragraphs: current.map((p) => ({ ...p, claims: known.get(p.hash) ?? fresh.filter((c) => c.paragraph === p.n).map(({ paragraph, ...c }) => c) })),
  };
  if (todo.length || current.length !== old.paragraphs.length) {
    keepEarlier(path);
    writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`);
  }
  writeFileSync(join(dir, "claims.md"), `# Claims\n\n${claimsSection(result)}\n`);
  return { ...result, checked: todo.length };
}

const all = (result) => result.paragraphs.flatMap((p) => p.claims.map((c) => ({ ...c, n: p.n })));
export const blockingClaims = (result) => all(result).filter((c) => BLOCKING.includes(c.status));
const counts = (result) => Object.fromEntries(Object.keys(RANK).map((s) => [s, all(result).filter((c) => c.status === s).length]));

export function describeClaim(c) {
  const source = c.source ? (c.source.url ? `[${c.source.name}](${c.source.url})` : c.source.name) + (c.source.date ? `, ${c.source.date}` : "") : "";
  return `${MARK[c.status]} ¶${c.n} "${c.said}"${c.status === "sourced" ? `: ${source}` : `: ${c.status}. ${c.note}${source ? ` (${source})` : ""}`}`;
}

// The page's Claims section: the ones to check first, then the rest in script order.
export function claimsSection(result) {
  const n = counts(result);
  const list = all(result).sort((a, b) => RANK[a.status] - RANK[b.status] || a.n - b.n);
  return [
    `> Every number, quote and stated decision in the Script, checked against the Brief: ${n.sourced} sourced, ${n.uncertain} uncertain ⚠️, ${n.mismatch} mismatched and ${n.unsourced} unsourced ❌. Check the ❌ and ⚠️ ones first. Voicing stops while any is ❌. After editing the script, npm run claims checks the changed paragraphs again (npm run voice does too). ¶ is the paragraph's number in the Script.`,
    list.map((c) => `- ${describeClaim(c)}`).join("\n") || "No claims found.",
  ].join("\n\n");
}

export const CLAIMS_AFTER = ["Pinned comment", "Script"];

// Where the claims log stands against the Script on the page now, without a new
// check: the ❌ and ⚠️ claims in paragraphs that haven't changed since the last
// check, and how many paragraphs have changed (or are new) since.
export function claimsStanding(markdown, dir) {
  const path = join(dir, "claims.json");
  if (!existsSync(path)) return { logged: false, blocking: [], uncertain: [], unchecked: 0 };
  const log = JSON.parse(readFileSync(path, "utf8"));
  const now = new Set(parseScript(pageSection(markdown, "Script") ?? "").map((p) => hash(p.text)));
  const current = { paragraphs: log.paragraphs.filter((p) => now.has(p.hash)) };
  const logged = new Set(log.paragraphs.map((p) => p.hash));
  return {
    logged: true,
    blocking: blockingClaims(current),
    uncertain: all(current).filter((c) => c.status === "uncertain"),
    unchecked: [...now].filter((h) => !logged.has(h)).length,
  };
}

async function main() {
  const query = process.argv.slice(2).filter((a) => !a.startsWith("--")).join(" ") || undefined;
  const video = await findVideo(query, "Script Ready");
  const dir = videoDir(video.slug);
  const markdown = await getMarkdown(video.id);
  const paragraphs = parseScript(pageSection(markdown, "Script") ?? "");
  if (!paragraphs.length) throw new Error(`"${video.title}" has no Script on its page yet.`);
  console.log(`Checking the claims in "${video.title}"'s script against its brief...`);
  const result = await checkClaims({ dir, brief: briefFor(markdown, dir), paragraphs, system: prompt("channel") });
  await setSection(video.id, "Claims", claimsSection(result), { after: CLAIMS_AFTER });
  const n = counts(result);
  const blocking = blockingClaims(result);
  console.log(`
${result.checked ? `Checked ${result.checked} new or changed paragraph${result.checked === 1 ? "" : "s"}` : "No paragraph changed since the last check"}: ${n.sourced} sourced, ${n.uncertain} uncertain, ${n.mismatch} mismatched, ${n.unsourced} unsourced.
${blocking.map((c) => `  ${describeClaim(c)}`).join("\n")}${blocking.length ? "\n" : ""}  On the Notion page (Claims) and in media/${video.slug}/claims.md
  Claude cost: about $${totalSpent().toFixed(2)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
