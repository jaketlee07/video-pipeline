// A second reviewer: Gemini watches the finished render with its sound, the way a
// viewer would, and lists the moments that would lose or confuse one, with times.
// Claude's review (the youtube-reviewer agent) works from stills, contact sheets
// and measurements; this one sees the video move and hears the mix, so it can catch
// what those miss: a picture that doesn't match the words, a hold that drags, music
// over the voice, a glitch between stills.
//
//   npm run gemini-review                    the row in Review
//   npm run gemini-review -- mall            the row with "mall" in its title
//   npm run gemini-review -- mall --force    again, even when it's up to date
//   npm run gemini-review -- mall --model=gemini-3.8-flash
//
// Two looks (well under a dollar for a long video; the run prints it): the whole video at Gemini's usual
// resolution, then the first 60 seconds at high resolution, where most viewers
// decide. Writes media/<slug>/review/gemini.md and gemini.json, each spot tied to its
// scene; the reviewer agent reads them as a second opinion and checks each against
// a still before acting on it. It also names the moments a drawn graphic would land
// better than what's on screen, from the library or a new one; new ones go to
// media/channel/graphics-proposals.md for the owner. The upload is deleted once
// Gemini has watched it.
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { forget, LISTEN_MODEL, listen, upload, videoForGemini } from "./gemini.mjs";
import { GRAPHICS } from "./graphics-catalog.mjs";
import { proposeGraphics } from "./graphics-proposals.mjs";
import { keepEarlier, videoDir } from "./paths.mjs";

const FIRST = 60;
const KINDS = ["mismatch", "wrong place", "hold", "unreadable", "covered", "confusing", "mix", "sound effect", "glitch", "drag", "other"];

const BRIEF = `You are a sharp first-time viewer and a video editor at once, watching a finished video for a faceless YouTube explainer channel: case studies of real places, companies and public money, told by an AI narrator over aerial shots, maps, photos, documents, charts and short meeting clips. The video is about to be uploaded. Watch it the way someone who just clicked would, and judge what's on screen and what's heard together.

Flag every moment that would lose, confuse or annoy a viewer:
- mismatch: the picture shows something other than what the narration is talking about, or a label, number or name on screen disagrees with what's said
- wrong place: a shot that's visibly somewhere else (another town's sign, the wrong landscape or climate, another country)
- hold: one picture stays up with nothing changing for so long that attention drifts
- unreadable: words on screen too small, too fast or too low in contrast to read at phone size
- covered: a label, tag or caption sitting over something the viewer needs to see, or text cut off at the edge
- confusing: a map, diagram or chart the viewer can't follow at the speed it goes
- mix: music too loud under the voice, a clip much louder or quieter than the narration, sound cut off abruptly
- sound effect: a sound effect over words, or one that doesn't fit what happens
- glitch: black or blank frames, a broken or missing image, flicker, a jump, something misaligned
- drag: a stretch where the story stalls or repeats itself and a viewer would click away

What's deliberate, so not a problem:
- numbers on screen count up from zero as they appear, so a number caught partway (a "60+" on its way to "200+") isn't a mistake; judge the number it lands on;
- the video asks viewers one question in the comments just before its final line, on purpose;
- years, data and aerial photos up to today's date (given below) are real, even when they're newer than what you know.

Then the graphics: name every moment where a drawn graphic would land the point better than what's on screen, because a number, a change, a comparison, a split of money, a run of dates, a chain of owners or a quote is the point and the picture doesn't show it; or because the narration walks through what people do or how something works while a photo sits there or comes back again (a "drawing": plain figures acting it out). The video can draw these, over a shot or full screen:
${Object.entries(GRAPHICS).map(([name, k]) => `- ${name}: ${k.what}`).join("\n")}
Use one of those names when it fits; when none does, describe the graphic you'd want as "new", with a short name. A graphic can only show what the narration says. None is a fine answer.

Give times as MM:SS from the start of the video, as exact as you can, and say what's seen and heard there. For each, say what to change, concretely. Don't invent problems: an empty list is a fine answer, and a small thing marked small is better than a guess marked bad. Say also what works, so it's kept.`;

const spot = {
  type: "object",
  properties: {
    at: { type: "string", description: "MM:SS where it starts" },
    until: { type: "string", description: "MM:SS where it ends, or the same as at" },
    kind: { type: "string", enum: KINDS },
    severity: { type: "string", enum: ["small", "clear", "bad"] },
    seen: { type: "string", description: "what's on screen" },
    heard: { type: "string", description: "what's said or heard" },
    fix: { type: "string" },
  },
  required: ["at", "until", "kind", "severity", "seen", "heard", "fix"],
};
const graphicIdea = {
  type: "object",
  properties: {
    at: { type: "string", description: "MM:SS" },
    heard: { type: "string", description: "what's said there" },
    graphic: { type: "string", description: "the library graphic's name, or 'new'" },
    name: { type: "string", description: "for a new one: a short name; otherwise the same as graphic" },
    what: { type: "string", description: "what it would show there, with the narration's own numbers or words" },
    why: { type: "string", description: "why it beats what's on screen (for a new one, also why no library graphic fits)" },
  },
  required: ["at", "heard", "graphic", "name", "what", "why"],
};
const WHOLE = {
  type: "object",
  properties: {
    overall: { type: "string", description: "three or four sentences: would this hold a viewer who clicked, and where does it lose them" },
    works: { type: "string", description: "what to keep" },
    spots: { type: "array", items: spot },
    graphics: { type: "array", items: graphicIdea, description: "moments a drawn graphic would land better; every one that would add something" },
  },
  required: ["overall", "works", "spots", "graphics"],
};
const OPENING = {
  type: "object",
  properties: {
    keepWatching: { type: "string", enum: ["yes", "maybe", "no"], description: "after the first 30 seconds, would you keep watching?" },
    why: { type: "string" },
    question: { type: "string", description: "the question the opening made you want answered, in your words, or 'none'" },
    spots: { type: "array", items: spot },
  },
  required: ["keepWatching", "why", "question", "spots"],
};

const seconds = (mmss) => {
  const [m, s] = String(mmss).split(":").map(Number);
  return Number.isFinite(s) ? m * 60 + s : Number(m) || 0;
};
const cell = (text) => String(text ?? "").replace(/\|/g, "/").replace(/\n/g, " ");
const option = (args, name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

// The render's scene at a time, from render/props.json, as "12 (map)".
function sceneAt(props, t) {
  const frame = t * (props?.fps ?? 30);
  const s = props?.scenes?.find((x) => frame >= x.from && frame < x.from + x.frames);
  return s ? `${s.id} (${s.kind === "footage" ? (s.media?.kind ?? "footage") : s.kind})` : "";
}

function table(spots, props) {
  if (!spots.length) return "No spots flagged.\n";
  const rows = [...spots]
    .sort((a, b) => seconds(a.at) - seconds(b.at))
    .map((s) => `| ${s.at}${s.until && s.until !== s.at ? `–${s.until}` : ""} | ${sceneAt(props, seconds(s.at))} | ${s.severity} | ${s.kind} | ${cell(s.seen)} | ${cell(s.heard)} | ${cell(s.fix)} |`);
  return ["| At | Scene | How bad | Kind | Seen | Heard | Fix |", "|---|---|---|---|---|---|---|", ...rows].join("\n") + "\n";
}

function graphicsTable(ideas, props) {
  if (!ideas.length) return "None suggested.\n";
  const rows = [...ideas]
    .sort((a, b) => seconds(a.at) - seconds(b.at))
    .map((g) => `| ${g.at} | ${sceneAt(props, seconds(g.at))} | ${GRAPHICS[String(g.graphic).toLowerCase()] ? g.graphic : `new: ${cell(g.name)}`} | ${cell(g.heard)} | ${cell(g.what)} | ${cell(g.why)} |`);
  return ["| At | Scene | Graphic | Heard | What it would show | Why |", "|---|---|---|---|---|---|", ...rows].join("\n") + "\n";
}

/** Gemini's watch of one video's render. */
export async function geminiReview(video, { force = false, model = LISTEN_MODEL } = {}) {
  const dir = videoDir(video.slug);
  const render = join(dir, "render", `${video.slug}.mp4`);
  if (!existsSync(render)) throw new Error(`No render yet for "${video.title}" (media/${video.slug}/render/${video.slug}.mp4). Run npm run render first.`);
  const out = join(dir, "review");
  const rendered = statSync(render).mtimeMs;
  const last = existsSync(join(out, "gemini.json")) ? JSON.parse(readFileSync(join(out, "gemini.json"), "utf8")) : null;
  if (last?.rendered === rendered && !force) {
    console.log(`Gemini already watched this render (media/${video.slug}/review/gemini.md). Add --force to watch it again.`);
    return last;
  }
  const props = existsSync(join(dir, "render", "props.json")) ? JSON.parse(readFileSync(join(dir, "render", "props.json"), "utf8")) : null;

  const small = join(tmpdir(), `${video.slug}-gemini.mp4`);
  console.log("Making a small copy of the render to send...");
  videoForGemini(render, small);
  console.log(`Uploading it (${(statSync(small).size / 1048576).toFixed(0)} MB) to Gemini...`);
  const file = await upload(small, "video/mp4");
  rmSync(small, { force: true });
  try {
    const intro = `${BRIEF}\n\nToday's date: ${new Date().toISOString().slice(0, 10)}. The video: "${video.title}".`;
    console.log(`Gemini (${model}) is watching the whole video (a few minutes)...`);
    const whole = await listen([intro, { type: "video", uri: file.uri, mime_type: file.mime_type }, "Now give your review of the whole video."], { schema: WHOLE, model });
    console.log("...and the first 60 seconds again, at high resolution...");
    const opening = await listen(
      [
        `${intro}\n\nThis is only its first ${FIRST} seconds, where most viewers decide whether to stay. Watch it closely, frame by frame: can every word on screen be read, does every picture show what the narration is saying as it says it, and is it clear within the first seconds what the video is about and why to keep watching?`,
        { type: "video", uri: file.uri, mime_type: file.mime_type, resolution: "high", processing: { type: "static", start_offset: "0s", end_offset: `${FIRST}s` } },
        "Now give your review of the opening.",
      ],
      { schema: OPENING, model },
    );
    const result = { video: video.title, rendered, date: new Date().toISOString().slice(0, 10), model: whole.model, whole, opening };
    const md = [
      `# Gemini's review: ${video.title}`,
      `Gemini ${whole.model}, ${result.date}, watching the render with its sound. A second opinion beside the youtube-reviewer's review: check each spot against a still (or the owner's ears, for sound) before acting on it.`,
      `## The opening (first ${FIRST} s, high resolution)`,
      `**Would keep watching after 30 s:** ${opening.keepWatching}. ${opening.why}\n\n**The question it raised:** ${opening.question}`,
      table(opening.spots ?? [], props),
      `## The whole video`,
      `${whole.overall}\n\n**Keep:** ${whole.works}`,
      table(whole.spots ?? [], props),
      `## Graphics it would add`,
      graphicsTable(whole.graphics ?? [], props),
    ].join("\n\n");
    // New graphics go to the owner's list of proposals.
    const fresh = (whole.graphics ?? []).filter((g) => !GRAPHICS[String(g.graphic).toLowerCase()]);
    const proposed = proposeGraphics(
      fresh.map((g) => ({ name: g.name, what: g.what, moment: `${g.at} ("${g.heard}")`, why: g.why })),
      { from: "Gemini's render review", video: video.title },
    );
    if (proposed.length) console.log(`New graphics proposed: ${proposed.join(", ")} (media/channel/graphics-proposals.md)`);
    mkdirSync(out, { recursive: true });
    for (const [name, text] of [["gemini.json", JSON.stringify(result, null, 2) + "\n"], ["gemini.md", md + "\n"]]) {
      keepEarlier(join(out, name));
      writeFileSync(join(out, name), text);
    }
    console.log(`\n${md}\n\nWritten to media/${video.slug}/review/gemini.md`);
    return result;
  } finally {
    await forget(file.name);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;
  const { findVideo } = await import("./notion.mjs");
  const video = await findVideo(query, "Review");
  await geminiReview(video, { force: args.includes("--force"), model: option(args, "model") ?? LISTEN_MODEL });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
