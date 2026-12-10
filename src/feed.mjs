// The mock feed: each of a video's title-and-thumbnail pairs placed among real
// videos from channels like ours, as a viewer scrolling a home feed would see it,
// to judge whether ours stands out and reads at small size. Plain code, no Claude:
// the publish skill (or the youtube-reviewer agent) looks at the pictures.
//
//   npm run feed -- "<title words>"
//
// Needs the package (npm run package: package.json and thumbnail-N.jpg) and a
// competitor snapshot (npm run competitors) for the other videos and their
// thumbnails. For each A/B pair in package.json `tests` (or just title 1 with
// thumbnail 1), writes package/feed/pair-N-desktop.png (a four-across grid, light)
// and pair-N-phone.png (one column at 390 px, light and dark side by side). The
// cards are generic, with no platform logo: only the picture, length, title,
// channel and age, the way a feed shows them.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { channel } from "./channel.mjs";
import { competitorSnapshots, THUMBS_DIR } from "./competitors.mjs";
import { allVideos } from "./notion.mjs";

const MEDIA = fileURLToPath(new URL("../media/", import.meta.url));
const OTHERS = 11; // other videos in the feed
const OURS_DESKTOP = 2; // our card's place in the grid (third in the first row)
const OURS_PHONE = 1; // second card on the phone
const DAY_MS = 24 * 60 * 60 * 1000;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const compact = (n) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const length = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}` : `${Math.floor(s / 60)}`) + `:${String(Math.round(s % 60)).padStart(2, "0")}`;
function ago(iso) {
  const d = (Date.now() - Date.parse(iso)) / DAY_MS;
  if (d < 1) return `${Math.max(1, Math.round(d * 24))} hours ago`;
  if (d < 14) return `${Math.round(d)} day${Math.round(d) === 1 ? "" : "s"} ago`;
  if (d < 60) return `${Math.round(d / 7)} weeks ago`;
  return `${Math.round(d / 30)} months ago`;
}
// A steady colour per channel for its round avatar.
const hue = (name) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

// Other videos: the hits and each channel's latest uploads from the latest
// competitor snapshot that have a saved thumbnail, mixed so no channel sits twice
// in a row, in the same order every run.
function others() {
  const snap = competitorSnapshots().at(-1);
  if (!snap) throw new Error("No competitor snapshot yet. Run npm run competitors first.");
  const all = snap.data.channels.flatMap((c) => c.recent);
  const latest = new Set(snap.data.channels.flatMap((c) => c.latest));
  const pool = [...snap.data.hits, ...all.filter((v) => latest.has(v.id))].filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i && existsSync(join(THUMBS_DIR, `${v.id}.jpg`)));
  const picked = [];
  const used = new Map();
  for (const v of pool) {
    if ((used.get(v.channel) ?? 0) >= 2) continue;
    used.set(v.channel, (used.get(v.channel) ?? 0) + 1);
    picked.push(v);
    if (picked.length === OTHERS) break;
  }
  // Spread the channels out.
  const out = [];
  while (picked.length) {
    const i = picked.findIndex((v) => v.channel !== out.at(-1)?.channel);
    out.push(...picked.splice(i < 0 ? 0 : i, 1));
  }
  return out.map((v) => ({ image: pathToFileURL(join(THUMBS_DIR, `${v.id}.jpg`)).href, title: v.title, channel: v.channel, meta: `${compact(v.views)} views · ${ago(v.published)}`, length: length(v.seconds) }));
}

const card = (c, ours) => `
  <div class="card${ours ? " ours" : ""}">
    <div class="thumb"><img src="${c.image}" alt=""><span class="len">${c.length}</span></div>
    <div class="info">
      <div class="avatar" style="background:hsl(${hue(c.channel)} 45% 45%)">${esc(c.channel[0])}</div>
      <div class="text"><div class="title">${esc(c.title)}</div><div class="meta">${esc(c.channel)}</div><div class="meta">${esc(c.meta)}</div></div>
    </div>
  </div>`;

const page = (cards, { width, columns, theme }) => `<!doctype html><html><head><meta charset="utf-8"><style>
  :root { --bg: ${theme === "dark" ? "#0f0f0f" : "#ffffff"}; --fg: ${theme === "dark" ? "#f1f1f1" : "#0f0f0f"}; --muted: ${theme === "dark" ? "#aaaaaa" : "#606060"}; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--fg); font-family: Roboto, -apple-system, "Helvetica Neue", Arial, sans-serif; width: ${width}px; }
  .grid { display: grid; grid-template-columns: repeat(${columns}, 1fr); gap: ${columns > 1 ? "40px 16px" : "0"}; padding: ${columns > 1 ? "24px" : "0"}; }
  .card { display: flex; flex-direction: column; gap: 12px; ${columns > 1 ? "" : "padding-bottom: 20px;"} }
  .thumb { position: relative; aspect-ratio: 16 / 9; overflow: hidden; border-radius: ${columns > 1 ? "12px" : "0"}; background: #222; }
  .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .len { position: absolute; right: 6px; bottom: 6px; background: rgba(0,0,0,.8); color: #fff; font-size: 12px; font-weight: 500; padding: 1px 4px; border-radius: 4px; }
  .info { display: flex; gap: 12px; ${columns > 1 ? "" : "padding: 0 12px;"} }
  .avatar { flex: 0 0 36px; height: 36px; border-radius: 50%; color: #fff; display: grid; place-items: center; font-weight: 600; font-size: 15px; }
  .text { min-width: 0; }
  .title { font-size: ${columns > 1 ? "16px" : "15px"}; line-height: 1.4; font-weight: 500; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-bottom: 4px; }
  .meta { font-size: ${columns > 1 ? "14px" : "12px"}; color: var(--muted); line-height: 1.5; }
</style></head><body><div class="grid">${cards.join("")}</div></body></html>`;

// The rendered video's length, as the feed shows it, or null before a render.
function duration(path) {
  try {
    return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], { stdio: ["ignore", "pipe", "ignore"] }).toString()) || null;
  } catch {
    return null;
  }
}

async function shoot(browser, html, path, width) {
  const tmp = path.replace(/\.png$/, ".html");
  writeFileSync(tmp, html);
  const p = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 2 });
  try {
    await p.goto(pathToFileURL(tmp).href);
    await p.waitForLoadState("networkidle");
    await p.screenshot({ path, fullPage: true });
  } finally {
    await p.close();
    rmSync(tmp, { force: true });
  }
}

async function main() {
  const query = process.argv.slice(2).filter((a) => !a.startsWith("--")).join(" ").toLowerCase();
  if (!query) throw new Error('Name the video: npm run feed -- "<title words>"');
  const words = query.split(/\s+/);
  const matches = (await allVideos()).filter((v) => v.status !== "Idea" && words.every((w) => v.title.toLowerCase().includes(w) || v.slug.includes(w)));
  if (matches.length !== 1) throw new Error(matches.length ? `${matches.length} videos match "${query}".` : `No video matches "${query}".`);
  const video = matches[0];
  const pkg = join(MEDIA, video.slug, "package");
  if (!existsSync(join(pkg, "package.json"))) throw new Error(`No package yet for "${video.title}". Run npm run package first.`);
  const plan = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  const seconds = duration(join(MEDIA, video.slug, "render", `${video.slug}.mp4`));
  const pairs = plan.tests?.length ? plan.tests : [{ title: 1, thumbnail: 1 }];
  const feed = others();
  const out = join(pkg, "feed");
  mkdirSync(out, { recursive: true });

  const browser = await chromium.launch();
  try {
    for (const [i, pair] of pairs.entries()) {
      const image = join(pkg, `thumbnail-${pair.thumbnail}.jpg`);
      if (!existsSync(image)) throw new Error(`No thumbnail-${pair.thumbnail}.jpg in the package.`);
      const ours = { image: pathToFileURL(image).href, title: plan.titles[pair.title - 1].title, channel: channel().name, meta: "New", length: seconds ? length(seconds) : "" };
      const desktop = [...feed.slice(0, OURS_DESKTOP).map((c) => card(c)), card(ours, true), ...feed.slice(OURS_DESKTOP).map((c) => card(c))];
      const phone = [...feed.slice(0, OURS_PHONE).map((c) => card(c)), card(ours, true), ...feed.slice(OURS_PHONE, 5).map((c) => card(c))];
      await shoot(browser, page(desktop, { width: 1280, columns: 4, theme: "light" }), join(out, `pair-${i + 1}-desktop.png`), 1280);
      await shoot(browser, page(phone, { width: 390, columns: 1, theme: "light" }), join(out, `pair-${i + 1}-phone-light.png`), 390);
      await shoot(browser, page(phone, { width: 390, columns: 1, theme: "dark" }), join(out, `pair-${i + 1}-phone-dark.png`), 390);
      console.log(`  Pair ${i + 1}: "${ours.title}" with thumbnail ${pair.thumbnail}`);
    }
  } finally {
    await browser.close();
  }
  console.log(`\nMock feeds in media/${video.slug}/package/feed/: ours is third in the first row on desktop, and second on the phone.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
