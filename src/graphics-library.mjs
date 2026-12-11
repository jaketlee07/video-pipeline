// The graphics library's preview sheet: every kind of graphic (remotion/graphics/)
// played over a real photo, in its usual place, with stills of it in the other
// places, on one page to choose from. Free: it renders locally, nothing is planned.
//
//   npm run graphics                        every graphic, in the standing look
//   npm run graphics -- --only=money,clock  just those
//   npm run graphics -- --look=archive      in another look (looks/)
//   npm run graphics -- --photo=media/<video>/photos/x.jpg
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
import { DEFAULT_LOOK, loadLook, lookProp } from "./looks.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const ENTRY = fileURLToPath(new URL("../remotion/index.jsx", import.meta.url));
const OUT = join(MEDIA, "channel", "graphics");
const FPS = 30;
const SECONDS = 4.5;

// One sample a graphic (two for the ones with a second way of moving), with
// figures from a published video. `place` is where it usually goes.
export const SAMPLES = [
  { id: "counter", what: "Counter: an odometer rolling up to the number", g: { kind: "counter", place: "lower", value: "42 STORES", label: "Mickey's, across Ohio", note: "In business for more than four decades" } },
  { id: "trend", what: "Trend line: a real series climbing, the end number landing at its tip", g: { kind: "trend", place: "side", value: "17.9%", tone: "amber", label: "Online share of US retail", note: "Census Bureau, 1999 to 2026", points: [["1999", 0.6], ["2002", 1.6], ["2008", 3.6], ["2020", 16.1], ["2026", 17.9]] } },
  { id: "trend-crash", what: "Trend line, falling: a plain line between the two numbers said", g: { kind: "trend", place: "corner", direction: "down", from: "100", value: "38", label: "Shoppers, indexed", note: "Sample figures" } },
  { id: "money", what: "Money stack: bills landing to the amount", g: { kind: "money", place: "corner", value: "$400K", label: "Judgment against Buc-ee's", note: "Nebraska, 2018" } },
  { id: "money-drain", what: "Money draining: the stack lifts off and flies away", g: { kind: "money", place: "side", direction: "down", value: "$850K", label: "Consent judgment", note: "Each side paid its own legal fees" } },
  { id: "share", what: "Share: a ring filling to a part of the whole", g: { kind: "share", place: "corner", value: "18%", label: "Of US retail is online", note: "Census Bureau, 2026" } },
  { id: "calendar", what: "Calendar: days crossed off to the count", g: { kind: "calendar", place: "corner", value: "47 DAYS", label: "From lawsuit to first store" } },
  { id: "calendar-years", what: "Calendar, years: pages flipping through the years", g: { kind: "calendar", place: "side", pages: ["2006", "2009", "2017", "2018"], value: "12 YEARS", label: "From application to ruling" } },
  { id: "clock", what: "Clock: the hands sweeping through the time said", g: { kind: "clock", place: "corner", value: "4 DAYS", turns: 4, label: "Of trial testimony" } },
  { id: "timeline", what: "Timeline: dates landing on a ribbon, the key one in amber", g: { kind: "timeline", place: "full", seconds: 2.4, label: "The Bucky's case", items: [{ when: "2006", what: "Bucky's applies for its trademark" }, { when: "2009", what: "The two sign a co-existence deal" }, { when: "2017", what: "Buc-ee's sues anyway" }, { when: "2018", what: "The court rules against Buc-ee's", key: true }] } },
  { id: "versus", what: "Versus: two sides as bars, head to head", g: { kind: "versus", place: "side", label: "Stores in Ohio when the suit was filed", items: [{ name: "Mickey's", value: "42" }, { name: "Buc-ee's", value: "0" }] } },
  { id: "icons", what: "Icon grid: one icon a unit, filling in", g: { kind: "icons", place: "side", icon: "store", value: "42 STORES", label: "Mickey's in Ohio" } },
  { id: "stamp", what: "Stamp: a verdict slammed onto the shot", g: { kind: "stamp", place: "over", value: "SUED", spot: [0.5, 0.45], note: "February 2026" } },
  { id: "icons-percent", what: "Icon grid as a share: a hundred squares, the share filled", g: { kind: "icons", place: "full", icon: "square", value: "18%", of: 100, label: "Of US retail is online", note: "Census Bureau, 2026: each square is 1%" } },
  { id: "quote", what: "Quote card: the words in a line at a time, the key ones highlighted; full screen, a photo beside it", g: { kind: "quote", place: "full", seconds: 2.2, quote: "No likelihood of confusion will result.", key: "No likelihood of confusion", who: "The 2009 co-existence agreement", role: "Signed by Buc-ee's and Bucky's", photo: "$PHOTO" } },
  { id: "sum", what: "Calculation: a sum worked out a line at a time, the result landing", g: { kind: "sum", place: "side", seconds: 2.4, label: "One month, sample figures", lines: [{ value: "$2,000", what: "rent" }, { op: "+", value: "$400", what: "utilities" }, { op: "+", value: "$300", what: "insurance" }], result: { value: "$2,700", what: "a month" } } },
  { id: "dollar", what: "Dollar split: a bill sliced into where it goes, one part lifting out", g: { kind: "dollar", place: "full", seconds: 2.4, label: "Where each dollar goes, sample figures", parts: [{ name: "Wages", share: 42 }, { name: "Goods", share: 31 }, { name: "Rent", share: 12 }, { name: "Other", share: 7 }, { name: "Profit", share: 8 }], note: "Profit: 8 cents of every dollar" } },
  { id: "price", what: "Price tag: it swings in and the price ticks up (red) or down (green)", g: { kind: "price", place: "corner", from: "$3.49", value: "$5.69", label: "A gallon of gas", note: "Sample figures" } },
  { id: "arrow", what: "Arrow: a big stock-chart arrow drawing itself up or down, the change landing at its head", g: { kind: "arrow", place: "over", direction: "down", value: "-62%", label: "Mall visits since 2019", note: "Sample figures" } },
  { id: "counter-then", what: "Counter, then and now: an old sum, then the same in today's dollars", g: { kind: "counter", place: "side", value: "$4,000", then: "≈ $98,000 TODAY", label: "A sum from 1870", note: "Sample figures" } },
  { id: "streams", what: "Money streams: one sum splitting into streams, each as thick as its share", g: { kind: "streams", place: "full", seconds: 2.2, value: "$10M", label: "Where a tax break went", note: "Sample figures", items: [{ name: "The company", value: "$6.1M", key: true }, { name: "Road work", value: "$2.2M" }, { name: "Schools", value: "$1.1M" }, { name: "Fees", value: "$0.6M" }] } },
  { id: "redact", what: "Redaction reveal: the black bar slides off a document's hidden words", g: { kind: "redact", place: "full", seconds: 2.2, label: "What the filing kept quiet", source: "Sample filing, made up", text: "Under the agreement, the company expects the campus to draw [[about 300 megawatts]] from the grid once it is built out, a figure it asked the state to keep confidential." } },
  { id: "web", what: "Ownership web: a chain of names, the line drawing to the real owner", g: { kind: "web", place: "full", seconds: 2.4, label: "Who bought the land, sample names", items: [{ name: "Project Falcon LLC", role: "Bought the land", link: "owned by" }, { name: "A Delaware holding company", role: "Registered 2023", link: "owned by" }, { name: "The real buyer", role: "Named in 2024", key: true }] } },
  { id: "web-hub", what: "Ownership web, hub: one owner in the middle, the companies around it", g: { kind: "web", place: "side", shape: "hub", seconds: 2.2, label: "One owner, four shells", items: [{ name: "Parent company", role: "Sample names", key: true }, { name: "Shell company A" }, { name: "Shell company B" }, { name: "Shell company C" }, { name: "Shell company D" }] } },
  { id: "gauge", what: "Gauge: a needle swinging to the level, a red mark at the limit", g: { kind: "gauge", place: "corner", value: "68 MW", of: 100, limit: 50, limitLabel: "Permit cap", label: "Power the campus draws", note: "Sample figures" } },
  { id: "checklist", what: "Checklist: promises ticked as kept or crossed as broken", g: { kind: "checklist", place: "side", label: "The 2009 agreement", seconds: 2.4, items: [{ text: "No likelihood of confusion", kept: true }, { text: "Either may expand anywhere", kept: true }, { text: "2017: Buc-ee's sues anyway", kept: false }] } },
];

// The places a graphic can go: its stills show it in the three it isn't playing in.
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
<header><h1>Graphics library: ${rows.length} to choose from</h1><p>Each plays over a real photo in its usual place (left), with stills of it in the corner, as a side panel and full screen. Look: ${esc(look)}. Photo: ${esc(photo ?? "none")}. Figures marked "sample" are made up; the rest are from a published video. Say which to keep, change or drop by name.</p></header>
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
  console.log(`Graphics library: ${samples.length} graphics in the ${lookId} look. Bundling...`);
  const serveUrl = await bundle({ entryPoint: ENTRY, publicDir: pub });
  const look = lookProp(loadLook(lookId));
  const rows = [];
  try {
    for (const s of samples) {
      const frames = Math.round(SECONDS * FPS);
      const g = { ...s.g, at: 0, until: frames - 2, ...(s.g.photo === "$PHOTO" ? { photo: photoName } : {}) };
      const props = { g, photo: photoName, frames, look };
      const composition = await selectComposition({ serveUrl, id: "Graphic", inputProps: props });
      await renderMedia({ composition, serveUrl, codec: "h264", inputProps: props, outputLocation: join(OUT, `${s.id}.mp4`), scale: 0.5, crf: 23, muted: true });
      const stills = [];
      const places = s.g.kind === "stamp" ? ["over", "full"] : s.g.place === "over" ? ["corner", "side", "full"] : PLACES.filter((p) => p !== s.g.place).slice(0, 3);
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
