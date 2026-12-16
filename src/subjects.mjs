// Where things sit in a picture, so a Short's shot can name what it shows ("the
// moose's head") instead of measuring it. Subjects are found by Gemini (a fraction of
// a cent a picture), lines of text by the Mac's own text recognition
// (scripts/find-text.swift, free). Each is looked up once and kept in
// media/<slug>/subjects.json, by file, as [left, top, right, bottom] shares of it.
// A wrong box can be corrected there by hand: it's only looked up again when the
// picture itself changes.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { listen } from "./gemini.mjs";

const FIND_TEXT = fileURLToPath(new URL("../scripts/find-text.swift", import.meta.url));
// Boxes are simple to check on the stills, so the cheap model finds them.
const MODEL = "gemini-3.8-flash";
const AT_ONCE = 8; // pictures a request

const SCHEMA = {
  type: "object",
  required: ["found"],
  properties: {
    found: {
      type: "array",
      items: {
        type: "object",
        required: ["ask", "box_2d"],
        properties: {
          ask: { type: "integer", description: "The number of the thing asked for" },
          box_2d: { type: "array", items: { type: "integer" }, description: "[ymin, xmin, ymax, xmax], 0 to 1000 of its picture. Empty if it isn't in the picture." },
        },
      },
    },
  },
};

// Gemini's [ymin, xmin, ymax, xmax] out of 1000 → [left, top, right, bottom] shares,
// or null when it's empty or makes no sense.
export function boxFrom(b) {
  if (b?.length !== 4) return null;
  const [y0, x0, y1, x1] = b.map((v) => Math.min(1, Math.max(0, v / 1000)));
  return x1 - x0 > 0.005 && y1 - y0 > 0.005 ? [x0, y0, x1, y1] : null;
}

const pictureFor = (path) => ({
  type: "image",
  mime_type: "image/jpeg",
  data: execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-i", path, "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-f", "image2", "-c:v", "mjpeg", "-q:v", "3", "-"], { maxBuffer: 1 << 28 }).toString("base64"),
});

/**
 * Finds what `wants` asks for: [{ file, what }] for a subject, [{ file, text }] for a
 * line of text. Files are relative to `dir` (media/<slug>/). Returns
 * box(file, { what } or { text }), which throws with what to do when it wasn't found.
 */
export async function findSubjects(dir, wants) {
  const path = join(dir, "subjects.json");
  const known = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  const entry = (file) => {
    const { size } = statSync(join(dir, file));
    if (known[file]?.bytes !== size) known[file] = { bytes: size, subjects: {}, text: {} };
    return known[file];
  };
  const save = () => writeFileSync(path, `${JSON.stringify(known, null, 1)}\n`);

  const lines = Map.groupBy(wants.filter((w) => w.text && !(w.text in entry(w.file).text)), (w) => w.file);
  for (const [file, list] of lines) {
    const phrases = [...new Set(list.map((w) => w.text))];
    for (const r of JSON.parse(execFileSync("swift", [FIND_TEXT, join(dir, file), ...phrases], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }))) entry(file).text[r.text] = r.box;
    save();
  }

  const asks = [...new Map(wants.filter((w) => w.what && !(w.what in entry(w.file).subjects)).map((w) => [`${w.file}|${w.what}`, w])).values()];
  const files = [...new Set(asks.map((w) => w.file))];
  for (let i = 0; i < files.length; i += AT_ONCE) {
    const some = files.slice(i, i + AT_ONCE);
    const list = asks.filter((w) => some.includes(w.file));
    console.log(`Finding ${list.length} thing${list.length === 1 ? "" : "s"} in ${some.length} picture${some.length === 1 ? "" : "s"}...`);
    const { found } = await listen(
      [
        ...some.flatMap((f, n) => [`Picture ${n + 1}:`, pictureFor(join(dir, f))]),
        `Find each of these and give its tight box in its own picture.\n${list.map((w, n) => `${n + 1}. In picture ${some.indexOf(w.file) + 1}: ${w.what}`).join("\n")}`,
      ],
      { schema: SCHEMA, model: MODEL },
    );
    for (const [n, w] of list.entries()) entry(w.file).subjects[w.what] = boxFrom(found.find((f) => f.ask === n + 1)?.box_2d);
    save();
  }

  return (file, { what, text }) => {
    const box = what ? known[file]?.subjects[what] : known[file]?.text[text];
    if (!box) throw new Error(`${file}: couldn't find ${what ? `"${what}"` : `the text "${text}" on one line`}. Say it another way, or give its box yourself ("box": [left, top, right, bottom], as shares of the picture).`);
    return box;
  };
}
