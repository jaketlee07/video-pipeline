// Music check: Gemini listens to the narration with the music under it and says,
// part by part, whether the mood fits what's being said, and flags the spots
// where the music gets in the way: over the words, too loud in a pause, a change
// that jars. Claude picks the moods from the script's words and can't hear the
// result; this is the ear. The owner's ear decides.
//
//   npm run music-check                     the row with Status "Approved"
//   npm run music-check -- mall             the row with "mall" in its title
//   npm run music-check -- mall --model=gemini-3.8-flash
//
// `npm run music` runs it at the end. Writes media/<slug>/review/music-check.md and
// .json. A few cents (src/gemini.mjs prints it).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { audioForGemini, listen, LISTEN_MODEL } from "./gemini.mjs";
import { MOODS, previewMix } from "./music.mjs";
import { clock, partsOf } from "./parts.mjs";
import { keepEarlier, videoDir } from "./paths.mjs";

const PROBLEMS = ["music over speech", "too loud in a pause", "too quiet to matter", "jarring change", "wrong energy", "distracting", "other"];

// Kept free of examples from any real video, so the answer isn't led.
const BRIEF = `You are listening to a faceless YouTube explainer (case studies of places, companies and public money): an AI narrator with instrumental background music under it. Listen the way a first-time viewer would and judge the music only, not the writing or the voice.

For each part of the script (listed below with its times, the mood chosen for it and why), say whether the music's mood fits what is being said there, describe briefly what you actually hear, and if it doesn't fit, which of the listed moods would (or "none" for silence).

Then flag every spot where the music would bother a viewer:
- music over speech: any word hard to make out because of the music
- too loud in a pause, or too quiet to matter
- jarring change: a crossfade or mood change that sounds abrupt or lands mid-sentence
- wrong energy: bright music under something sad, tense music under an explanation
- distracting: a melody or beat that pulls attention from the narration

Give times as MM:SS from the start of the audio, as exact as you can, and a concrete fix for each spot. Don't invent problems: an empty list is a fine answer. Say also what works.`;

const schema = (moods) => ({
  type: "object",
  properties: {
    overall: { type: "string", description: "two or three sentences on the music as a whole" },
    level: { type: "string", enum: ["too quiet", "a little quiet", "about right", "a little loud", "too loud"] },
    works: { type: "string", description: "what to keep" },
    parts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          part: { type: "string", description: "the part's name exactly as listed, without its times" },
          heard: { type: "string", description: "what the music sounds like there" },
          fit: { type: "string", enum: ["fits", "could be better", "wrong"] },
          better: { type: "string", enum: ["keep", "none", ...moods], description: "the mood that would fit better, or keep" },
          why: { type: "string" },
        },
        required: ["part", "heard", "fit", "better", "why"],
      },
    },
    spots: {
      type: "array",
      items: {
        type: "object",
        properties: {
          at: { type: "string", description: "MM:SS where it starts" },
          words: { type: "string", description: "the words heard there, if any" },
          problem: { type: "string", enum: PROBLEMS },
          severity: { type: "string", enum: ["small", "clear", "bad"] },
          fix: { type: "string" },
        },
        required: ["at", "words", "problem", "severity", "fix"],
      },
    },
  },
  required: ["overall", "level", "works", "parts", "spots"],
});

const seconds = (mmss) => {
  const [m, s] = String(mmss).split(":").map(Number);
  return Number.isFinite(s) ? m * 60 + s : Number(m) || 0;
};
const cell = (text) => String(text ?? "").replace(/\|/g, "/").replace(/\n/g, " ");
const option = (args, name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

/** Gemini's check of one video's music under its narration. npm run music runs it at the end. */
export async function checkMusic(video, dir, { model = LISTEN_MODEL } = {}) {
  for (const [file, stage] of [["music.json", "npm run music"], ["music.wav", "npm run music"], ["timing.json", "npm run voice"], ["scenes.json", "npm run scenes"]]) {
    if (!existsSync(join(dir, file))) throw new Error(`No ${file} yet for "${video.title}": run ${stage} first.`);
  }
  const music = JSON.parse(readFileSync(join(dir, "music.json"), "utf8"));
  // The timeline the music was placed on: the render's (render/timing.json, with
  // clips put in and cut sentences taken out), written each time the music is,
  // or the narration's own before any render.
  const fitted = join(dir, "render", "timing.json");
  const timing = JSON.parse(readFileSync(existsSync(fitted) && statSync(fitted).mtimeMs >= statSync(join(dir, "music.json")).mtimeMs - 60000 ? fitted : join(dir, "timing.json"), "utf8"));
  const plan = JSON.parse(readFileSync(join(dir, "scenes.json"), "utf8"));
  // The mix to listen to, made again each time (a few seconds) so it's never stale.
  const preview = join(dir, "render", "music-preview.m4a");
  mkdirSync(join(dir, "render"), { recursive: true });
  previewMix(dir, timing, preview);
  const moods = Object.keys(MOODS);
  const chosen = new Map(music.moods.map((m) => [m.part, m]));
  const tracksIn = (p) => [...new Set(music.clips.filter((c) => c.at < p.end && c.at + c.length > p.start).map((c) => `${c.mood}/${c.track}`))].join(", ");
  const parts = partsOf(plan, timing).map((p) => ({ ...p, mood: chosen.get(p.name)?.mood ?? "?", why: chosen.get(p.name)?.why ?? "" }));
  const table = parts.map((p) => `${clock(p.start)}–${clock(p.end)} "${p.name}": mood ${p.mood}${p.why ? ` (${p.why})` : ""}; tracks ${tracksIn(p) || "none"}\n  ${p.text.slice(0, 400)}${p.text.length > 400 ? "…" : ""}`).join("\n");
  const library = Object.entries(MOODS).map(([mood, use]) => `- ${mood}: ${use}`).join("\n");

  console.log(`Gemini (${model}) is listening to the music under "${video.title}"…`);
  const answer = await listen([`${BRIEF}\n\nThe moods in the library:\n${library}\n\nThe parts:\n${table}`, audioForGemini(preview)], { schema: schema(moods), model });

  const words = video.title.split(/\s+/).slice(0, 3).join(" ");
  const partRows = (answer.parts ?? []).map((p) => {
    const name = String(p.part).replace(/^[\d:–-]+\s*/, "").replace(/^"|"$/g, "").trim();
    const was = parts.find((x) => x.name === name) ?? parts.find((x) => String(p.part).includes(x.name));
    return `| ${clock(was?.start ?? 0)} ${cell(was?.name ?? p.part)} | ${was?.mood ?? "?"} | ${p.fit} | ${p.better === "keep" ? "" : p.better} | ${cell(p.heard)} | ${cell(p.why)} |`;
  });
  const spots = [...(answer.spots ?? [])].sort((a, b) => seconds(a.at) - seconds(b.at));
  const md = [
    `# Music check: ${video.title}`,
    `Gemini ${answer.model}, ${new Date().toISOString().slice(0, 10)}. Times are narration times: hear one with \`npm run hear -- "${words}" --at=0:15 --for=10\` (the music is mixed in from the render; before one, open render/music-preview.m4a).`,
    `**Level:** ${answer.level}\n\n${answer.overall}\n\n**Keep:** ${answer.works}`,
    "## Mood by part",
    ["| Part | Mood | Fit | Better | Heard | Why |", "|---|---|---|---|---|---|", ...partRows].join("\n"),
    "## Spots",
    spots.length ? ["| At | How bad | Problem | Words | Fix |", "|---|---|---|---|---|", ...spots.map((s) => `| ${s.at} | ${s.severity} | ${s.problem} | ${cell(s.words)} | ${cell(s.fix)} |`)].join("\n") : "No spots flagged.",
    "To change a part's mood, say so under \"## Music\" in direction.md (the music stage reads it), then `npm run music` again.",
  ].join("\n\n");
  const out = join(dir, "review");
  mkdirSync(out, { recursive: true });
  for (const [name, text] of [["music-check.json", JSON.stringify(answer, null, 2) + "\n"], ["music-check.md", md + "\n"]]) {
    keepEarlier(join(out, name));
    writeFileSync(join(out, name), text);
  }
  console.log(md);
  console.log(`Written to ${join(out, "music-check.md")}`);
  return answer;
}

async function main() {
  const args = process.argv.slice(2);
  const { findVideo } = await import("./notion.mjs");
  const video = await findVideo(args.filter((a) => !a.startsWith("--")).join(" ") || undefined, "Approved");
  await checkMusic(video, videoDir(video.slug), { model: option(args, "model") || LISTEN_MODEL });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
