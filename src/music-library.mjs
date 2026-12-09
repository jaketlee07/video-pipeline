// The channel's music library: instrumental tracks composed once by ElevenLabs
// Music and reused by every video (src/music.mjs picks among them by mood and
// sound). What's in it is data, in music-library.json: each mood and each track's
// sound. Tracks already in media/music/ are kept, so this only composes missing
// ones: add a track there, or delete one you don't like, and run it again.
//
//   npm run music:library            what's missing, and what composing it costs
//   npm run music:library -- --go    compose it
//
// Then listen to media/music/sampler.m4a: ten seconds of each track, in order.
// ElevenLabs' music terms on the Creator plan allow commercial use online with no
// credit. YouTube asks for its "altered or synthetic content" box to be ticked on
// upload for AI music; that doesn't affect monetization.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MUSIC_MODEL, compose } from "./elevenlabs.mjs";
import { LIBRARY, library, scanLibrary } from "./music.mjs";

// At once: the Creator plan allows 2 requests in parallel.
const AT_ONCE = 2;
// The Creator plan's music a month, in minutes (its credits are shared with the narration).
const MONTHLY_MINUTES = 62;

// Ten seconds from the middle of each track, one after another, with a list of
// what plays when. Returns the list.
function sampler(root) {
  const tracks = scanLibrary(root);
  const work = join(tmpdir(), `video-pipeline-sampler-${process.pid}`);
  mkdirSync(work, { recursive: true });
  try {
    const parts = tracks.map((t, i) => {
      const out = join(work, `${String(i).padStart(2, "0")}.wav`);
      const from = Math.max(0, t.duration / 2 - 5);
      const gain = -20 - t.loudness;
      execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-ss", from.toFixed(2), "-t", "10", "-i", join(root, t.file), "-af", `volume=${gain.toFixed(1)}dB,afade=t=in:d=0.3,afade=t=out:st=9.4:d=0.6`, "-ar", "44100", "-ac", "2", out]);
      return out;
    });
    writeFileSync(join(work, "list.txt"), parts.map((p) => `file '${p}'`).join("\n"));
    execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(work, "list.txt"), "-c:a", "aac", "-b:a", "192k", join(root, "sampler.m4a")]);
    return tracks.map((t, i) => `  ${String(i * 10 / 60 | 0)}:${String((i * 10) % 60).padStart(2, "0")}  ${t.file}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function main() {
  const { seconds: SECONDS, underVoice, moods } = library();
  const madePath = join(LIBRARY, ".made.json");
  const made = existsSync(madePath) ? JSON.parse(readFileSync(madePath, "utf8")) : {};
  const todo = Object.entries(moods).flatMap(([mood, { tracks }]) =>
    tracks.map(({ name, sound }, i) => ({ mood, file: join(mood, `${i + 1}-${name}.mp3`), prompt: `${sound} ${underVoice}` })).filter((t) => !existsSync(join(LIBRARY, t.file))),
  );
  const minutes = (todo.length * SECONDS) / 60;
  if (todo.length && !process.argv.includes("--go")) {
    console.log(`${todo.length} tracks to compose (in music-library.json, not in media/music/ yet):\n${todo.map((t) => `  ${t.file}`).join("\n")}
That's ${minutes} minutes of music, about ${Math.round((minutes / MONTHLY_MINUTES) * 100)}% of the Creator plan's ${MONTHLY_MINUTES} minutes a month (shared with the narration's credits).
Compose them: npm run music:library -- --go`);
    return;
  }
  console.log(todo.length ? `Composing ${todo.length} tracks of ${SECONDS / 60} minutes with ElevenLabs Music...` : "Every track is already composed.");
  const failed = [];
  for (let i = 0; i < todo.length; i += AT_ONCE) {
    await Promise.all(
      todo.slice(i, i + AT_ONCE).map(async (t) => {
        try {
          const { audio, songId } = await compose({ prompt: t.prompt, seconds: SECONDS });
          mkdirSync(join(LIBRARY, t.mood), { recursive: true });
          writeFileSync(join(LIBRARY, t.file), audio);
          made[t.file] = { prompt: t.prompt, model: MUSIC_MODEL, songId, madeAt: new Date().toISOString() };
          console.log(`  ${t.file}`);
        } catch (err) {
          failed.push(`${t.file}: ${err.message}`);
        }
      }),
    );
    writeFileSync(madePath, `${JSON.stringify(made, null, 2)}\n`);
  }
  if (failed.length) console.log(`\nCouldn't compose ${failed.length}:\n  ${failed.join("\n  ")}\nRun this again to retry them.`);
  const list = sampler(LIBRARY);
  console.log(`
Done: ${list.length} tracks in media/music/ (${todo.length - failed.length} new, about ${Math.round(((todo.length - failed.length) * SECONDS) / 60)} minutes of music composed).
  Sampler, ten seconds of each:
${list.join("\n")}
  Listen: open media/music/sampler.m4a
  To replace one, delete its file and run this again.`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
