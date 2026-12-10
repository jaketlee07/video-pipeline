import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { loadEnv } from "./env.mjs";
import { channel } from "./channel.mjs";
import { addClaude } from "./ledger.mjs";
import { lessonsFor } from "./lessons.mjs";

export const MODEL = "claude-opus-5-5";

const env = loadEnv();
const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

// Prompts live in src/prompts/*.md so the craft can be tuned without touching
// code. {{name}} placeholders are filled from `vars`, except {{channel}} (the
// channel's name) and {{style}} (its style guide), which come from the channel's
// folder (src/channel.mjs). A prompt that acts
// on the channel's lessons (src/lessons.mjs) gets its sections of lessons.md: at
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

// Opus 5.5 list prices (USD), for a rough cost line after each call.
const PRICE = { input: 4e-6, cacheWrite: 5e-6, cacheRead: 0.2e-6, output: 20e-6, search: 0.01 };
let spent = 0;
export const totalSpent = () => spent;

function logUsage(label, usage) {
  const searches = usage.server_tool_use?.web_search_requests ?? 0;
  const cost =
    usage.input_tokens * PRICE.input +
    (usage.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite +
    (usage.cache_read_input_tokens ?? 0) * PRICE.cacheRead +
    usage.output_tokens * PRICE.output +
    searches * PRICE.search;
  spent += cost;
  addClaude(cost);
  const n = (x) => x.toLocaleString("en-US");
  const cached = (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0);
  console.log(
    `   ${label}: ${n(usage.input_tokens)} tokens in${cached ? ` (+${n(cached)} cached)` : ""}, ${n(usage.output_tokens)} out` +
      `${searches ? `, ${searches} searches` : ""}, about $${cost.toFixed(2)}`,
  );
}

/**
 * One streamed Claude turn. Resumes `pause_turn` (long web-search turns) and
 * returns all the text Claude wrote. Server-side fallback is on, so a safety
 * decline is retried on Anthropic's recommended fallback model.
 */
export async function ask({ label, system, user, tools, format, effort = "high", maxTokens = 64000 }) {
  const messages = [{ role: "user", content: user }];
  let text = "";
  for (let resumes = 0; ; resumes++) {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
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
    const message = await stream.finalMessage();
    logUsage(label, message.usage);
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
