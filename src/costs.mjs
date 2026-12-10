// Where the API money goes: every logged Claude call (runs.jsonl's `calls`,
// written since 2026-12-09) summed by kind and model, most expensive first,
// with each stage's total for the videos made before calls were logged.
//
//   npm run costs                    every video
//   npm run costs -- mall            the videos with "mall" in their folder name
//
// Free: it only reads the logs. Which model each kind uses is set in
// claude-models.json.
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readRuns } from "./ledger.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const words = process.argv.slice(2).filter((a) => !a.startsWith("--")).join(" ").toLowerCase();
const slugs = readdirSync(MEDIA, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !["channel", "prototypes"].includes(d.name) && existsSync(`${MEDIA}${d.name}/runs.jsonl`) && (!words || d.name.includes(words.replace(/\s+/g, "-"))))
  .map((d) => d.name);

const usd = (x) => `$${x.toFixed(2)}`;
const pad = (s, n) => String(s).padEnd(n);
const kinds = new Map();
const stages = new Map();
let videosWithCalls = 0;
for (const slug of slugs) {
  const runs = readRuns(slug);
  if (runs.some((r) => r.calls)) videosWithCalls++;
  for (const r of runs) {
    const st = stages.get(r.stage) ?? { usd: 0, videos: new Set() };
    st.usd += (r.claudeUsd ?? 0) + (r.geminiUsd ?? 0);
    st.videos.add(slug);
    stages.set(r.stage, st);
    for (const c of r.calls ?? []) {
      const key = `${c.kind}|${c.model}`;
      const k = kinds.get(key) ?? { kind: c.kind, model: c.model, n: 0, usd: 0, input: 0, output: 0, cached: 0 };
      k.n += c.n;
      k.usd += c.usd;
      k.input += c.input;
      k.output += c.output;
      k.cached += c.cacheRead;
      kinds.set(key, k);
    }
  }
}

console.log(`${slugs.length} video${slugs.length === 1 ? "" : "s"}${words ? ` matching "${words}"` : ""}.\n`);
if (kinds.size) {
  const rows = [...kinds.values()].sort((a, b) => b.usd - a.usd);
  const total = rows.reduce((s, k) => s + k.usd, 0);
  console.log(`Claude calls by kind (${videosWithCalls} video${videosWithCalls === 1 ? "" : "s"} with calls logged), most expensive first:`);
  console.log(`  ${pad("kind", 26)}${pad("model", 20)}${pad("calls", 7)}${pad("total", 9)}${pad("share", 7)}tokens in / out (cached reads)`);
  for (const k of rows) {
    console.log(`  ${pad(k.kind, 26)}${pad(k.model.replace("claude-", ""), 20)}${pad(k.n, 7)}${pad(usd(k.usd), 9)}${pad(`${Math.round((100 * k.usd) / total)}%`, 7)}${k.input.toLocaleString("en-US")} / ${k.output.toLocaleString("en-US")}${k.cached ? ` (${k.cached.toLocaleString("en-US")})` : ""}`);
  }
  console.log(`  ${pad("all", 53)}${usd(total)}\n`);
} else {
  console.log("No calls logged by kind yet: runs since 2026-12-09 log them. Stage totals below.\n");
}
console.log("API spend by stage (Claude and Gemini, re-runs included):");
for (const [stage, st] of [...stages.entries()].filter(([, s]) => s.usd >= 0.005).sort((a, b) => b[1].usd - a[1].usd)) {
  console.log(`  ${pad(stage, 18)}${pad(usd(st.usd), 10)}${usd(st.usd / st.videos.size)} a video (${st.videos.size})`);
}
