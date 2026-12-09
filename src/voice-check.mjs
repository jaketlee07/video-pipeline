// Delivery check: Gemini listens to the narration and flags the spots a viewer would
// hear as rushed, flat, badly paused or oddly stressed, with times and a fix for
// each. Claude can't hear audio; this is the ear. The narration check
// (npm run listen) asks whether the words are right; this asks how they're said.
//
//   npm run voice-check                     the row with Status "Approved"
//   npm run voice-check -- mall             the row with "mall" in its title
//   npm run voice-check -- mall --first=60  only the first 60 seconds
//   npm run voice-check -- mall --model=gemini-3.8-flash
//                                           another Gemini model (if the free tier
//                                           refuses the first, Flash steps in anyway)
//   npm run voice-check -- --takes a.mp3 b.mp3 c.mp3
//                                           takes of the same text, judged and
//                                           ranked (a voice test, or a calibration)
//
// Writes media/<slug>/review/voice-check.md and .json (for --takes, beside the first
// take). Free on Gemini's free tier; see src/gemini.mjs. Its judgment is a second
// opinion: the owner's ear decides.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { audioForGemini, listen, LISTEN_MODEL } from "./gemini.mjs";
import { clock } from "./hear.mjs";
import { keepEarlier } from "./paths.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const PROBLEMS = ["rushed", "flat", "pause too short", "pause too long", "odd emphasis", "mispronounced", "glitch", "other"];

// Kept free of examples from any real narration, so a calibration isn't led to the answer.
const BRIEF = `You are listening to narration for a faceless YouTube explainer channel: case studies of places, companies and public money. The narrator is an AI voice. Listen the way a first-time viewer would and judge the delivery only, not the writing.

Flag every spot where the delivery would lose or annoy a viewer:
- rushed: words run together, or a phrase goes by too fast to take in
- flat: a stretch with little movement in pitch or energy
- pause too short, or pause too long
- odd emphasis: stress on the wrong word, or a question that doesn't sound like one
- mispronounced: a name, place or number said wrong
- glitch: a click, a cut-off breath, a robotic artifact, a sudden change in loudness

Give times as MM:SS from the start of the audio, as exact as you can. For each spot, say what to change, concretely (for example: "slow the last four words and leave a half-second beat after them"). Don't invent problems: an empty list is a fine answer. Say also what works.`;

const spot = {
  type: "object",
  properties: {
    at: { type: "string", description: "MM:SS where it starts" },
    words: { type: "string", description: "the words heard there" },
    problem: { type: "string", enum: PROBLEMS },
    severity: { type: "string", enum: ["small", "clear", "bad"] },
    fix: { type: "string" },
  },
  required: ["at", "words", "problem", "severity", "fix"],
};
const verdict = {
  overall: { type: "string", description: "two or three sentences on the delivery" },
  pace: { type: "string", enum: ["too fast", "a little fast", "about right", "a little slow", "too slow"] },
  energy: { type: "string", enum: ["flat", "steady", "lively", "overdone"] },
  works: { type: "string", description: "what to keep" },
  spots: { type: "array", items: spot },
};
const CHECK = { type: "object", properties: verdict, required: ["overall", "pace", "energy", "works", "spots"] };
const COMPARE = {
  type: "object",
  properties: {
    takes: { type: "array", items: { type: "object", properties: { take: { type: "string" }, ...verdict }, required: ["take", "overall", "pace", "energy", "works", "spots"] } },
    ranking: { type: "array", items: { type: "string" }, description: "take labels, best first" },
    why: { type: "string", description: "why the best take beats the next one" },
  },
  required: ["takes", "ranking", "why"],
};

const seconds = (mmss) => {
  const [m, s] = String(mmss).split(":").map(Number);
  return Number.isFinite(s) ? m * 60 + s : Number(m) || 0;
};
const cell = (text) => String(text ?? "").replace(/\|/g, "/").replace(/\n/g, " ");
const option = (args, name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

function spotTable(spots, sentenceAt) {
  if (!spots.length) return "No spots flagged.\n";
  const rows = [...spots].sort((a, b) => seconds(a.at) - seconds(b.at)).map((s) => {
    const sentence = sentenceAt?.(seconds(s.at));
    return `| ${s.at} | ${s.severity} | ${s.problem} | "${cell(s.words)}"${sentence ? `<br>in: ${cell(sentence)}` : ""} | ${cell(s.fix)} |`;
  });
  return ["| At | How bad | Problem | Words | Fix |", "|---|---|---|---|---|", ...rows].join("\n") + "\n";
}
const summary = (v) => `**Pace:** ${v.pace} · **Energy:** ${v.energy}\n\n${v.overall}\n\n**Keep:** ${v.works}\n`;

function save(dir, json, md) {
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of [["voice-check.json", JSON.stringify(json, null, 2) + "\n"], ["voice-check.md", md]]) {
    keepEarlier(join(dir, name));
    writeFileSync(join(dir, name), text);
  }
  console.log(md);
  console.log(`Written to ${join(dir, "voice-check.md")}`);
}

async function checkTakes(files, text, model) {
  const labels = files.map((f) => basename(f).replace(/\.\w+$/, ""));
  const parts = [`${BRIEF}\n\nYou'll hear ${files.length} takes of the same text, each after its label. Judge each take on its own, then rank them from best to worst for keeping a viewer watching.${text ? `\n\nThe text:\n${text}` : ""}`];
  files.forEach((f, i) => parts.push(`Take "${labels[i]}":`, audioForGemini(f)));
  console.log(`Gemini (${model}) is listening to ${files.length} takes…`);
  const answer = await listen(parts, { schema: COMPARE, model });
  const md = [
    `# Voice check: ${files.length} takes`,
    `Gemini ${answer.model}, ${new Date().toISOString().slice(0, 10)}. Times are within each take.`,
    `**Ranking:** ${answer.ranking.join(" > ")}\n\n${answer.why}`,
    ...answer.takes.map((t) => `## ${t.take}\n\n${summary(t)}\n${spotTable(t.spots ?? [])}`),
  ].join("\n\n");
  save(dirname(resolve(files[0])), { files, ...answer }, md);
}

async function checkVideo(query, first, model) {
  const { findVideo } = await import("./notion.mjs");
  const video = await findVideo(query, "Approved");
  return checkVoice(video, join(MEDIA, video.slug), { first, model });
}

/** Gemini's check of one video's narration.wav. npm run voice runs it at the end. */
export async function checkVoice(video, dir, { first, model = LISTEN_MODEL } = {}) {
  const narration = join(dir, "narration.wav");
  if (!existsSync(narration)) throw new Error(`No narration yet for "${video.title}": run npm run voice first.`);
  const timing = JSON.parse(readFileSync(join(dir, "timing.json"), "utf8"));
  const sentences = timing.sentences.map((s) => ({ ...s, text: timing.words.filter((w) => w.sentence === s.id).map((w) => w.text).join(" ") }));
  const heard = first ? sentences.filter((s) => s.start < first) : sentences;
  const script = heard.map((s) => `${clock(s.start)} ${s.text}`).join("\n");
  const sentenceAt = (t) => (sentences.findLast((s) => s.start <= t + 0.5) ?? sentences[0])?.text;

  console.log(`Gemini (${model}) is listening to ${first ? `the first ${first} s of ` : ""}"${video.title}"…`);
  const answer = await listen([`${BRIEF}\n\nThe script, with the time each sentence starts:\n${script}`, audioForGemini(narration, { length: first })], { schema: CHECK, model });
  const words = video.title.split(/\s+/).slice(0, 3).join(" ");
  const md = [
    `# Voice check: ${video.title}`,
    `Gemini ${answer.model}, ${new Date().toISOString().slice(0, 10)}, ${first ? `first ${first} s` : "the whole narration"}. Times are narration times: hear one with \`npm run hear -- "${words}" --at=0:15 --for=10 --narration\`.`,
    summary(answer),
    spotTable(answer.spots ?? [], sentenceAt),
  ].join("\n\n");
  save(join(dir, "review"), { first: first ?? null, ...answer }, md);
}

async function main() {
  const args = process.argv.slice(2);
  const model = option(args, "model") || LISTEN_MODEL;
  if (args.includes("--takes")) {
    const files = args.filter((a) => !a.startsWith("--"));
    if (files.length < 2) throw new Error("Give two or more takes: npm run voice-check -- --takes a.mp3 b.mp3");
    const textFile = option(args, "text");
    return checkTakes(files, textFile ? readFileSync(textFile, "utf8").trim() : undefined, model);
  }
  const first = option(args, "first");
  return checkVideo(args.filter((a) => !a.startsWith("--")).join(" ") || undefined, first ? Number(first) : undefined, model);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
