// The graphics library's preview sheet: every kind of graphic (remotion/graphics/)
// played over a real photo, in its usual place, with stills of it in the other
// places, on one page to choose from. Free: it renders locally, nothing is planned.
//
//   npm run graphics                        every graphic, in the standing look
//   npm run graphics -- --only=money,clock  just those
//   npm run graphics -- --look=archive      in another look (looks/)
//   npm run graphics -- --photo=media/<video>/photos/x.jpg
//   npm run graphics -- --only=product --image=media/<video>/photos/x-front.png
//                                           a real product instead of the drawn carton
//
// Writes media/channel/graphics/ (index.html, a clip and three stills a graphic)
// and opens the page.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import sharp from "sharp";
import { GRAPHICS, SAMPLES } from "./graphics-catalog.mjs";
import { DEFAULT_LOOK, loadLook, lookProp } from "./looks.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const ENTRY = fileURLToPath(new URL("../remotion/index.jsx", import.meta.url));
const OUT = join(MEDIA, "channel", "graphics");
const FPS = 30;
const SECONDS = 4.5;


// The places a graphic can go: its stills show it in up to three it isn't playing in.
const PLACES = ["lower", "corner", "side", "full"];

// The newest video's biggest wide photo (not a logo or a portrait), to play the graphics over.
async function newestPhoto() {
  const videos = readdirSync(MEDIA)
    .filter((d) => existsSync(join(MEDIA, d, "photos")))
    .sort((a, b) => statSync(join(MEDIA, b, "photos")).mtimeMs - statSync(join(MEDIA, a, "photos")).mtimeMs);
  for (const d of videos) {
    const photos = readdirSync(join(MEDIA, d, "photos"))
      .filter((f) => /\.jpe?g$/i.test(f) && !/logo|mascot|seal/i.test(f))
      .map((f) => join(MEDIA, d, "photos", f))
      .sort((a, b) => statSync(b).size - statSync(a).size);
    for (const f of photos) {
      const { width, height } = await sharp(f).metadata();
      if (width > height * 1.25) return f;
    }
  }
  return null;
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function page(look, rows, photo) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Graphics library</title><style>
  body { margin: 0; background: #0e1420; color: #f3efe6; font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; }
  header { padding: 22px 28px 4px; } h1 { margin: 0 0 6px; font-size: 22px; } header p { margin: 0; color: #97a3b6; font-size: 14px; max-width: 80ch; }
  section { padding: 18px 28px 26px; border-bottom: 1px solid #33415e; }
  h2 { margin: 0 0 10px; font-size: 18px; } h2 span { color: #97a3b6; font-weight: 500; font-size: 14px; margin-left: 8px; }
  .row { display: grid; grid-template-columns: 2fr 1fr 1fr 1fr; gap: 12px; align-items: start; }
  video, img { width: 100%; display: block; border-radius: 8px; background: #000; }
  .cap { color: #97a3b6; font-size: 12px; margin-top: 4px; }
  @media (max-width: 900px) { .row { grid-template-columns: 1fr 1fr; } }
</style></head><body>
<header><h1>Graphics library: ${rows.length} to choose from</h1><p>Each plays over a real photo in its usual place (left), with stills of it in the other places it can go. Look: ${esc(look)}. Photo: ${esc(photo ?? "none")}. Figures marked "sample" are made up; the rest are from a published video. Say which to keep, change or drop by name.</p></header>
${rows
  .map(
    (r) => `<section><h2>${esc(r.id)}<span>${esc(r.what)}</span></h2><div class="row">
  <div><video src="${r.id}.mp4" autoplay muted loop playsinline controls></video><div class="cap">Moving, ${esc(r.g.place ?? "corner")}</div></div>
  ${r.stills.map((s) => `<div><img src="${s.file}" alt=""><div class="cap">${esc(s.place)}</div></div>`).join("")}
</div></section>`,
  )
  .join("\n")}
</body></html>
`;
}

async function main() {
  const args = process.argv.slice(2);
  const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",");
  const lookId = args.find((a) => a.startsWith("--look="))?.slice(7) ?? DEFAULT_LOOK;
  const photo = args.find((a) => a.startsWith("--photo="))?.slice(8) ?? (await newestPhoto());
  const samples = SAMPLES.filter((s) => !only || only.includes(s.id) || only.includes(s.g.kind));
  if (!samples.length) throw new Error(`No graphic called ${only.join(", ")}. The graphics: ${SAMPLES.map((s) => s.id).join(", ")}.`);
  mkdirSync(OUT, { recursive: true });
  const pub = join(OUT, ".public");
  rmSync(pub, { recursive: true, force: true });
  mkdirSync(pub, { recursive: true });
  const photoName = photo ? `photo-${basename(photo)}` : null;
  if (photo) copyFileSync(photo, join(pub, photoName));
  // A product photo for the graphics that draw one.
  const image = args.find((a) => a.startsWith("--image="))?.slice(8);
  const size = image ? await sharp(image).metadata() : null;
  const pictured = image ? { image: `image-${basename(image)}`, ratio: size.width / size.height } : {};
  if (image) copyFileSync(image, join(pub, pictured.image));
  console.log(`Graphics library: ${samples.length} graphics in the ${lookId} look. Bundling...`);
  const serveUrl = await bundle({ entryPoint: ENTRY, publicDir: pub });
  const look = lookProp(loadLook(lookId));
  const rows = [];
  try {
    for (const s of samples) {
      const frames = Math.round(SECONDS * FPS);
      const g = { ...s.g, at: 0, until: frames - 2, ...(s.g.photo === "$PHOTO" ? { photo: photoName } : {}), ...(GRAPHICS[s.g.kind].picture ? pictured : {}) };
      const props = { g, photo: photoName, frames, look };
      const composition = await selectComposition({ serveUrl, id: "Graphic", inputProps: props });
      await renderMedia({ composition, serveUrl, codec: "h264", inputProps: props, outputLocation: join(OUT, `${s.id}.mp4`), scale: 0.5, crf: 23, muted: true });
      const stills = [];
      const places = s.g.kind === "stamp" ? ["over", "full"] : s.g.place === "over" ? ["corner", "side", "full"] : PLACES.filter((p) => p !== s.g.place && GRAPHICS[s.g.kind].places.includes(p)).slice(0, 3);
      for (const place of places) {
        const file = `${s.id}-${place}.jpg`;
        const sp = { ...props, g: { ...g, place, until: undefined } };
        const comp = await selectComposition({ serveUrl, id: "Graphic", inputProps: sp });
        await renderStill({ composition: comp, serveUrl, inputProps: sp, frame: Math.round(3.2 * FPS), output: join(OUT, file), imageFormat: "jpeg", jpegQuality: 85, scale: 0.5 });
        stills.push({ place, file });
      }
      rows.push({ ...s, stills });
      console.log(`  ${s.id}`);
    }
  } finally {
    rmSync(serveUrl, { recursive: true, force: true });
    rmSync(pub, { recursive: true, force: true });
  }
  // The page lists every graphic rendered so far, not just this run's (--only).
  const all = SAMPLES.filter((s) => existsSync(join(OUT, `${s.id}.mp4`))).map((s) => rows.find((r) => r.id === s.id) ?? { ...s, stills: ["over", ...PLACES].filter((p) => existsSync(join(OUT, `${s.id}-${p}.jpg`))).map((place) => ({ place, file: `${s.id}-${place}.jpg` })) });
  writeFileSync(join(OUT, "index.html"), page(lookId, all, photo && photo.replace(MEDIA, "media/")));
  console.log(`\nDone: media/channel/graphics/index.html\n  Open: open media/channel/graphics/index.html`);
  if (!args.includes("--no-open")) spawn("open", [join(OUT, "index.html")], { stdio: "ignore", detached: true }).unref();
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((err) => {
    console.error(`\n${err.stack ?? err.message}`);
    process.exit(1);
  });
