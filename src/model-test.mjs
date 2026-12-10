// A side-by-side test of cheaper Claude models on calls a video already made,
// before moving any kind of call to one in claude-models.json. Nothing in the
// video's folder changes: results go to media/<slug>/model-test/.
//
//   npm run model-test -- mall                    what it would run, and roughly what it costs
//   npm run model-test -- mall --go               footage picks and scene plans on each model
//   npm run model-test -- mall --go --only=footage
//   npm run model-test -- mall --go --models=claude-sonnet-5-5,claude-haiku-5-5
//
// Footage picks: every scene whose pick had runners-up is asked again, with the
// same candidates in a fixed shuffled order, on each model (Opus too, as the
// baseline on the same input). Each answer is scored against the pick in the
// finished video (after the owner's and the reviews' swaps) and against Opus's.
// Scene plans: the first planning call, from the narration as first planned,
// on each cheaper model, saved beside Opus's first plan for a reader to compare
// (planning has no right answer to score).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { totalSpent, useModels } from "./claude.mjs";
import { directionFor } from "./direction.mjs";
import { hookRule, pickFootage } from "./footage.mjs";
import { findVideo, getMarkdown, pageSection, unescapeMarkdown } from "./notion.mjs";
import { videoDir } from "./paths.mjs";
import { planScenes } from "./scenes.mjs";
import { wordCount } from "./script.mjs";

const args = process.argv.slice(2);
const go = args.includes("--go");
const only = args.find((a) => a.startsWith("--only="))?.slice(7);
const models = (args.find((a) => a.startsWith("--models="))?.slice(9) ?? "claude-sonnet-5-5,claude-haiku-5-5").split(",");
const query = args.filter((a) => !a.startsWith("--")).join(" ");
const OPUS = "claude-opus-5-5";
const PICKABLE = new Set(["photo", "video"]);

// The same order on every model, so position can't favor one: a seeded shuffle.
function shuffled(list, seed) {
  const out = [...list];
  let x = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// The earliest copy of a file in earlier/ (stage output before any hand fix).
function earliest(dir, prefix) {
  const files = existsSync(join(dir, "earlier")) ? readdirSync(join(dir, "earlier")).filter((f) => f.startsWith(prefix) && f.endsWith(".json")).sort() : [];
  return files.length ? JSON.parse(readFileSync(join(dir, "earlier", files[0]), "utf8")) : null;
}

const name = (c) => (c ? `${c.source}: ${(c.title ?? c.about ?? c.id).replace(/^Title: /, "").slice(0, 70)}` : "none");

async function footageTest(video, dir, out) {
  const plan = JSON.parse(readFileSync(join(dir, "scenes.json"), "utf8"));
  const timedScenes = existsSync(join(dir, "timing.json")) ? JSON.parse(readFileSync(join(dir, "timing.json"), "utf8")).scenes : [];
  const timed = new Map(timedScenes.map((s) => [s.id, s.end - s.start]));
  const final = JSON.parse(readFileSync(join(dir, "footage.json"), "utf8"));
  const first = earliest(dir, "footage-");
  const firstPick = new Map((first?.scenes ?? []).map((e) => [e.id, e.pick]));
  // Scenes whose pick was chosen from candidates (not a zoom, page, set or library default).
  const entries = final.scenes.filter((e) => e.alternates?.length && (!e.pick || PICKABLE.has(e.pick.kind)) && typeof e.id === "number");
  const scenes = [];
  const candidates = new Map();
  for (const e of entries) {
    const s = plan.scenes.find((x) => x.id === e.id);
    if (!s) continue;
    scenes.push({ ...s, type: e.type, seconds: e.seconds ?? Math.round((timed.get(s.id) ?? s.estSeconds) * 10) / 10 });
    const seen = new Set();
    const list = [e.pick, ...e.alternates].filter((c) => c && !seen.has(c.id) && seen.add(c.id));
    candidates.set(e.id, shuffled(list, e.id));
  }
  const placePath = join(dir, "main-place.txt");
  const hook = hookRule(plan, timed, existsSync(placePath) ? readFileSync(placePath, "utf8").split("|").map((n) => n.trim()).filter(Boolean) : []);
  const n = [...candidates.values()].reduce((sum, l) => sum + l.length, 0);
  console.log(`\nFootage picks: ${scenes.length} scenes, ${n} candidates, on ${[OPUS, ...models].join(", ")}.`);
  if (!go) return console.log(`  About $1 on Opus, $0.50 on Sonnet, a few cents on Haiku (most of it the candidates' pictures). Add --go to run.`);

  const answers = {};
  const costs = {};
  for (const model of [OPUS, ...models]) {
    console.log(`\n${model}:`);
    useModels({ footage: model });
    const before = totalSpent();
    const chosen = await pickFootage(video.title, scenes, candidates, hook);
    costs[model] = totalSpent() - before;
    answers[model] = new Map(scenes.map((s) => [s.id, chosen.get(s.id) ?? null]));
  }
  useModels({});

  const same = (a, b) => (a?.id ?? null) === (b?.id ?? null);
  const rows = [];
  const score = {};
  for (const model of [OPUS, ...models]) score[model] = { final: 0, opus: 0, first: 0, firstN: 0 };
  for (const s of scenes) {
    const want = final.scenes.find((e) => e.id === s.id).pick ?? null;
    const was = firstPick.get(s.id);
    const row = { scene: s.id, visual: s.visual, final: name(want), ...(was !== undefined && { firstOpus: name(was) }) };
    for (const model of [OPUS, ...models]) {
      const got = answers[model].get(s.id);
      row[model] = name(got);
      if (same(got, want)) score[model].final++;
      if (same(got, answers[OPUS].get(s.id))) score[model].opus++;
      if (was !== undefined) {
        score[model].firstN++;
        if (same(got, was)) score[model].first++;
      }
    }
    rows.push(row);
  }
  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "-");
  const lines = [
    `# Footage picks on each model: ${video.title}`,
    "",
    `${scenes.length} scenes whose pick had runners-up, the same candidates in the same order for each model. "Final" is the pick in the finished video, after the owner's and the reviews' swaps; "Opus now" is Opus on this same input; "Opus first" is the pick from the stage's first run.`,
    "",
    "| Model | Matches final | Matches Opus now | Matches Opus first | Cost |",
    "|---|---|---|---|---|",
    ...[OPUS, ...models].map((m) => `| ${m} | ${score[m].final} of ${scenes.length} (${pct(score[m].final, scenes.length)}) | ${m === OPUS ? "-" : `${score[m].opus} (${pct(score[m].opus, scenes.length)})`} | ${pct(score[m].first, score[m].firstN)} | $${costs[m].toFixed(2)} |`),
    "",
    "## Scenes where a model differs from the final pick",
    "",
  ];
  for (const r of rows.filter((r) => [OPUS, ...models].some((m) => r[m] !== r.final))) {
    lines.push(`**Scene ${r.scene}**: ${r.visual}`, `- final: ${r.final}`, ...[OPUS, ...models].map((m) => `- ${m.replace("claude-", "")}: ${r[m] === r.final ? "same" : r[m]}`), "");
  }
  writeFileSync(join(out, "footage.md"), `${lines.join("\n")}\n`);
  writeFileSync(join(out, "footage.json"), `${JSON.stringify({ scenes: rows, score, costs }, null, 2)}\n`);
  console.log(`\n${lines.slice(4, 6 + models.length + 1).join("\n")}`);
}

async function scenesTest(video, dir, out) {
  const first = earliest(dir, "scenes-") ?? JSON.parse(readFileSync(join(dir, "scenes.json"), "utf8"));
  const sentences = first.sentences.map((s) => ({ ...s, words: wordCount(s.text) }));
  console.log(`\nScene plans: the first planning call (${sentences.length} sentences), on ${models.join(", ")}; Opus's first plan is the one saved.`);
  if (!go) return console.log("  About $0.40 on Sonnet, a few cents on Haiku. Add --go to run.");
  const brief = unescapeMarkdown(pageSection(await getMarkdown(video.id), "Brief") ?? "(no brief on the page)");
  const direction = directionFor(video.slug, "scenes");
  const plans = { [OPUS]: first.scenes.map(({ first: f, last, sentences: range, type, visual, text, place }) => ({ first: f ?? range?.[0], last: last ?? range?.[1], type, visual, text, place })) };
  const costs = {};
  const failed = {};
  for (const model of models) {
    console.log(`\n${model}:`);
    useModels({ scenes: model });
    const before = totalSpent();
    // A model that fails (runs out of output tokens, say) is a result too: noted, and the others still run.
    try {
      plans[model] = (await planScenes({ title: video.title, sentences, brief, direction })).map(({ first: f, last, type, visual, text, place }) => ({ first: f, last, type, visual, text, place }));
    } catch (err) {
      failed[model] = err.message;
      console.log(`  Failed: ${err.message}`);
    }
    costs[model] = totalSpent() - before;
  }
  useModels({});
  const summary = (plan) => {
    const types = {};
    for (const s of plan) types[s.type] = (types[s.type] ?? 0) + 1;
    return `${plan.length} scenes; ${Object.entries(types).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(", ")}`;
  };
  const lines = [
    `# First scene plans on each model: ${video.title}`,
    "",
    ...Object.entries(plans).map(([m, p]) => `- **${m}**${costs[m] !== undefined ? ` ($${costs[m].toFixed(2)})` : " (the saved first plan)"}: ${summary(p)}`),
    ...Object.entries(failed).map(([m, why]) => `- **${m}** ($${costs[m].toFixed(2)}): failed: ${why}`),
    "",
  ];
  // Side by side, sentence by sentence: what each model puts on screen.
  lines.push("## Side by side", "");
  for (const s of sentences) {
    const starts = Object.entries(plans).filter(([, p]) => p.some((x) => x.first === s.id));
    if (!starts.length) continue;
    lines.push(`**${s.id}.** ${s.text}`);
    for (const [m, p] of starts) {
      const x = p.find((y) => y.first === s.id);
      lines.push(`- ${m.replace("claude-", "")} (${x.first}-${x.last}, ${x.type}): ${x.visual}${x.text ? ` [text: ${x.text}]` : ""}`);
    }
    lines.push("");
  }
  writeFileSync(join(out, "scenes.md"), `${lines.join("\n")}\n`);
  writeFileSync(join(out, "scenes.json"), `${JSON.stringify({ plans, costs, failed }, null, 2)}\n`);
  console.log(`\n${lines.slice(2, 3 + models.length).join("\n")}`);
}

async function main() {
  if (!query) throw new Error('Name the video: npm run model-test -- "title words" [--go]');
  const video = await findVideo(query);
  const dir = videoDir(video.slug);
  const out = join(dir, "model-test");
  mkdirSync(out, { recursive: true });
  console.log(`Model test on "${video.title}"${go ? "" : " (a dry run: nothing is sent)"}.`);
  if (!only || only === "footage") await footageTest(video, dir, out);
  if (!only || only === "scenes") await scenesTest(video, dir, out);
  if (go) console.log(`\nClaude cost: about $${totalSpent().toFixed(2)}\nSaved: media/${video.slug}/model-test/`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
