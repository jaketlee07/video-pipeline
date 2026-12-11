// Cut-outs: a person or a thing lifted out of a photo, for a thumbnail to set
// beside another picture with a white sticker edge, as a collage. The lifting is
// Apple's own on-device model (scripts/lift-subject.swift, the one behind "Lift
// subject" in Photos): free, and nothing leaves the Mac. It finds people, animals
// and objects in front; a building or a street has no subject to lift.
//
// The helper is compiled once into media/.cache/bin/ (needs macOS 14 or later and
// Xcode's command line tools). Cut-outs are saved in media/<slug>/cutouts/ and
// made again only when missing.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = fileURLToPath(new URL("../scripts/lift-subject.swift", import.meta.url));
const BIN = fileURLToPath(new URL("../media/.cache/bin/lift-subject", import.meta.url));

// The helper, compiled when it's missing or older than its source.
function helper() {
  if (existsSync(BIN) && statSync(BIN).mtimeMs >= statSync(SOURCE).mtimeMs) return BIN;
  if (process.platform !== "darwin") throw new Error("cut-outs need macOS (Apple's Vision framework)");
  mkdirSync(join(BIN, ".."), { recursive: true });
  execFileSync("swiftc", ["-O", SOURCE, "-o", BIN], { stdio: ["ignore", "ignore", "pipe"] });
  return BIN;
}

// The subject at `point` ({ x, y }, shares of the photo from its top left) lifted
// out of `file` (relative to the video's folder) into cutouts/. Returns the cut-out
// as a picture a thumbnail can use, or throws why it couldn't.
export function lift(dir, file, point = null) {
  const at = point ? [Math.round(point.x * 100), Math.round(point.y * 100)] : null;
  const name = `cutouts/${basename(file, extname(file))}${at ? `-${at[0]}-${at[1]}` : ""}.png`;
  const out = join(dir, name);
  let size;
  if (!existsSync(out)) {
    mkdirSync(join(dir, "cutouts"), { recursive: true });
    try {
      const said = execFileSync(helper(), [join(dir, file), out, ...(point ? [String(point.x), String(point.y)] : [])], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      size = JSON.parse(said);
    } catch (err) {
      throw new Error(`no subject could be lifted from ${file} (${String(err.stderr || err.message).trim().split("\n")[0]})`);
    }
  } else {
    const [width, height] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", out], { encoding: "utf8" }).trim().split(",").map(Number);
    size = { width, height };
  }
  return { kind: "cutout", file: name, width: size.width, height: size.height, cutout: true, light: false, from: file };
}

// Every cut-out a package's ideas ask for, made (or found) and added to `images`:
// each picture marked `lift` and each idea's `cutout` gets `cut`, its cut-out's
// file. One that can't be lifted (no subject, or not a photo) is left whole, with a
// note. Returns the notes, one list per idea.
export function liftCutouts(ideas, images, dir) {
  return ideas.map((t) => {
    const notes = [];
    const make = (file, point) => {
      const bg = images.find((b) => b.file === file);
      if (bg?.kind !== "photo") throw new Error(`${file} isn't a photo, so there's nothing to lift`);
      const cut = lift(dir, file, point);
      if (!images.some((b) => b.file === cut.file)) images.push({ ...cut, about: `cut-out from ${bg.about.split(";")[0]}` });
      return cut.file;
    };
    for (const p of t.pictures) {
      delete p.cut;
      if (!p.lift) continue;
      try {
        p.cut = make(p.file, p.subject);
      } catch (err) {
        notes.push(`lift dropped: ${err.message}`);
        p.lift = false;
      }
    }
    if (t.cutout) {
      try {
        t.cutout.cut = make(t.cutout.file, { x: t.cutout.x, y: t.cutout.y });
      } catch (err) {
        notes.push(`cutout dropped: ${err.message}`);
        t.cutout = null;
      }
    }
    return notes;
  });
}
