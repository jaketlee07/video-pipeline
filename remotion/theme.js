// The look: the ground's tint and texture, the second colour, how pictures,
// labels, tags and a few layouts are set. The values below are the channel's
// standing look ("desk", looks/desk.json). A video can wear another look from
// looks/ (picked by its direction; src/looks.mjs), which src/render.mjs passes in
// as the `look` prop. It's read here, once, as the bundle loads, so every scene
// follows it without being told; a composition given no look (thumbnails,
// Shorts, channel art) keeps the standing one.
//
// The brand (brand.json) comes last, so no look can change it: the type, the
// capitals, the light text on a dark ground, the amber.
import { getInputProps } from "remotion";
import brand from "../brand.json";
import { loadFont as loadBarlowCondensed } from "@remotion/google-fonts/BarlowCondensed";
import { loadFont as loadIBMPlexMono } from "@remotion/google-fonts/IBMPlexMono";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadSourceSerif } from "@remotion/google-fonts/SourceSerif4";

function lookProp() {
  try {
    return (typeof window === "undefined" ? null : getInputProps()?.look) ?? null;
  } catch {
    return null;
  }
}
export const look = lookProp() ?? { id: "desk" };

// The brand's fonts, with the weights loaded for each.
const FONTS = {
  "Barlow Condensed": [loadBarlowCondensed, ["600", "800"]],
  Inter: [loadInter, ["500", "600", "700"]],
  "Source Serif 4": [loadSourceSerif, ["400", "600", "700"]],
  "IBM Plex Mono": [loadIBMPlexMono, ["500", "600", "700"]],
};
const loaded = {};
const family = (name) => {
  const [load, weights] = FONTS[name] ?? FONTS.Inter;
  loaded[name] ??= load("normal", { weights, subsets: ["latin"] }).fontFamily;
  return loaded[name];
};
const fontNames = {
  // Headlines and labels.
  display: "Barlow Condensed",
  // Captions, labels and quotes.
  body: "Inter",
  // The text of documents shown on screen, and their source links.
  serif: "Source Serif 4",
  mono: "IBM Plex Mono",
  // The brand's, in every look; `figure` is big numbers, tags, chart values, amounts.
  ...brand.fonts,
};
// The brand itself, for what's drawn only from it (the name tab, NameTab.jsx).
export { brand };

export const fonts = Object.fromEntries(Object.entries(fontNames).map(([role, name]) => [role, family(name)]));

export const colors = {
  background: "#0E1420",
  panel: "#18223A",
  land: "#1A2438",
  landHighlight: "#2A3B62",
  line: "#33415E",
  // Text on the look's background (charts, diagrams, maps, title cards).
  text: "#F3EFE6",
  muted: "#97A3B6",
  // Text over photos and footage, light in every look, and the dark behind it.
  overlay: "#F3EFE6",
  overlayMuted: "#97A3B6",
  shade: "#0E1420",
  // Amber, the brand's (brand.json): pen marks, number tags, what answers the question.
  accent: brand.colors.accent,
  // Amber words on paper (a rubber stamp): darker, so they can be read there.
  accentOnPaper: brand.colors.accentOnPaper,
  accent2: "#4FC1B0",
  // Flows that stop or are blocked.
  danger: "#E5604D",
  // Documents: off-white paper, dark ink, and a highlighter.
  paper: "#F4F0E6",
  ink: "#1B2233",
  inkMuted: "#5E6678",
  marker: brand.colors.marker,
  // The glow behind a document, and a map's county, state and national borders.
  glow: "#1E2A40",
  mapCounty: "#3E4F74",
  mapState: "#5A6B8F",
  mapNation: "#6B7DA3",
  ...look.colors,
  ...brand.colors,
};

export const lookStyle = {
  // Headlines and labels in capitals: the brand's.
  caps: brand.caps === false ? "none" : "uppercase",
  // How a label (what a shot shows, a place's name) is set: "bar" (an accent bar
  // beside big type), "box" (type in an outlined box), "typed" (a typed paper
  // strip) or "survey" (an outlined box with its coordinates, the frame's corners ticked).
  label: look.label ?? "bar",
  // How a number said over a shot comes up: "big" (large accent type), "box"
  // (type on an accent block), "stamp" (a rubber stamp) or "receipt" (the total
  // on a till receipt, what it's for as the line above).
  tag: look.tag ?? "big",
  // The texture of the plain ground behind graphics: "dots" (a drifting dot grid),
  // "grid" (graph paper), "ruled" (ledger lines with a margin), "grain" (a fine
  // paper grain) or "plain".
  ground: look.ground ?? "dots",
  // Layouts: `photo` "full" (the photo fills the frame) or "print" (a print laid on
  // the photo's own blurred copy); `number` "center" (big, centred, label under),
  // "receipt" (the total on a receipt) or "split" (big on the left, label beside).
  layouts: { photo: "full", number: "center", ...look.layouts },
};

// A look's grade on photos and footage (a CSS filter), added to a picture's own
// filter. Meeting clips are graded only if the look says so.
export const graded = (filter, { clip = false } = {}) => {
  const grade = clip && !look.gradeClips ? null : look.grade;
  if (!grade) return filter;
  return filter ? `${filter} ${grade}` : grade;
};

// Kept clear at the bottom of the frame, where YouTube's player controls and
// closed captions sit (screen.js, which Node reads too).
export { BOTTOM_SPACE } from "./screen.js";
