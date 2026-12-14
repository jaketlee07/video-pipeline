// Gemini watches each new video pick (src/footage.mjs) the way a viewer would.
// Claude picks moving footage from stills, so it can't see a shot that drifts
// somewhere else halfway through, a caption that fades in, or a presenter who
// turns to the camera; Gemini watches the clip itself. A clip it finds a clear
// problem in is dropped like one the still check rejects: kept first among the
// scene's alternates, to swap back by hand if the call was wrong.
//
// Each clip goes as a small copy (480 px, four frames a second, no sound, the
// first 15 seconds), six to a request, a few cents each. Stock and archive
// footage is public, so it's fine to send.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { channel } from "./channel.mjs";
import { listen } from "./gemini.mjs";

const PER_CALL = 6;
const SECONDS = 15;

const SCHEMA = {
  type: "object",
  properties: {
    clips: {
      type: "array",
      items: {
        type: "object",
        properties: {
          clip: { type: "integer", description: "The clip's number" },
          seen: { type: "string", description: "What the clip shows, in one sentence, start to end" },
          verdict: { type: "string", enum: ["fits", "drop"] },
          problem: { type: "string", description: "For a drop, the problem in a few words with the second it shows, like 'a news caption at 4 s'; empty for a fit" },
        },
        required: ["clip", "seen", "verdict", "problem"],
      },
    },
  },
  required: ["clips"],
};

const BRIEF = `You're checking footage for ${channel().name}, ${channel().description}. Each clip below was picked for a scene from stock or archive footage, judging from stills. Watch each one start to end and decide whether it fits its scene.

Say "drop" only for a clear problem a viewer would notice:
- it doesn't show what the scene needs, or it changes partway to something that doesn't fit;
- words are burned into the picture: captions, a title, a news ticker, a channel logo or watermark (signs and shopfronts that are part of the place are fine);
- a person talks to the camera, or it's an interview or a presenter;
- it plainly shows another country (licence plates, road signs, writing, driving on the left) when the story is in the United States;
- it looks AI-generated (warped hands, faces or text, melting shapes);
- it's plainly from another era than the narration describes, unless the narration looks back to that time.
Anything else fits: footage is often generic, and a clip that shows the right kind of thing is good enough. When unsure, say "fits".`;

// A small copy for watching: the first SECONDS, 480 px wide, 4 frames a second, no sound.
function proxy(file, out) {
  execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", file, "-t", String(SECONDS), "-vf", "scale=480:-2,fps=4", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "34", "-movflags", "+faststart", out]);
  return readFileSync(out);
}

/**
 * Watches `items` ({ id, file, visual, narration, place }, `file` a path) and
 * returns a Map of id → the problem found, or null for a clip that fits. A batch
 * Gemini couldn't watch is left out of the Map.
 */
export async function watchClips(items, title) {
  const verdicts = new Map();
  const unopened = new Set();
  const tmp = mkdtempSync(join(tmpdir(), "watch-"));
  try {
    for (let i = 0; i < items.length; i += PER_CALL) {
      const batch = items.slice(i, i + PER_CALL);
      const parts = [`${BRIEF}\n\nThe video: "${title}".`];
      batch.forEach((item, k) => {
        // A clip that won't open is left unwatched (no verdict) rather than
        // stopping the stage after every pick has been paid for.
        let data;
        try {
          data = proxy(item.file, join(tmp, `${k}.mp4`));
        } catch (err) {
          console.log(`  Gemini can't watch scene ${item.id}'s clip: ${String(err.message).split("\n")[0]}`);
          unopened.add(item.id);
          data = null;
        }
        parts.push(`Clip ${k + 1}. The scene shows: ${item.visual}${item.place ? ` (the place: ${item.place})` : ""}. It plays under: "${item.narration}"`);
        if (data) parts.push({ type: "video", data: data.toString("base64"), mime_type: "video/mp4" });
        else parts.push("(This clip couldn't be opened: answer \"keep\" for it.)");
      });
      parts.push("Now give your verdict on each clip, by its number.");
      const reply = await listen(parts, { schema: SCHEMA }).catch((err) => {
        console.log(`  Gemini couldn't watch clips ${i + 1}–${i + batch.length}: ${err.message.split("\n")[0]}`);
        return null;
      });
      for (const c of reply?.clips ?? []) {
        const item = batch[c.clip - 1];
        if (item && !unopened.has(item.id)) verdicts.set(item.id, c.verdict === "drop" ? c.problem || c.seen : null);
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return verdicts;
}
