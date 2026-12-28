// Pieces the library's graphics share: timing, the brand's number and caption
// type, a number that counts up to itself, and a seeded wobble.
import { Easing, interpolate } from "remotion";
import { colors, fonts, lookStyle } from "../theme.js";
import { seedOf } from "../scenes/Scribble.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

// How far through its move a graphic is, 0 to 1: `delay` and `seconds` in seconds
// (the move's own length by default), eased out.
export function progress(move, { delay = 0, seconds = move.seconds, ease = Easing.out(Easing.cubic) } = {}) {
  return interpolate(move.frame, [delay * move.fps, (delay + seconds) * move.fps], [0, 1], { ...clamp, easing: ease });
}

// When a part of a graphic lands: as it's said, when the narration's time for it is known
// (`on`, seconds from when the graphic comes in; src/beats.mjs), or `delay` into the move.
export const landsAt = (part, delay) => (part?.on == null ? delay : Math.max(0, part.on - 0.35));
export const quick = (part, seconds, most = 0.6) => (part?.on == null ? seconds : Math.min(seconds, most));

// How big a graphic draws in each place.
export const scaleOf = (size) => ({ corner: 1, lower: 1.25, side: 1.15, full: 1.75, over: 1.5 })[size] ?? 1;

// The brand's number type: condensed, heavy, amber unless told otherwise.
export function Figure({ children, size = 96, color = colors.accent, style }) {
  return <div style={{ fontFamily: fonts.figure, fontWeight: 800, fontSize: size, lineHeight: 0.95, letterSpacing: 1, color, whiteSpace: "nowrap", ...style }}>{children}</div>;
}

// The biggest figure size, up to `max`, at which `text` fits `width` (the figure
// type runs about half an em a character).
export const fit = (text, width, max) => Math.max(10, Math.min(max, width / (Math.max(1, String(text ?? "").length) * 0.5)));

// Whether a graphic stacks its picture over its words (the narrow side panel) or
// sets them side by side (everywhere else).
export const stacked = (size) => size === "side";

// A graphic's few words: what the number is, in the look's capitals.
export function Caption({ children, size = 30, color = colors.text, style }) {
  if (!children) return null;
  return <div style={{ fontFamily: fonts.display, fontWeight: 700, fontSize: size, lineHeight: 1.05, letterSpacing: 0.5, textTransform: lookStyle.caps, color, ...style }}>{children}</div>;
}

// A smaller line under the caption, in the body type.
export function Note({ children, size = 22, color = colors.muted, style }) {
  if (!children) return null;
  return <div style={{ fontFamily: fonts.body, fontWeight: 600, fontSize: size, lineHeight: 1.3, color, ...style }}>{children}</div>;
}

// "$400K" partway to itself: the one number in the text counts up from zero (or
// from `from`). Text with no number, or more than one, comes as it is.
export function counted(text, p, from = 0) {
  const numbers = String(text).match(/\d[\d,]*(\.\d+)?/g) ?? [];
  if (numbers.length !== 1 || p >= 1) return text;
  const raw = numbers[0];
  const value = Number(raw.replace(/,/g, ""));
  const decimals = (raw.split(".")[1] ?? "").length;
  const now = from + (value - from) * p;
  const shown = now.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: raw.includes(",") });
  return String(text).replace(raw, shown);
}

// The number in a text ("$400K" → 400, "1,300 JOBS" → 1300), or null.
export function numberIn(text) {
  const m = String(text ?? "").match(/\d[\d,]*(\.\d+)?/);
  return m ? Number(m[0].replace(/,/g, "")) : null;
}

// A random number generator seeded from any text, so a graphic's small
// irregularities (a bill's tilt, a pin's bounce) are the same every render.
export function random(text) {
  let a = seedOf(String(text));
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The tone of a change: red for a fall or a loss, green for a rise, amber otherwise.
export const RED = "#E5484D";
export const GREEN = "#2BD46A";
export const toneOf = (tone) => ({ down: RED, red: RED, up: GREEN, green: GREEN })[tone] ?? colors.accent;
