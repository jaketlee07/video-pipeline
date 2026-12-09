// Gemini: the one model in the pipeline that can hear. Claude takes text and images
// only, so narration is sent here to be listened to (npm run voice-check).
//
// Uses the Interactions API (aistudio.google.com/docs/interactions) on the free
// tier. Google may use what the free tier is sent to improve its products, so send
// narration only, never anything private.
import { execFileSync } from "node:child_process";
import { loadEnv } from "./env.mjs";

const env = loadEnv();
export const LISTEN_MODEL = env.GEMINI_MODEL || "gemini-4-hydrogen";
// The free tier allows each model only so many requests; when the first is used up,
// this one listens instead. In the 2026-12-09 calibration the two heard much the same.
const FALLBACK_MODEL = "gemini-3.8-flash";
const API = "https://generativelanguage.googleapis.com/v1beta";
const REVISION = "2026-05-20";
// The whole request must stay under 20 MB, prompt included; base64 adds a third.
const MAX_AUDIO_BYTES = 14 * 1024 * 1024;
const POLL_EVERY = 4000;
const GIVE_UP_AFTER = 15 * 60 * 1000;

const headers = () => ({ "x-goog-api-key": env.GEMINI_API_KEY, "Api-Revision": REVISION, "Content-Type": "application/json" });

// Any audio file → small mono MP3, enough for listening: 17 minutes is about 6 MB.
export function audioForGemini(path, { from = 0, length } = {}) {
  const cut = [...(from ? ["-ss", String(from)] : []), ...(length ? ["-t", String(length)] : [])];
  return execFileSync("ffmpeg", ["-nostdin", "-v", "error", ...cut, "-i", path, "-vn", "-ac", "1", "-ar", "22050", "-b:a", "48k", "-f", "mp3", "-"], { maxBuffer: 1 << 28 });
}

async function call(method, path, body) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}/${path}`, { method, headers: headers(), body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
    const json = await res.json().catch(() => null);
    if (res.ok) return json;
    const code = json?.error?.code ?? json?.error?.status ?? "";
    const message = json?.error?.message ?? JSON.stringify(json);
    if (code === "quota_exceeded") throw new Error(`Gemini: today's free quota is used up (it resets at midnight Pacific). ${message}`);
    const retry = res.status === 429 || res.status === 503 || res.status === 500;
    if (!retry || attempt >= 4) {
      const error = new Error(`Gemini ${res.status}${code ? ` (${code})` : ""}: ${message}`);
      error.status = res.status;
      throw error;
    }
    const wait = 10000 * attempt ** 2;
    console.log(`  Gemini ${res.status} (${code || "busy"}); trying again in ${wait / 1000} s`);
    await new Promise((r) => setTimeout(r, wait));
  }
}

// The model's text from a finished interaction.
function textOf(interaction) {
  if (typeof interaction.output_text === "string" && interaction.output_text) return interaction.output_text;
  const outputs = (interaction.outputs ?? []).filter((o) => o.type === "text").map((o) => o.text);
  if (outputs.length) return outputs.join("");
  const steps = interaction.steps ?? [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const text = (steps[i].content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
    if (text) return text;
  }
  throw new Error(`Gemini answered with no text (status ${interaction.status}).`);
}

// Starts an interaction and waits for it to finish.
async function run(body) {
  let interaction;
  try {
    interaction = await call("POST", "interactions", body);
  } catch (err) {
    if (err.status !== 400 || !/background/i.test(err.message)) throw err;
    delete body.background; // a model that can't run in the background
    interaction = await call("POST", "interactions", body);
  }
  const started = Date.now();
  while (interaction.status === "in_progress") {
    if (Date.now() - started > GIVE_UP_AFTER) throw new Error(`Gemini took over ${GIVE_UP_AFTER / 60000} minutes; interaction ${interaction.id} left running.`);
    await new Promise((r) => setTimeout(r, POLL_EVERY));
    interaction = await call("GET", `interactions/${interaction.id}`);
  }
  return interaction;
}

const parseJson = (text) => JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));

/**
 * Sends text and audio to Gemini and returns its answer, with the `model` that gave
 * it: the parsed JSON when `schema` is given, `{ text }` otherwise. `parts` is a list of strings and Buffers (MP3), in the
 * order the model should take them in. Runs in the background and polls, so a long
 * listen can't time out the connection.
 */
export async function listen(parts, { schema, model = LISTEN_MODEL } = {}) {
  if (!env.GEMINI_API_KEY) throw new Error("No GEMINI_API_KEY in .env (a free key: aistudio.google.com → Get API key).");
  const audioBytes = parts.filter(Buffer.isBuffer).reduce((sum, b) => sum + b.length, 0);
  if (audioBytes > MAX_AUDIO_BYTES) throw new Error(`${(audioBytes / 1048576).toFixed(1)} MB of audio is too much for one request; send less (--first, or fewer takes).`);
  const input = parts.map((p) => (Buffer.isBuffer(p) ? { type: "audio", data: p.toString("base64"), mime_type: "audio/mp3" } : { type: "text", text: p }));
  const body = { model, input, background: true, ...(schema && { response_format: { type: "text", mime_type: "application/json", schema } }) };

  let interaction;
  for (let attempt = 1; ; attempt++) {
    interaction = await run(body);
    if (interaction.status === "completed") break;
    const errors = JSON.stringify(interaction.errors ?? interaction.error ?? "");
    // Over a free-tier limit, a background run fails instead of answering 429: wait
    // once, then hand the job to the other model.
    if (/RESOURCE_EXHAUSTED/.test(errors)) {
      if (attempt === 1) {
        console.log(`  ${body.model} is over its free-tier limit; trying again in 30 s`);
        await new Promise((r) => setTimeout(r, 30000));
        continue;
      }
      if (body.model !== FALLBACK_MODEL) {
        console.log(`  ${body.model} is still over its limit; ${FALLBACK_MODEL} will listen instead`);
        body.model = FALLBACK_MODEL;
        continue;
      }
      throw new Error(`Gemini's free-tier limit is used up for now (limits: aistudio.google.com/rate-limit; daily ones reset at midnight Pacific).`);
    }
    throw new Error(`Gemini interaction ${interaction.status}: ${errors.slice(0, 400)}`);
  }
  if (interaction.id) call("DELETE", `interactions/${interaction.id}`).catch(() => {});
  const text = textOf(interaction);
  if (!schema) return { text, model: body.model };
  try {
    return { ...parseJson(text), model: body.model };
  } catch {
    throw new Error(`Gemini's answer wasn't the JSON asked for:\n${text.slice(0, 600)}`);
  }
}
