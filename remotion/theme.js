// The look: palette, type, and how pictures, labels and tags are styled. The
// values below are the channel's standing look ("desk", looks/desk.json). A video
// can wear another look from looks/ (picked by its direction; src/looks.mjs),
// which src/render.mjs passes in as the `look` prop. It's read here, once, as the
// bundle loads, so every scene follows it without being told; a composition
// given no look (thumbnails, Shorts, channel art) keeps the standing one.
//
// The brand (brand.json) comes last, so no look can change it: the amber and the
// face numbers are set in.
import { getInputProps } from "remotion";
import brand from "../brand.json";
import { loadFont as loadArchivo } from "@remotion/google-fonts/Archivo";
import { loadFont as loadArchivoBlack } from "@remotion/google-fonts/ArchivoBlack";
import { loadFont as loadBarlowCondensed } from "@remotion/google-fonts/BarlowCondensed";
import { loadFont as loadDMSerifDisplay } from "@remotion/google-fonts/DMSerifDisplay";
import { loadFont as loadIBMPlexMono } from "@remotion/google-fonts/IBMPlexMono";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadSourceSerif } from "@remotion/google-fonts/SourceSerif4";
import { loadFont as loadSpecialElite } from "@remotion/google-fonts/SpecialElite";

function lookProp() {
  try {
    return (typeof window === "undefined" ? null : getInputProps()?.look) ?? null;
  } catch {
    return null;
  }
}
export const look = lookProp() ?? { id: "desk" };

// The fonts a look can use, with the weights loaded for each.
const FONTS = {
  "Barlow Condensed": [loadBarlowCondensed, ["600", "800"]],
  Inter: [loadInter, ["500", "600", "700"]],
  "Source Serif 4": [loadSourceSerif, ["400", "600", "700"]],
  "IBM Plex Mono": [loadIBMPlexMono, ["500", "600", "700"]],
  "DM Serif Display": [loadDMSerifDisplay, ["400"]],
  "Special Elite": [loadSpecialElite, ["400"]],
  Archivo: [loadArchivo, ["500", "700", "800"]],
  "Archivo Black": [loadArchivoBlack, ["400"]],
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
  ...look.fonts,
  // Big numbers, number tags, chart values and amounts: the brand's.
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
  // Amber words on the look's own ground: a darker amber on a light look.
  accentInk: brand.colors.accent,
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
  // Headlines and labels in capitals, or as written.
  caps: look.caps === false ? "none" : "uppercase",
  // How a label (what a shot shows, a place's name) is set: "bar" (an accent bar
  // beside big type), "box" (type in an outlined box) or "typed" (a typed paper strip).
  label: look.label ?? "bar",
  // How a number said over a shot comes up: "big" (large accent type), "box"
  // (type on an accent block) or "stamp" (a rubber stamp).
  tag: look.tag ?? "big",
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
