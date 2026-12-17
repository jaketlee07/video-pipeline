// Logos for the named parties in flow diagrams: a company's logo, or an agency's
// or a city's seal, from its Wikidata entry (whose images live on Wikimedia
// Commons, so they're free to use), found from the English Wikipedia title the
// scene plan gives as the party's `brand`. Saved as footage/logo-<item>.png.
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { politeFetch, USER_AGENT } from "./commons.mjs";

// Wikidata properties: logo image, then seal image.
const IMAGES = [
  ["P154", "logo"],
  ["P158", "seal"],
];
const WIDTH = 640;
// A party without a logo is looked up again after this long.
const RECHECK_MS = 30 * 24 * 60 * 60 * 1000;
const SMALL_WORDS = new Set(["of", "the", "and", "for", "in", "on", "at", "a", "an"]);

async function json(url) {
  const res = await politeFetch(url);
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res.json();
}

const plainText = (html = "") => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const wordsOf = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// Whether a Wikidata item is the party on the card: they share a word that
// isn't a small one, or the card says the item's initials ("CDTFA").
function sameParty(labels, name) {
  const ours = new Set(wordsOf(labels.join(" ")).filter((w) => w.length > 2 && !SMALL_WORDS.has(w)));
  const theirs = wordsOf(name).filter((w) => !SMALL_WORDS.has(w));
  const initials = theirs.map((w) => w[0]).join("");
  return theirs.some((w) => ours.has(w)) || (initials.length >= 3 && ours.has(initials));
}

// The image an item has now: the preferred one, else one that hasn't ended.
function current(claims = []) {
  const live = claims.filter((c) => c.rank !== "deprecated" && c.mainsnak?.datavalue && !c.qualifiers?.P582);
  return (live.find((c) => c.rank === "preferred") ?? live[0])?.mainsnak.datavalue.value ?? null;
}

// Whether a logo is mostly light (white lettering), so it needs a dark tile
// rather than a white one: the average brightness of its opaque pixels.
function isLight(path) {
  try {
    const raw = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-vf", "scale=48:48", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 20 });
    let [sum, count] = [0, 0];
    for (let i = 0; i < raw.length; i += 4) {
      if (raw[i + 3] < 128) continue;
      sum += (0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2]) / 255;
      count++;
    }
    return count > 0 && sum / count > 0.82;
  } catch {
    return false;
  }
}

async function lookUp(brand, labels, dir) {
  const wiki = await json(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", prop: "pageprops", ppprop: "wikibase_item", redirects: "1", titles: brand, format: "json", formatversion: "2" })}`);
  const item = wiki.query?.pages?.[0]?.pageprops?.wikibase_item;
  if (!item) return { reason: "no Wikipedia article by that title" };
  const entity = (await json(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids: item, props: "labels|claims", languages: "en", format: "json" })}`)).entities?.[item];
  const name = entity?.labels?.en?.value ?? brand;
  // A card named for its role ("Box office") under a brand ("Ticketmaster") is
  // checked against the brand, when the brand is the article's own title (not a
  // redirect that may have landed on a namesake).
  const exact = !wiki.query?.redirects?.length && !wiki.query?.normalized?.length;
  if (!sameParty(labels, name) && !(exact && sameParty([brand], name))) return { item, name, reason: `"${name}" doesn't look like ${labels[0]}` };
  for (const [property, kind] of IMAGES) {
    const image = current(entity?.claims?.[property]);
    if (!image) continue;
    const data = await json(
      `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", titles: `File:${image}`, prop: "imageinfo", iiprop: "url|size|extmetadata", iiurlwidth: String(WIDTH), iiextmetadatafilter: "LicenseShortName|Artist" })}`,
    );
    const info = data.query?.pages?.[0]?.imageinfo?.[0];
    if (!info) continue;
    const url = info.thumburl ?? info.url;
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) continue;
    const ext = /\.jpe?g(\?|$)/i.test(new URL(url).pathname) ? ".jpg" : ".png";
    const file = `footage/logo-${item}${ext}`;
    writeFileSync(join(dir, file), Buffer.from(await res.arrayBuffer()));
    return {
      item,
      name,
      kind,
      file,
      width: info.thumbwidth ?? info.width,
      height: info.thumbheight ?? info.height,
      light: isLight(join(dir, file)),
      source: "Wikimedia Commons",
      title: image,
      author: plainText(info.extmetadata?.Artist?.value) || "unknown",
      license: info.extmetadata?.LicenseShortName?.value ?? null,
      pageURL: info.descriptionurl,
    };
  }
  return { item, name, reason: "Wikidata has no logo or seal for it" };
}

// The logos for every `brand` in the flow scenes, kept from `previous` (the last
// run's list) when there. Returns [{ brand, file, ... }], file null where there's
// none, with the reason.
export async function prepareLogos(dir, flowScenes, previous = []) {
  const brands = new Map();
  for (const party of flowScenes.flatMap((s) => s.flow?.parties ?? [])) {
    if (!party.brand?.trim()) continue;
    brands.set(party.brand.trim(), [...(brands.get(party.brand.trim()) ?? []), party.label]);
  }
  const logos = [];
  for (const [brand, labels] of brands) {
    const old = previous.find((l) => l.brand === brand);
    // A lookup that failed (a site too busy to answer) isn't a party without a logo:
    // it's asked again on the next run (Frontier's, 2026-12-16).
    const failed = /answered \d+|fetch failed|timeout/i.test(old?.reason ?? "");
    const fresh = old && (old.file ? existsSync(join(dir, old.file)) : !failed && Date.now() - Date.parse(old.checkedAt) < RECHECK_MS);
    if (fresh) {
      logos.push(old);
      continue;
    }
    const found = await lookUp(brand, labels, dir).catch((err) => ({ reason: err.message }));
    logos.push({ brand, file: null, ...found, checkedAt: new Date().toISOString() });
  }
  return logos;
}
