import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { TAG } from "../screen.js";
import { colors, fonts, lookStyle } from "../theme.js";
import { StyledLabel, StyledTag } from "./LookLabel.jsx";
import { Graphic } from "../graphics/Graphic.jsx";

// The beats over a shot (src/beats.mjs): numbers the narrator says, big at the
// bottom as they're said (or at the top, `place` "top", when the bottom of a map
// has names on it); what a photo shows, named at the top left; and a company's
// logo sliding in at the top right as it's named; and a graphic from the library
// (remotion/graphics/), in its place. `at` and `until` are frames
// from the shot's start. `high` lifts the numbers clear of a flyover's
// attribution at the bottom, which must stay readable.
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

export function Beats({ beats, high = false }) {
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {beats.map((b, i) => {
        if (b.kind === "tag") return <Tag key={i} {...b} high={high} />;
        if (b.kind === "label") return <Label key={i} {...b} />;
        if (b.kind === "logo" && b.logo) return <Logo key={i} {...b} />;
        if (b.kind === "graphic" && b.g) return <Graphic key={i} g={{ ...b.g, at: b.at, until: b.until }} />;
        return null;
      })}
    </AbsoluteFill>
  );
}

// Fades a beat out over its last few frames.
const leaving = (frame, until) => (until == null ? 1 : interpolate(frame, [until - 6, until], [1, 0], clamp));

// A number that counts up to itself as it comes in: "$113 MILLION" runs from $0
// MILLION. Text with two numbers ("11 TO 2"), none, or one under 10 comes in as it is.
function counted(text, progress) {
  const numbers = text.match(/\d[\d,]*(\.\d+)?/g) ?? [];
  if (numbers.length !== 1 || progress >= 1) return text;
  const raw = numbers[0];
  const value = Number(raw.replace(/,/g, ""));
  // Counting to a small number only flickers ("ONLY 0").
  if (value < 10) return text;
  const decimals = (raw.split(".")[1] ?? "").length;
  const shown = (value * progress).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: raw.includes(",") });
  return text.replace(raw, shown);
}

function Tag({ text, note, at, until, high, place = "bottom" }) {
  const frame = useCurrentFrame() - at;
  const { fps } = useVideoConfig();
  if (frame < 0 || frame > until - at) return null;
  const pop = spring({ frame, fps, config: { damping: 14, mass: 0.6 } });
  const count = interpolate(frame, [0, 0.6 * fps], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const out = leaving(frame, until - at);
  const size = TAG.size(text);
  const top = place === "top";
  if (lookStyle.tag !== "big") return <StyledTag shown={counted(text, count)} text={text} note={note} pop={pop} out={out} high={high} top={top} />;
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <AbsoluteFill style={{ background: `linear-gradient(to ${top ? "bottom" : "top"}, rgba(8, 12, 20, 0.72) 0%, rgba(8, 12, 20, 0.35) 26%, rgba(8, 12, 20, 0) 48%)`, opacity: Math.min(1, pop * 1.5) }} />
      <AbsoluteFill style={top ? { alignItems: "center", justifyContent: "flex-start", paddingTop: TAG.top } : { alignItems: "center", justifyContent: "flex-end", paddingBottom: TAG.bottom(high) }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", transform: `scale(${interpolate(pop, [0, 1], [0.7, 1])})`, opacity: Math.min(1, pop * 2) }}>
          <div style={{ fontFamily: fonts.figure, fontWeight: 800, fontSize: size, lineHeight: 0.95, letterSpacing: 1, color: colors.accent, textShadow: "0 4px 18px rgba(0, 0, 0, 0.75)" }}>
            {counted(text, count)}
          </div>
          {note && (
            <div style={{ marginTop: 10, fontFamily: fonts.body, fontWeight: 600, fontSize: TAG.noteSize, color: colors.overlay, textShadow: "0 2px 8px rgba(0, 0, 0, 0.85)" }}>
              {note}
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

export function Label({ text, note, at, until, low = false }) {
  const frame = useCurrentFrame() - at;
  const { fps } = useVideoConfig();
  if (frame < 0) return null;
  const p = spring({ frame, fps, config: { damping: 200 } });
  const out = leaving(frame, until - at);
  if (lookStyle.label !== "bar") return <StyledLabel text={text} note={note} p={p} out={out} low={low} />;
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 0% 0%, rgba(8, 12, 20, 0.7) 0%, rgba(8, 12, 20, 0) 42%)", opacity: p }} />
      <div style={{ position: "absolute", left: 70, top: 58, opacity: p, transform: `translateX(${(1 - p) * -30}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 8, height: 54, borderRadius: 4, background: colors.accent, transform: `scaleY(${p})` }} />
          <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 58, lineHeight: 1, letterSpacing: 1, color: colors.overlay, textShadow: "0 2px 8px rgba(0, 0, 0, 0.7)" }}>{text}</div>
        </div>
        {note && <div style={{ marginTop: 8, marginLeft: 26, fontFamily: fonts.body, fontWeight: 600, fontSize: 30, color: colors.overlay, textShadow: "0 1px 6px rgba(0, 0, 0, 0.8)" }}>{note}</div>}
      </div>
    </AbsoluteFill>
  );
}

// The logo on a card at the top right, sized to fit 300 × 120.
function Logo({ logo, at, until }) {
  const frame = useCurrentFrame() - at;
  const { fps } = useVideoConfig();
  if (frame < 0) return null;
  const p = spring({ frame, fps, config: { damping: 16, mass: 0.7 } });
  const out = leaving(frame, until - at);
  const fit = Math.min(300 / logo.width, 120 / logo.height);
  return (
    <div
      style={{
        position: "absolute",
        right: 70,
        top: 58,
        padding: "22px 28px",
        borderRadius: 18,
        background: logo.light ? colors.panel : "#FFFFFF",
        boxShadow: "0 18px 50px rgba(0, 0, 0, 0.45)",
        opacity: Math.min(1, p * 1.6) * out,
        transform: `translateX(${interpolate(p, [0, 1], [140, 0])}px) rotate(${interpolate(p, [0, 1], [4, -2])}deg)`,
      }}
    >
      <Img src={staticFile(logo.src)} style={{ display: "block", width: logo.width * fit, height: logo.height * fit }} />
    </div>
  );
}
