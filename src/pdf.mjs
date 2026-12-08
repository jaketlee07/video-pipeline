// PDF sources (a study, a report, a budget) as they'd look in a browser's PDF
// viewer: the first page and, when the quote is further in, the page it's on,
// with the quoted words highlighted (or, with no quote, the title underlined).
// Like a web page, it's shown only when the words are really in it, found from
// the PDF's own text and where each word sits on its page. Needs poppler
// (`brew install poppler`) for pdftotext and pdftoppm.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AGENT } from "./commons.mjs";

// The picture is a browser window's width, with the pages a little narrower.
const WIDTH = 1440;
const PAGE_WIDTH = 1240;
const GAP = 32;
// The gap where pages are skipped, marked like a cut in a web page.
const CUT = 56;
// A PDF viewer's backdrop.
export const PDF_CANVAS = "#525659";
const MAX_PAGES = 600;
const MAX_BYTES = 80e6;

const ALNUM = /[\p{L}\p{N}]/u;
const lower = (c) => (c.toLowerCase().length === 1 ? c.toLowerCase() : c);
// Letters and digits only, the same way the text is indexed ("ﬁ" counts as "fi").
const letters = (text) => [...text.normalize("NFKC")].filter((c) => ALNUM.test(c)).map(lower).join("");
const decode = (text) => text.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" })[e]);

// The PDF at `url`, or null if it doesn't answer with one.
async function download(url) {
  const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(120000) }).catch(() => null);
  if (!res?.ok || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
  const data = Buffer.from(await res.arrayBuffer());
  return data.subarray(0, 5).toString("latin1") === "%PDF-" ? data : null;
}

// Every word on every page, with its box in points from the page's top left.
function pagesOf(file) {
  const xml = execFileSync("pdftotext", ["-bbox", "-l", String(MAX_PAGES), file, "-"], { encoding: "utf8", maxBuffer: 1 << 30, timeout: 120000, stdio: ["ignore", "pipe", "ignore"] });
  return [...xml.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)].map(([, width, height, body]) => ({
    width: Number(width),
    height: Number(height),
    words: [...body.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map(([, x0, y0, x1, y1, text]) => ({
      x0: Number(x0),
      y0: Number(y0),
      x1: Number(x1),
      y1: Number(y1),
      text: decode(text),
    })),
  }));
}

// The text as one run of letters and digits, with the page and word each comes
// from and whether it starts a word, so words can be found however they're
// punctuated, hyphenated or broken across lines.
function indexOf(pages) {
  let stream = "";
  const at = [];
  const starts = [];
  pages.forEach((page, p) =>
    page.words.forEach((word, w) => {
      let previous = false;
      for (const c of word.text.normalize("NFKC")) {
        if (!ALNUM.test(c)) {
          previous = false;
          continue;
        }
        stream += lower(c);
        at.push([p, w]);
        starts.push(!previous);
        previous = true;
      }
    }),
  );
  return { stream, at, starts };
}

// Where words are in the text, at word boundaries: { s, e, words: [[page, word]] },
// or null. `near` keeps to the stretch around an earlier find; `page` to one page.
function find(index, text, { near = null, page = null } = {}) {
  const needle = letters(text);
  if (needle.length < 2) return null;
  for (let s = index.stream.indexOf(needle); s !== -1; s = index.stream.indexOf(needle, s + 1)) {
    const e = s + needle.length;
    if (!index.starts[s] || (e < index.stream.length && !index.starts[e])) continue;
    if (near && (s < near.s - 400 || e > near.e + 400)) continue;
    if (page !== null && index.at[s][0] !== page) continue;
    const words = [...new Map(index.at.slice(s, e).map(([p, w]) => [`${p}:${w}`, [p, w]])).values()];
    return { s, e, words };
  }
  return null;
}

// The title on the first page: the brief's name for the source, or the longest
// run of its words (at least three) that's there, preferring one with a number in
// it ("Working Paper 30077" over "NBER Working Paper").
function titleOn(index, heading) {
  const words = heading
    .replace(/\([^)]*\)/g, " ")
    .split(/\s+/)
    .filter((w) => letters(w));
  for (let n = words.length; n >= Math.min(3, words.length) && n > 0; n--) {
    const found = [];
    for (let i = 0; i + n <= words.length; i++) {
      const phrase = words.slice(i, i + n).join(" ");
      const hit = find(index, phrase, { page: 0 });
      if (hit) found.push({ hit, numbered: /\d/.test(phrase) });
    }
    if (found.length) return (found.find((f) => f.numbered) ?? found[0]).hit;
  }
  return null;
}

// The lines some words sit on, in points: { page, x0, y0, x1, y1 }.
function linesOf(pages, words) {
  const lines = [];
  for (const [p, w] of words) {
    const word = pages[p].words[w];
    const middle = (word.y0 + word.y1) / 2;
    const line = lines.find((l) => l.page === p && Math.abs((l.y0 + l.y1) / 2 - middle) < Math.min(l.y1 - l.y0, word.y1 - word.y0) / 2);
    if (!line) {
      lines.push({ page: p, x0: word.x0, y0: word.y0, x1: word.x1, y1: word.y1 });
      continue;
    }
    Object.assign(line, { x0: Math.min(line.x0, word.x0), y0: Math.min(line.y0, word.y0), x1: Math.max(line.x1, word.x1), y1: Math.max(line.y1, word.y1) });
  }
  return lines;
}

const union = (rects) => {
  const [x0, y0] = [Math.min(...rects.map((r) => r.x)), Math.min(...rects.map((r) => r.y))];
  const [x1, y1] = [Math.max(...rects.map((r) => r.x + r.width)), Math.max(...rects.map((r) => r.y + r.height))];
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};

// Captures a PDF source to <dir>/footage/<id>-web.jpg, for a document scene (the
// quote highlighted, or the title underlined) or a website scene (a few words
// circled). The live file first; failing that, the Wayback Machine's copies from
// `archived()`. Returns { pick } or { error }, like a captured web page.
export async function capturePDF(context, { id, url, quote, highlight, heading, article = false }, fragments, archived, dir) {
  let data = await download(url);
  let copy = null;
  if (!data) {
    for (const c of await archived().catch(() => [])) {
      if ((data = await download(c.url.replace(/\/web\/(\d+)if_\//, "/web/$1id_/")))) {
        copy = c;
        break;
      }
    }
  }
  if (!data) return { error: "the PDF didn't download" };
  const tmp = mkdtempSync(join(tmpdir(), "pdf-"));
  try {
    const file = join(tmp, "source.pdf");
    writeFileSync(file, data);
    const pages = pagesOf(file);
    const index = indexOf(pages);
    if (!pages.length) return { error: "the PDF has no pages" };
    if (!index.stream.length) return { error: "the PDF is a scan with no text to find the words in" };

    // What to show: the quote (or the words to circle), else the title.
    let found = null;
    let marked = null;
    if (fragments.length) {
      for (const fragment of fragments) if ((found = find(index, fragment))) break;
      if (!found) return { error: "the quote isn't in the PDF" };
      marked = (highlight && find(index, highlight, { near: found })) || found;
    } else if (highlight) {
      // Words that aren't there just don't get circled.
      found = marked = find(index, highlight);
    } else if (article) {
      found = marked = titleOn(index, heading ?? "");
      if (!found) return { error: "its title isn't on the PDF's first page" };
    }
    const focusLines = found ? linesOf(pages, found.words) : [];
    const markLines = marked ? linesOf(pages, marked.words) : [];
    // The first page, then the pages the words are on.
    const wanted = [...new Set([0, ...focusLines.map((l) => l.page)])].sort((a, b) => a - b).slice(0, 3);

    // Each page rendered at twice its width in the picture, as a screenshot is.
    const shown = [];
    let y = GAP;
    for (const [i, p] of wanted.entries()) {
      if (i > 0) y += p === wanted[i - 1] + 1 ? GAP / 2 : CUT;
      const prefix = join(tmp, `page-${p + 1}`);
      execFileSync("pdftoppm", ["-f", String(p + 1), "-l", String(p + 1), "-png", "-scale-to-x", String(PAGE_WIDTH * 2), "-scale-to-y", "-1", "-singlefile", file, prefix], { timeout: 120000, stdio: "ignore" });
      const png = readFileSync(`${prefix}.png`);
      const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
      // Text positions are only good if the page renders the shape pdftotext measured.
      if (Math.abs(h / w - pages[p].height / pages[p].width) > 0.02) return { error: "the PDF's pages are rotated or cropped, so the words can't be placed" };
      const height = Math.round((PAGE_WIDTH * h) / w);
      shown.push({ page: p, top: y, height, cut: i > 0 && p !== wanted[i - 1] + 1, data: png.toString("base64") });
      y += height;
    }
    const total = y + GAP;
    const left = (WIDTH - PAGE_WIDTH) / 2;
    const place = (l) => {
      const s = shown.find((x) => x.page === l.page);
      const k = PAGE_WIDTH / pages[l.page].width;
      return { x: left + l.x0 * k - 2, y: s.top + l.y0 * k - 1, width: (l.x1 - l.x0) * k + 4, height: (l.y1 - l.y0) * k + 2 };
    };
    const focus = focusLines.length ? union(focusLines.map(place)) : null;
    // A line whose box reaches down over the next one (big title type, measured
    // with its full descent) would be underlined through that line's words, so
    // it's left unmarked: on Chicago's budget forecast cover, a stroke ran through
    // "BUDGET FORECAST" under "CITY OF CHICAGO > 2027".
    const placed = markLines.map(place);
    const crosses = (a, b) => a !== b && a.x < b.x + b.width && b.x < a.x + a.width && a.y + a.height > b.y + 2 && a.y + a.height < b.y + b.height - 2;
    const marks = placed.filter((a) => !placed.some((b) => crosses(a, b)));

    const dot = `<i style="width:9px;height:9px;border-radius:5px;background:#9AA0A6;display:block"></i>`;
    const html = shown
      .map(
        (s) =>
          `${s.cut ? `<div style="position:absolute;left:0;width:${WIDTH}px;top:${s.top - CUT}px;height:${CUT}px;display:flex;align-items:center;justify-content:center;gap:14px">${dot}${dot}${dot}</div>` : ""}<img src="data:image/png;base64,${s.data}" style="position:absolute;left:${left}px;top:${s.top}px;width:${PAGE_WIDTH}px;height:${s.height}px;box-shadow:0 2px 10px rgba(0,0,0,0.45)">`,
      )
      .join("");
    const sheet = await context.newPage();
    const picture = `footage/${id}-web.jpg`;
    try {
      await sheet.setContent(`<html style="height:${total}px"><body style="margin:0;height:${total}px;background:${PDF_CANVAS};position:relative">${html}</body></html>`);
      await sheet.waitForFunction(() => [...document.images].every((img) => img.complete));
      await sheet.screenshot({ path: join(dir, picture), type: "jpeg", quality: 88, fullPage: true });
    } finally {
      await sheet.close();
    }
    const info = (() => {
      try {
        return execFileSync("pdfinfo", [file], { encoding: "utf8" });
      } catch {
        return "";
      }
    })();
    return {
      pick: {
        id: `web-${id}`,
        kind: "website",
        source: copy ? "Wayback Machine" : "PDF",
        file: picture,
        url,
        pageURL: copy?.pageURL ?? url,
        archived: copy?.date ?? null,
        title: info.match(/^Title:[ \t]*(\S.*)$/m)?.[1].trim() || null,
        width: WIDTH,
        height: total,
        canvas: PDF_CANVAS,
        pages: wanted.map((p) => p + 1),
        // circle: words on a website; highlight: a quote; underline: a title.
        mark: quote ? "highlight" : highlight ? "circle" : "underline",
        focus,
        marks,
      },
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
