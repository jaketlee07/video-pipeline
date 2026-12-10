// A line for every run of a stage, so a video's history and what it cost are
// kept with it: media/<slug>/runs.jsonl. Each line has when the run started, the
// stage and its arguments, how long it took, how it ended (exit code), the Claude
// and Gemini API spend (rough, from the list prices in src/claude.mjs and
// src/gemini.mjs) and the ElevenLabs credits.
// Runs that spend something without touching a video (the sound-effect kit, the
// music library, topic ideas) go in media/channel/runs.jsonl.
//
// Nothing to call: src/paths.mjs's videoDir() names the video, and src/claude.mjs
// and src/elevenlabs.mjs report what they spend. The line is written as the
// process exits, Ctrl-C included. Claude Code's own work in a chat (the reviewer
// agent, hand fixes) isn't an API call from here, so it isn't counted.
// `npm run status` adds it up.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const started = new Date();
const run = { slug: null, claudeUsd: 0, geminiUsd: 0, elevenCredits: 0, estimated: false, calls: new Map() };

export function attachVideo(slug) {
  if (!run.slug && slug) run.slug = slug;
}
export function addClaude(usd) {
  run.claudeUsd += usd;
}
// Each Claude call, summed by kind and model, so `npm run costs` can say which
// calls cost the most: { kind, model, input, cacheWrite, cacheRead, output, searches, usd }.
export function addClaudeCall(call) {
  const key = `${call.kind}|${call.model}`;
  const sum = run.calls.get(key) ?? { kind: call.kind, model: call.model, n: 0, input: 0, cacheWrite: 0, cacheRead: 0, output: 0, searches: 0, usd: 0 };
  sum.n++;
  for (const f of ["input", "cacheWrite", "cacheRead", "output", "searches", "usd"]) sum[f] += call[f] ?? 0;
  run.calls.set(key, sum);
}
export function addGemini(usd) {
  run.geminiUsd += usd;
}
// `estimated` when ElevenLabs didn't say what it charged and the caller guessed.
export function addCredits(credits, { estimated = false } = {}) {
  run.elevenCredits += credits;
  if (estimated) run.estimated = true;
}

export const runsFile = (slug) => join(MEDIA, slug ?? "channel", "runs.jsonl");

export function readRuns(slug) {
  const file = runsFile(slug);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
}

function write(code) {
  const spent = run.claudeUsd > 0 || run.geminiUsd > 0 || run.elevenCredits > 0;
  // A video's runs are all kept; channel runs only when they spent something.
  if (!run.slug && !spent) return;
  const script = process.argv[1] ? basename(process.argv[1], ".mjs") : "node";
  const line = {
    at: started.toISOString(),
    stage: script,
    args: process.argv.slice(2).join(" "),
    seconds: Math.round((Date.now() - started) / 1000),
    code: code ?? process.exitCode ?? 0,
    claudeUsd: Math.round(run.claudeUsd * 1000) / 1000,
    ...(run.geminiUsd ? { geminiUsd: Math.round(run.geminiUsd * 1000) / 1000 } : {}),
    elevenCredits: run.elevenCredits,
    ...(run.estimated ? { creditsEstimated: true } : {}),
    ...(run.calls.size ? { calls: [...run.calls.values()].map((c) => ({ ...c, usd: Math.round(c.usd * 1000) / 1000 })) } : {}),
  };
  try {
    const file = runsFile(run.slug);
    mkdirSync(join(file, ".."), { recursive: true });
    appendFileSync(file, `${JSON.stringify(line)}\n`);
  } catch {
    // The log never stops a stage.
  }
}

process.on("exit", write);
// Ctrl-C and kill skip "exit" unless the process exits itself.
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => process.exit(signal === "SIGINT" ? 130 : 143));
