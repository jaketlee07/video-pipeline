// Draws a Short's own drawings: shorts/<name>/drawn.jsx, made of the drawn scenes'
// figures (remotion/graphics/figures.jsx), to drawn/<id>.jpg at 2160 × 3840, each
// recorded in the video's photos/library.json as our own, so the Short can use it. Free.
//
//   npm run short:draw -- <slug> <name>
//
// drawn.jsx's default export is an object: { id: <g>…</g> }, each in a 1080 × 1920
// frame. Keep what matters between 500 and 1070 down: the captions sit below.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureBrowser } from "@remotion/renderer";
import { build } from "esbuild";
import { chromium } from "playwright";
import { keepEarlier } from "./paths.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** The library's records with this Short's drawings put in, replacing its earlier ones. */
export function withDrawings(library, { name, ids, folder }) {
  const mine = `short-${name}-`;
  const files = new Set(ids.map((id) => `${folder}/${id}.jpg`));
  return [
    ...library.filter((r) => !r.id?.startsWith(mine) && !files.has(r.file)),
    ...ids.map((id) => ({ id: `${mine}${id}`, kind: "drawing", shows: `Our own drawing: ${id}`, source: "Everyday Case Study", author: "Everyday Case Study", license: null, credit: "Illustration", file: `${folder}/${id}.jpg`, width: 2160, height: 3840 })),
  ];
}

const page = (file) => `
import { createRoot } from "react-dom/client";
import { colors } from ${JSON.stringify(join(ROOT, "remotion/theme.js"))};
import drawings from ${JSON.stringify(file)};
createRoot(document.getElementById("r")).render(Object.entries(drawings).map(([id, drawing]) => (
  <svg key={id} id={id} width={1080} height={1920} viewBox="0 0 1080 1920" style={{ display: "block", background: colors.background }}>
    <defs><pattern id={"grid-" + id} width={60} height={60} patternUnits="userSpaceOnUse"><path d="M60 0H0V60" fill="none" stroke={colors.line} strokeWidth={1.5} opacity={0.35} /></pattern></defs>
    <rect width={1080} height={1920} fill={"url(#grid-" + id + ")"} />
    {drawing}
  </svg>
)));`;

async function main() {
  const [slug, name] = process.argv.slice(2);
  const media = join(ROOT, "media", slug ?? "");
  const dir = join(media, "shorts", name ?? "");
  const source = join(dir, "drawn.jsx");
  if (!slug || !name || !existsSync(source)) throw new Error("npm run short:draw -- <slug> <name>, with the drawings in media/<slug>/shorts/<name>/drawn.jsx");
  const work = mkdtempSync(join(tmpdir(), "short-draw-"));
  try {
    await build({ stdin: { contents: page(source), resolveDir: ROOT, loader: "jsx" }, bundle: true, jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "process.env.NODE_ENV": '"production"' }, outfile: join(work, "page.js"), logLevel: "error" });
    writeFileSync(join(work, "page.html"), '<meta charset="utf8"><body style="margin:0"><div id="r"></div><script src="page.js"></script>');
    const { path: executablePath } = await ensureBrowser();
    const browser = await chromium.launch({ executablePath, timeout: 20_000 });
    let ids;
    try {
      const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 2 });
      const failed = [];
      tab.on("pageerror", (e) => failed.push(e.message));
      await tab.goto(`file://${join(work, "page.html")}`);
      await tab.waitForSelector("svg[id]", { timeout: 10_000 }).catch(() => {
        throw new Error(`drawn.jsx didn't draw: ${failed[0] ?? "it exports no drawings"}`);
      });
      // The fonts come from Google, as they do in a render.
      await tab.waitForLoadState("networkidle", { timeout: 15_000 });
      await tab.evaluate(() => document.fonts.ready);
      ids = await tab.$$eval("svg[id]", (all) => all.map((x) => x.id));
      for (const id of ids) await tab.locator(`[id="${id}"]`).screenshot({ path: join(work, `${id}.jpg`), type: "jpeg", quality: 93 });
    } finally {
      await browser.close();
    }
    const out = join(dir, "drawn");
    mkdirSync(out, { recursive: true });
    for (const id of ids) copyFileSync(join(work, `${id}.jpg`), join(out, `${id}.jpg`));
    const path = join(media, "photos", "library.json");
    const library = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : [];
    keepEarlier(path);
    mkdirSync(join(media, "photos"), { recursive: true });
    writeFileSync(path, `${JSON.stringify(withDrawings(library, { name, ids, folder: relative(media, out) }), null, 1)}\n`);
    console.log(`${ids.length} drawings: ${ids.join(", ")}\n  media/${slug}/shorts/${name}/drawn/`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
