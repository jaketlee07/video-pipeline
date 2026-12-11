import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { loadEnv } from "./env.mjs";
import { channel } from "./channel.mjs";
import { addClaude, addClaudeCall } from "./ledger.mjs";
import { lessonsFor } from "./lessons.mjs";

// Which model each kind of call uses: claude-models.json, kept as data so a
// call moves to a cheaper model by editing one line once a side-by-side test
// (src/model-test.mjs) shows it does as well. CLAUDE_MODELS in the environment
// (the same `models` object as JSON) overrides it for one run, as the test does.
const ROUTES = JSON.parse(readFileSync(new URL("../claude-models.json", import.meta.url), "utf8"));
export const MODEL = ROUTES.default;
let OVERRIDE = process.env.CLAUDE_MODELS ? JSON.parse(process.env.CLAUDE_MODELS) : {};
// For the side-by-side test: the models to use from now on, by kind, over claude-models.json.
export function useModels(models) {
  OVERRIDE = { ...models };
}
// A call's kind: its label without the scenes it covers ("footage, scenes 12-18" is "footage").
export const kindOf = (label) =>
  String(label)
    .replace(/,?\s+(for\s+)?scenes?\s+[\d-]+.*$/, "")
    .replace(/\s+from\s+\d+$/, "")
    .trim();
export const modelFor = (label) => OVERRIDE[kindOf(label)] ?? ROUTES.models?.[kindOf(label)] ?? MODEL;

const env = loadEnv();
const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

// Prompts live in src/prompts/*.md so the craft can be tuned without touching
// code. {{name}} placeholders are filled from `vars`, except {{channel}} (the
// channel's name) and {{style}} (its style guide), which come from the channel's
// folder (src/channel.mjs). A prompt that acts on the channel's lessons (src/lessons.mjs) gets its sections of lessons.md: at
// {{lessons}} if it has one, otherwise as a section at the end. Pass
// { lessons: false } when the text is only hashed to tell whether a plan is stale,
// so a new channel review never re-plans a video already under way.
export function prompt(name, vars = {}, { lessons = true } = {}) {
  const text = readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), "utf8");
  const learned = lessons ? lessonsFor(name) : "";
  const filled = text.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (key === "lessons") return learned || "None yet.";
    if (key === "channel") return channel().name;
    if (key === "style") return channel().style;
    if (!(key in vars)) throw new Error(`prompts/${name}.md uses {{${key}}}, which wasn't provided`);
    return vars[key];
  });
  if (!learned || text.includes("{{lessons}}")) return filled;
  return `${filled}

## Lessons from this channel's own numbers

These come from the latest channel review: what viewers of the videos already up actually did, and what reviews of our cuts found. They're guides, not rules: most rest on a few dozen viewers, so follow them unless this story gives a clear reason not to. The ones about accuracy (nothing said or shown that the brief doesn't hold) are firm.

<lessons>
${learned}
</lessons>`;
}

// List prices (USD a token), for a rough cost line after each call: the Claude
// pricing page, read 2026-12-09. Cache writes at the 5-minute rate. Haiku 5.5
// costs five times as much when the whole prompt is over 100,000 tokens.
const PRICES = {
  "claude-opus-5-5": { input: 4e-6, cacheWrite: 5e-6, cacheRead: 0.2e-6, output: 20e-6 },
  "claude-sonnet-5-5": { input: 2e-6, cacheWrite: 2.5e-6, cacheRead: 0.1e-6, output: 10e-6 },
  "claude-haiku-5-5": { input: 0.1e-6, cacheWrite: 0.125e-6, cacheRead: 0.01e-6, output: 0.5e-6, over100k: 5 },
};
const SEARCH = 0.01;
let spent = 0;
export const totalSpent = () => spent;

function logUsage(label, model, usage) {
  const searches = usage.server_tool_use?.web_search_requests ?? 0;
  const written = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const price = PRICES[model] ?? PRICES["claude-opus-5-5"];
  const scale = price.over100k && usage.input_tokens + written + read > 100000 ? price.over100k : 1;
  const cost = scale * (usage.input_tokens * price.input + written * price.cacheWrite + read * price.cacheRead + usage.output_tokens * price.output) + searches * SEARCH;
  spent += cost;
  addClaude(cost);
  addClaudeCall({ kind: kindOf(label), model, input: usage.input_tokens, cacheWrite: written, cacheRead: read, output: usage.output_tokens, searches, usd: cost });
  const n = (x) => x.toLocaleString("en-US");
  const cached = (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
  console.log(
    `   ${label}${model === MODEL ? "" : ` (${model.replace("claude-", "")})`}: ${n(usage.input_tokens)} tokens in${cached ? ` (+${n(cached)} cached)` : ""}, ${n(usage.output_tokens)} out` +
      `${searches ? `, ${searches} searches` : ""}, about $${cost.toFixed(2)}`,
  );
}

/**
 * One streamed Claude turn, on the model claude-models.json names for this kind
 * of call (or `model`). Resumes `pause_turn` (long web-search turns) and returns
 * all the text Claude wrote. Server-side fallback is on where the model has it
 * (not Haiku 5.5), so a safety decline is retried on Anthropic's recommended
 * fallback model.
 *
 * A `format` whose schema compiles to more than structured output allows
 * ("compiled grammar is too large") is asked for again as plain JSON: the schema
 * goes in the prompt, and the answer is checked against it (one more try if it
 * doesn't fit). Splitting a schema keeps the guarantee, so prefer that where the
 * call allows it (the scene details are split by kind).
 */
export async function ask(options) {
  try {
    return await askOnce(options);
  } catch (err) {
    if (!options.format || !/compiled grammar is too large/i.test(err.message)) throw err;
    console.log(`   ${options.label}: its schema is too big for structured output, so asking for plain JSON checked against it.`);
    const { format, user } = options;
    const note = `<output_format>\nAnswer with one JSON object and nothing else (no code fence, no words before or after it). It must match this JSON Schema exactly: every property present, and null wherever the schema allows null and nothing applies.\n${JSON.stringify(format.schema)}\n</output_format>`;
    // The request may be text, or a list of blocks (text and images): the format
    // goes after it either way.
    const withNote = (extra) => (Array.isArray(user) ? [...user, { type: "text", text: `${note}${extra}` }] : `${user}\n\n${note}${extra}`);
    let problem = "";
    for (let tries = 1; ; tries++) {
      const text = await askOnce({ ...options, format: undefined, user: withNote(problem ? `\n\nYour last answer didn't fit the schema: ${problem}. Answer again, fixing that.` : "") });
      const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
      try {
        format.parse(json);
        return json;
      } catch (bad) {
        if (tries >= 2) throw new Error(`${options.label}: the plain JSON answer didn't fit the schema twice. ${bad.message.slice(0, 500)}`);
        problem = bad.message.slice(0, 1500);
      }
    }
  }
}

async function askOnce({ label, system, user, tools, format, effort = "high", maxTokens = 64000, model = modelFor(label) }) {
  const messages = [{ role: "user", content: user }];
  const fallback = !model.startsWith("claude-haiku");
  let text = "";
  for (let resumes = 0; ; resumes++) {
    const stream = client.beta.messages.stream({
      model,
      max_tokens: maxTokens,
      ...(fallback && { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }),
      system,
      messages,
      // With caching on, web search caches each batch of results, so the many
      // re-reads during a research turn bill at the cache-read rate.
      ...(tools && { tools, cache_control: { type: "ephemeral" } }),
      output_config: { effort, ...(format && { format }) },
    });
    stream.on("contentBlock", (block) => {
      if (block.type === "server_tool_use" && block.name === "web_search") console.log(`     search: ${block.input?.query}`);
    });
    let message;
    try {
      message = await stream.finalMessage();
    } catch (err) {
      // A structured reply that didn't parse: say how it stopped and how it began.
      const m = stream.currentMessage;
      if (!/structured output/i.test(err.message) || !m) throw err;
      const said = m.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      throw new Error(`${label}: its reply wasn't whole JSON (stopped: ${m.stop_reason ?? "unknown"}${m.stop_details ? ` ${JSON.stringify(m.stop_details)}` : ""}; ${said.length} characters, blocks: ${m.content.map((b) => b.type).join(", ")}). It began: ${said.slice(0, 400)}`);
    }
    logUsage(label, model, message.usage);
    text += message.content.filter((b) => b.type === "text").map((b) => b.text).join("");

    if (message.stop_reason === "pause_turn" && resumes < 5) {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }
    if (message.stop_reason === "refusal") {
      const { category, explanation } = message.stop_details ?? {};
      throw new Error(`${label}: Claude declined (${category ?? "no category"}). ${explanation ?? ""}`);
    }
    if (message.stop_reason === "max_tokens") throw new Error(`${label}: ran out of output tokens before finishing.`);
    if (message.stop_reason === "pause_turn") throw new Error(`${label}: still researching after 5 resumes; run it again.`);
    return text;
  }
}

// Returns what Claude wrote between the last <tag> and </tag>.
export function extractTag(text, tag) {
  const end = text.lastIndexOf(`</${tag}>`);
  const start = text.lastIndexOf(`<${tag}>`, end);
  if (end === -1 || start === -1) throw new Error(`Claude's reply had no <${tag}> section.`);
  return text.slice(start + tag.length + 2, end).trim();
}
