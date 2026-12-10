// Gemini: the one model in the pipeline that can hear, and watch a whole video with
// its sound. Claude takes text and images only, so narration is sent here to be
// listened to (npm run voice-check), and the finished render to be watched (npm run
// gemini-review).
//
// Uses the Interactions API (aistudio.google.com/docs/interactions) and, for video,
// the Files API (aistudio.google.com/docs/files), on the paid tier since
// 2026-12-09: Google says paid-tier content isn't used to improve its products
// (aistudio.google.com/docs/pricing). Still, send only what's made to be public
// (narration, renders, stock, official recordings), never anything private.
// Each call's cost goes in the run's log (src/ledger.mjs).
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { loadEnv } from "./env.mjs";
import { addGemini } from "./ledger.mjs";

const env = loadEnv();
export const LISTEN_MODEL = env.GEMINI_MODEL || "gemini-4-hydrogen";
// Each model allows only so many requests a minute; when the first is over its
// limit, this one listens instead. In the 2026-12-09 calibration the two heard
// much the same.
const FALLBACK_MODEL = "gemini-3.8-flash";
// List prices per token (USD, standard paid tier, aistudio.google.com/docs/pricing,
// read 2026-12-09): input of every kind alike; output includes thinking.
const PRICES = {
  "gemini-4-hydrogen": () => ({ input: 1.5e-6, output: 7.5e-6 }),
  "gemini-3.8-flash": () => (Date.now() < Date.parse("2027-01-01T08:00:00Z") ? { input: 0.75e-6, output: 3.75e-6 } : { input: 1.5e-6, output: 7.5e-6 }),
};
let spent = 0;
export const geminiSpent = () => spent;

// The rough cost of a finished interaction, logged and added to the run's spend.
function logUsage(model, usage) {
  if (!usage) return;
  const price = (PRICES[model] ?? PRICES["gemini-4-hydrogen"])();
  const input = usage.total_input_tokens ?? 0;
  const output = (usage.total_output_tokens ?? 0) + (usage.total_thought_tokens ?? 0);
  const cost = input * price.input + output * price.output;
  spent += cost;
  addGemini(cost);
  console.log(`   Gemini (${model}): ${input.toLocaleString("en-US")} tokens in, ${output.toLocaleString("en-US")} out, about $${cost.toFixed(2)}`);
}
const API = "https://generativelanguage.googleapis.com/v1beta";
const UPLOAD = "https://generativelanguage.googleapis.com/upload/v1beta/files";
const REVISION = "2026-05-20";
// The whole request must stay under 20 MB, prompt included; base64 adds a third.
const MAX_AUDIO_BYTES = 14 * 1024 * 1024;
const POLL_EVERY = 4000;
const GIVE_UP_AFTER = 15 * 60 * 1000;

const headers = () => ({ "x-goog-api-key": env.GEMINI_API_KEY, "Api-Revision": REVISION, "Content-Type": "application/json" });

// A render → a small MP4 for watching: 960 px wide, mono sound. Gemini samples about
// a frame a second, so this loses nothing it would see; 17 minutes is about 50 MB.
export function videoForGemini(path, out) {
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", path, "-vf", "scale=960:-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-c:a", "aac", "-ac", "1", "-b:a", "64k", "-movflags", "+faststart", out]);
  return out;
}

// Uploads a file through the Files API and waits until it can be used. Returns
// { uri, name, mime_type }. Google deletes it after 48 hours; forget() does it sooner.
export async function upload(path, mimeType) {
  if (!env.GEMINI_API_KEY) throw new Error("No GEMINI_API_KEY in .env (aistudio.google.com → Get API key).");
  const bytes = statSync(path).size;
  const start = await fetch(UPLOAD, {
    method: "POST",
    headers: {
      "x-goog-api-key": env.GEMINI_API_KEY,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(bytes),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: path.split("/").at(-1) } }),
    signal: AbortSignal.timeout(60000),
  });
  const url = start.headers.get("x-goog-upload-url");
  if (!start.ok || !url) throw new Error(`Gemini's Files API wouldn't start the upload (${start.status}): ${(await start.text()).slice(0, 300)}`);
  const done = await fetch(url, {
    method: "POST",
    headers: { "Content-Length": String(bytes), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body: readFileSync(path),
    signal: AbortSignal.timeout(15 * 60 * 1000),
  });
  const json = await done.json().catch(() => null);
  let file = json?.file;
  if (!done.ok || !file?.uri) throw new Error(`Gemini's Files API didn't take the upload (${done.status}): ${JSON.stringify(json).slice(0, 300)}`);
  // A video is processed before it can be used; a file with no state is ready.
  const started = Date.now();
  while (file.state === "PROCESSING" || file.state === "STATE_UNSPECIFIED") {
    if (Date.now() - started > GIVE_UP_AFTER) throw new Error(`Gemini was still processing ${file.name} after ${GIVE_UP_AFTER / 60000} minutes.`);
    await new Promise((r) => setTimeout(r, POLL_EVERY));
    file = await call("GET", file.name);
  }
  if (file.state === "FAILED") throw new Error(`Gemini couldn't process the upload: ${JSON.stringify(file.error ?? file).slice(0, 300)}`);
  return { uri: file.uri, name: file.name, mime_type: file.mimeType ?? file.mime_type ?? mimeType };
}

// Deletes an uploaded file now rather than in 48 hours.
export const forget = (name) => call("DELETE", name).catch(() => {});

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
    if (code === "quota_exceeded") throw new Error(`Gemini: the quota is used up (see aistudio.google.com/rate-limit). ${message}`);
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
 * Sends text, audio and video to Gemini and returns its answer, with the `model`
 * that gave it: the parsed JSON when `schema` is given, `{ text }` otherwise.
 * `parts` is a list, in the order the model should take them in, of strings,
 * Buffers (MP3) and content objects passed as they are (an uploaded video:
 * `{ type: "video", uri, mime_type, resolution, processing }`). Runs in the
 * background and polls, so a long listen can't time out the connection.
 */
export async function listen(parts, { schema, model = LISTEN_MODEL } = {}) {
  if (!env.GEMINI_API_KEY) throw new Error("No GEMINI_API_KEY in .env (aistudio.google.com → Get API key).");
  const audioBytes = parts.filter(Buffer.isBuffer).reduce((sum, b) => sum + b.length, 0);
  if (audioBytes > MAX_AUDIO_BYTES) throw new Error(`${(audioBytes / 1048576).toFixed(1)} MB of audio is too much for one request; send less (--first, or fewer takes).`);
  const input = parts.map((p) => (Buffer.isBuffer(p) ? { type: "audio", data: p.toString("base64"), mime_type: "audio/mp3" } : typeof p === "string" ? { type: "text", text: p } : p));
  const body = { model, input, background: true, ...(schema && { response_format: { type: "text", mime_type: "application/json", schema } }) };

  let interaction;
  for (let attempt = 1; ; attempt++) {
    interaction = await run(body);
    if (interaction.status === "completed") break;
    const errors = JSON.stringify(interaction.errors ?? interaction.error ?? "");
    // Over a rate limit, a background run fails instead of answering 429: wait
    // once, then hand the job to the other model.
    if (/RESOURCE_EXHAUSTED/.test(errors)) {
      if (attempt === 1) {
        console.log(`  ${body.model} is over its rate limit; trying again in 30 s`);
        await new Promise((r) => setTimeout(r, 30000));
        continue;
      }
      if (body.model !== FALLBACK_MODEL) {
        console.log(`  ${body.model} is still over its limit; ${FALLBACK_MODEL} will listen instead`);
        body.model = FALLBACK_MODEL;
        continue;
      }
      throw new Error(`Gemini's rate limit is used up for now (limits: aistudio.google.com/rate-limit; daily ones reset at midnight Pacific).`);
    }
    throw new Error(`Gemini interaction ${interaction.status}: ${errors.slice(0, 400)}`);
  }
  logUsage(interaction.model ?? body.model, interaction.usage);
  if (interaction.id) call("DELETE", `interactions/${interaction.id}`).catch(() => {});
  const text = textOf(interaction);
  if (!schema) return { text, model: body.model };
  try {
    return { ...parseJson(text), model: body.model };
  } catch {
    throw new Error(`Gemini's answer wasn't the JSON asked for:\n${text.slice(0, 600)}`);
  }
}
