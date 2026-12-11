// New graphics the pipeline suggests, waiting for the owner's yes. The creative
// director proposes one when a moment in a script needs a graphic the library
// doesn't have (src/direction.mjs), Gemini when it watches a render
// (src/gemini-review.mjs), and the scout when another channel uses one. Nothing is
// built until the owner says yes: then Claude Code builds it (a component in
// remotion/graphics/, an entry and a sample in src/graphics-catalog.mjs), shows it
// on npm run graphics, and marks it built here. npm run status counts the waiting ones.
//
// media/channel/graphics-proposals.md, one line each:
//   - [ ] waiting   - [x] built   - [-] declined
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { GRAPHICS } from "./graphics-catalog.mjs";

const PATH = fileURLToPath(new URL("../media/channel/graphics-proposals.md", import.meta.url));

const HEAD = `# Graphics proposals

New graphics the pipeline suggests for the library (remotion/graphics/), from the creative director, Gemini's render review and the scout. Nothing is built until the owner says yes; then Claude Code builds it, shows it on \`npm run graphics\`, and marks it [x]. A declined one is marked [-] and never proposed again.
`;

const key = (name) => String(name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const clean = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

/** Every proposal in the file: [{ name, status: "waiting" | "built" | "declined", line }]. */
export function proposals(path = PATH) {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.match(/^- \[( |x|-)\] \*\*(.+?)\*\*/))
    .filter(Boolean)
    .map((m) => ({ name: m[2], status: { " ": "waiting", x: "built", "-": "declined" }[m[1]], line: m.input }));
}

/**
 * Adds proposals to the list, skipping any already there (waiting, built or
 * declined) or already in the library. Each: { name, what, moment, why, size }.
 * `from` says who proposed them, `video` which video they're for. Returns the added names.
 */
export function proposeGraphics(list, { from, video = null, path = PATH } = {}) {
  const known = new Set([...proposals(path).map((p) => key(p.name)), ...Object.keys(GRAPHICS).map(key)]);
  const today = new Date().toLocaleDateString("en-CA");
  const added = [];
  const lines = [];
  for (const p of list ?? []) {
    if (!p?.name || known.has(key(p.name))) continue;
    known.add(key(p.name));
    added.push(p.name);
    const where = [video && `"${video}"`, p.moment && `at ${clean(p.moment)}`].filter(Boolean).join(", ");
    lines.push(`- [ ] **${clean(p.name)}** (${[p.size, `from ${from}`, today].filter(Boolean).join(", ")}): ${clean(p.what)}${where ? ` For: ${where}.` : ""}${p.why ? ` Why: ${clean(p.why)}` : ""}`);
  }
  if (!lines.length) return added;
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, HEAD);
  }
  appendFileSync(path, `\n${lines.join("\n")}\n`);
  return added;
}

/** The proposals waiting for the owner. */
export const waitingGraphics = (path = PATH) => proposals(path).filter((p) => p.status === "waiting");

export const PROPOSALS_PATH = join("media", "channel", "graphics-proposals.md");
