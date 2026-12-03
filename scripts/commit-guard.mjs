// Runs before every commit (.githooks/pre-commit; turn it on once with
// `git config core.hooksPath .githooks`), or by hand with `npm run guard`. The repo
// is public, so it stops a commit that would publish:
//   - a key: any value from .env, or anything shaped like an Anthropic, Google,
//     Notion, ElevenLabs or private key, or a filled-in value in .env.example;
//   - a private word: each line of .commit-guard (gitignored, never committed:
//     names, emails, anything else that must stay out of the repo);
//   - the channel's own analytics: view, impression, subscriber or click-through
//     figures added to src/prompts/lessons.md (they stay in media/);
//   - files that never belong in git: .env, media/, .commit-guard, anything over 5 MB.
// It reads only what's staged, and never prints a key or a private word.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const MAX_BYTES = 5 * 1024 * 1024;

const SECRET_SHAPES = [
  ["an Anthropic key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["a Google API key", /AIza[0-9A-Za-z_-]{30,}/],
  ["a Google OAuth secret", /GOCSPX-[A-Za-z0-9_-]{20,}/],
  ["a Google refresh token", /\b1\/\/0[A-Za-z0-9_-]{30,}/],
  ["a Notion token", /\b(ntn|secret)_[A-Za-z0-9]{30,}/],
  ["an ElevenLabs key", /\bsk_[a-f0-9]{40,}\b/],
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
const ANALYTICS = [
  /\b\d[\d,.]*\s*[kKmM]?\s+(views|impressions|subscribers|watch hours)\b/i,
  /\b\d+(\.\d+)?%\s*(click-through|click rate|CTR)\b/i,
  /\b(click-through|click rate|CTR)( rate)?( of| was| is|:)?\s*\d+(\.\d+)?%/i,
];

function envValues() {
  if (!existsSync(".env")) return [];
  return readFileSync(".env", "utf8")
    .split("\n")
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"#\s]+)"?/))
    .filter((m) => m && m[2].length >= 12)
    .map((m) => ({ name: m[1], value: m[2] }));
}

function privateWords() {
  if (!existsSync(".commit-guard")) return [];
  return readFileSync(".commit-guard", "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.toLowerCase());
}

const problems = [];
const staged = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").split("\0").filter(Boolean);
const words = privateWords();

for (const file of staged) {
  if (/^\.env($|\.)/.test(file) && file !== ".env.example") problems.push(`${file}: .env files hold keys and never go in git.`);
  if (file.startsWith("media/")) problems.push(`${file}: media/ stays out of git (generated files and the channel's numbers).`);
  if (file === ".commit-guard") problems.push(`${file}: the private word list never goes in git.`);
  if (words.some((w) => file.toLowerCase().includes(w))) problems.push(`${file}: the file name has a word from .commit-guard.`);
  if (existsSync(file) && statSync(file).size > MAX_BYTES) problems.push(`${file}: over 5 MB; big files belong in media/.`);
}

// Added lines, file by file.
const env = envValues();
let file = null;
let line = 0;
for (const text of git("diff", "--cached", "-U0", "--no-color", "--no-ext-diff", "--diff-filter=ACMR").split("\n")) {
  if (text.startsWith("+++ ")) {
    file = text.replace(/^\+\+\+ b\//, "");
    continue;
  }
  const hunk = text.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
  if (hunk) {
    line = Number(hunk[1]);
    continue;
  }
  if (!text.startsWith("+") || text.startsWith("+++")) continue;
  const added = text.slice(1);
  const where = `${file}:${line}`;
  line += 1;
  for (const { name } of env.filter((e) => added.includes(e.value))) problems.push(`${where}: the value of ${name} from .env.`);
  for (const [what, shape] of SECRET_SHAPES) if (shape.test(added)) problems.push(`${where}: looks like ${what}.`);
  if (file === ".env.example" && /^\s*[A-Z0-9_]+\s*=\s*\S/.test(added)) problems.push(`${where}: .env.example should only have blank values.`);
  if (words.some((w) => added.toLowerCase().includes(w))) problems.push(`${where}: a word from .commit-guard.`);
  if (file === "src/prompts/lessons.md" && ANALYTICS.some((a) => a.test(added))) {
    problems.push(`${where}: looks like the channel's own analytics; keep exact figures in media/ and write the lesson without them.`);
  }
}

if (!words.length) console.log("commit-guard: no .commit-guard word list, so private words aren't checked. Add one word or phrase per line.");
if (problems.length) {
  console.error(`commit-guard stopped this commit (${problems.length} problem${problems.length === 1 ? "" : "s"}):`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error("Fix them and stage again.");
  process.exit(1);
}
console.log(`commit-guard: ${staged.length} staged file${staged.length === 1 ? "" : "s"} checked, nothing to stop.`);
