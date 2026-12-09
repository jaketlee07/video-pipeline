// A Sanborn map (Sanborn.jsx): the block the story is about as a fire insurance
// map drew it, building by building, what each was and what it was made of, in
// the year the story looks back to. The Library of Congress holds about 35,000
// of these atlases (1867 to the 1960s), in the public domain; its credit line is
// "Library of Congress, Geography and Map Division, Sanborn Maps Collection".
//
// The atlases aren't mapped to coordinates, so the sheet is found the way a person
// would: Claude reads the atlas's index (sheet 0, the town's streets with each
// sheet's number on its blocks) for the sheet that shows the spot, then finds the
// spot on that sheet. Two Claude calls with images, a few cents each.
//
// Writes media/<slug>/sanborn/scene-<id>/: sheet.jpg and sanborn.json.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask } from "./claude.mjs";
import { AGENT } from "./commons.mjs";
import { trimBorders } from "./loc.mjs";

const SEARCH = "https://www.loc.gov/collections/sanborn-maps/";
const IIIF = "https://tile.loc.gov/image-services/iiif/";
// The sheet as saved: wide enough to push in on a block and stay sharp.
const SHEET_W = 3000;
const CREDIT = "Map: Library of Congress, Geography and Map Division, Sanborn Maps Collection";

const SheetGuess = z.object({
  sheets: z.array(z.number().int()).describe("Up to three sheet numbers that may show the spot, most likely first; empty when the index doesn't show it"),
  why: z.string().describe("Where on the index the spot is, in a few words"),
});
const SpotGuess = z.object({
  found: z.boolean().describe("True only when the spot itself is on this sheet, its street names readable"),
  x: z.number().describe("Where the spot is across the sheet, 0 at the left edge to 1 at the right"),
  y: z.number().describe("Where it is down the sheet, 0 at the top to 1 at the bottom"),
  why: z.string().describe("What on the sheet shows it's the spot (the street names, the building's label)"),
});

async function getJSON(url) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(120000) }).catch((err) => ({ ok: false, status: err.message }));
    if (res.ok) return res.json();
    if (attempt >= 3) throw new Error(`loc.gov answered ${res.status}`);
    await new Promise((r) => setTimeout(r, 10000 * attempt));
  }
}
async function getImage(url) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(120000) }).catch((err) => ({ ok: false, status: err.message }));
    if (res.ok && /^image\//.test(res.headers.get("content-type") ?? "")) return Buffer.from(await res.arrayBuffer());
    if (attempt >= 3) throw new Error(`the Library of Congress image server answered ${res.status}`);
    await new Promise((r) => setTimeout(r, 6000 * attempt));
  }
}

function probe(path) {
  const { width, height } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", path])).streams[0];
  return { width, height };
}

// "…/service/gmd/gmd408m/g4084m/g4084am/g4084am_g065771904/06577_1904-0000.gif"
// → the IIIF id of sheet `n` of that atlas.
const sheetId = (cover, n) =>
  cover
    .replace(/^https:\/\/tile\.loc\.gov\/storage-services\/service\//, "service:")
    .replace(/\.(gif|jpg|jp2|tif)$/i, "")
    .replace(/\//g, ":")
    .replace(/-\d{4}$/, `-${String(n).padStart(4, "0")}`);

/**
 * The atlases of a city, as { year, title, url, cover, sheets }, oldest first.
 * Several volumes of one year are each listed.
 */
export async function sanbornAtlases(city, state) {
  const json = await getJSON(`${SEARCH}?${new URLSearchParams({ q: `${city} ${state}`, fo: "json", c: "100" })}`);
  const town = city.toLowerCase();
  return (json.results ?? [])
    .filter((r) => {
      const t = String(r.title ?? "").toLowerCase();
      return t.includes(`from ${town},`) && t.includes(state.toLowerCase()) && r.resources?.[0]?.image && (r.resources[0].files ?? 0) > 1;
    })
    .map((r) => ({ year: Number(String(r.date).slice(0, 4)), title: r.title, url: r.url, cover: r.resources[0].image, sheets: r.resources[0].files - 1 }))
    .filter((a) => a.year)
    .sort((a, b) => a.year - b.year);
}

/**
 * The Sanborn map for a map scene with `style: "sanborn"`: the atlas of `title`
 * (the city) in `state` nearest `years[0]`, the sheet that shows `spot`, and
 * where the spot is on it. Returns the map for Sanborn.jsx, or null.
 */
export async function sanbornMap(spec, dir) {
  const city = String(spec.title ?? "").replace(/,.*$/, "").trim();
  const year = spec.years?.[0] ?? null;
  if (!city || !spec.state || !spec.spot) return null;
  const rel = `sanborn/scene-${spec.scene}`;
  const out = join(dir, rel);
  const key = JSON.stringify([city, spec.state, year, spec.spot]);
  const savedPath = join(out, "sanborn.json");
  const saved = existsSync(savedPath) ? JSON.parse(readFileSync(savedPath, "utf8")) : null;
  if (saved?.key === key && existsSync(join(out, "sheet.jpg"))) return saved.map;

  const atlases = await sanbornAtlases(city, spec.state);
  if (!atlases.length) {
    console.log(`  Sanborn map for scene ${spec.scene}: the Library of Congress has no atlas of ${city}, ${spec.state} online.`);
    return null;
  }
  // The nearest year, then the volume most likely to hold downtown (the first).
  const ranked = [...atlases].sort((a, b) => (year == null ? a.year - b.year : Math.abs(a.year - year) - Math.abs(b.year - year)));
  const nearest = ranked.filter((a) => a.year === ranked[0].year);
  console.log(`  Sanborn map for scene ${spec.scene}: the ${nearest[0].year} atlas of ${city} (${nearest.length > 1 ? `${nearest.length} volumes` : `${nearest[0].sheets} sheets`}); finding ${spec.spot}...`);
  for (const atlas of nearest) {
    // The index in four quarters, large enough to read street names.
    const index = sheetId(atlas.cover, 0);
    const quarters = await Promise.all(["0,0,52,52", "48,0,52,52", "0,48,52,52", "48,48,52,52"].map((r) => getImage(`${IIIF}${index}/pct:${r}/1500,/0/default.jpg`)));
    const look = [
      { type: "text", text: `These are the four quarters (top left, top right, bottom left, bottom right, overlapping a little) of the index sheet of the ${atlas.year} Sanborn fire insurance atlas of ${city}, ${spec.state}. The index shows the town's streets; the large numbers on the coloured blocks are the numbers of the sheets that show those blocks in detail (sheets 1 to ${atlas.sheets}).` },
      ...quarters.map((b) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b.toString("base64") } })),
      { type: "text", text: `Which sheet shows ${spec.spot}? Read the street names to find it. Give up to three sheet numbers, most likely first, or none if this index doesn't cover it.` },
    ];
    const guess = SheetGuess.parse(JSON.parse(await ask({ label: "sanborn index", effort: "medium", maxTokens: 4000, system: "You read old maps carefully.", user: look, format: betaZodOutputFormat(SheetGuess) })));
    for (const n of guess.sheets.filter((n) => n >= 1 && n <= atlas.sheets).slice(0, 3)) {
      const id = sheetId(atlas.cover, n);
      const sheet = await getImage(`${IIIF}${id}/full/1800,/0/default.jpg`);
      const check = [
        { type: "text", text: `Sheet ${n} of the ${atlas.year} Sanborn fire insurance atlas of ${city}, ${spec.state}.` },
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: sheet.toString("base64") } },
        { type: "text", text: `Is ${spec.spot} on this sheet? If it is, where: x across and y down, each from 0 to 1. Read the street names; only say found when they match.` },
      ];
      const spot = SpotGuess.parse(JSON.parse(await ask({ label: "sanborn sheet", effort: "medium", maxTokens: 4000, system: "You read old maps carefully.", user: check, format: betaZodOutputFormat(SpotGuess) })));
      if (!spot.found) continue;
      mkdirSync(out, { recursive: true });
      const big = await getImage(`${IIIF}${id}/full/${SHEET_W},/0/default.jpg`);
      writeFileSync(join(out, "sheet.jpg"), big);
      // The scanner's dark bed and the book's gutter go; the spot moves with the crop.
      const size = probe(join(out, "sheet.jpg"));
      const trim = trimBorders(join(out, "sheet.jpg"), { light: false });
      const box = trim?.box ?? { x: 0, y: 0, ...size, of: size };
      const at = {
        x: (spot.x * box.of.width - box.x) / box.width,
        y: (spot.y * box.of.height - box.y) / box.height,
      };
      const map = {
        style: "sanborn",
        title: spec.spot,
        city,
        year: atlas.year,
        sheet: `${rel}/sheet.jpg`,
        aspect: Math.round((box.height / box.width) * 1e4) / 1e4,
        spot: { x: Math.min(0.97, Math.max(0.03, at.x)), y: Math.min(0.97, Math.max(0.03, at.y)) },
        pageURL: atlas.url,
        credit: CREDIT,
      };
      writeFileSync(savedPath, `${JSON.stringify({ key, sheetNumber: n, why: spot.why, map }, null, 2)}\n`);
      console.log(`  Sanborn map for scene ${spec.scene}: sheet ${n} (${spot.why}).`);
      return map;
    }
  }
  console.log(`  Sanborn map for scene ${spec.scene}: couldn't find ${spec.spot} in the ${nearest[0].year} atlas.`);
  return null;
}
