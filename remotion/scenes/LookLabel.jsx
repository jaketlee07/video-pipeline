import { AbsoluteFill, interpolate } from "remotion";
import { TAG } from "../screen.js";
import { colors, fonts, lookStyle } from "../theme.js";

// Labels and number tags in a look's own style (remotion/theme.js, lookStyle):
// the standing look's accent bar and big accent numbers are drawn where they're
// used (Beats.jsx, Aerial.jsx); these are the others.
//   label "box":   the words in an outlined box on a dark ground
//   label "typed": typed on a strip of paper, taped on at a slight angle
//   tag "box":     the number on a solid accent block
//   tag "stamp":   the number as a rubber stamp, thumped on
// `p` is how far in it is (0 to 1), `out` how far it has faded out (1 to 0).

export function StyledLabel({ text, note, p, out = 1 }) {
  const typed = lookStyle.label === "typed";
  const box = typed
    ? {
        padding: "18px 26px 20px",
        background: colors.paper,
        color: colors.ink,
        transform: `rotate(-1.2deg) translateY(${(1 - p) * -16}px)`,
        boxShadow: "0 10px 30px rgba(0, 0, 0, 0.45)",
      }
    : {
        padding: "16px 24px 18px",
        background: `${colors.shade}D9`,
        border: `2px solid ${colors.overlay}`,
        color: colors.overlay,
        transform: `translateX(${(1 - p) * -30}px)`,
      };
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <div style={{ position: "absolute", left: 70, top: 58, maxWidth: 1100, opacity: p, ...box }}>
        {typed && <div style={{ position: "absolute", left: "38%", top: -14, width: 110, height: 28, background: "rgba(239, 230, 207, 0.85)", transform: "rotate(3deg)" }} />}
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: typed ? 54 : 50, lineHeight: 1.02, letterSpacing: typed ? 0 : 1, textTransform: lookStyle.caps }}>{text}</div>
        {note && <div style={{ marginTop: 8, fontFamily: typed ? fonts.mono : fonts.body, fontWeight: 600, fontSize: 28, lineHeight: 1.3, opacity: 0.85 }}>{note}</div>}
      </div>
    </AbsoluteFill>
  );
}

export function StyledTag({ shown, text, note, pop, out = 1, high = false, top = false }) {
  const stamp = lookStyle.tag === "stamp";
  const size = Math.round(TAG.size(text) * (stamp ? 0.86 : 0.72));
  const place = top ? { alignItems: "center", justifyContent: "flex-start", paddingTop: TAG.top } : { alignItems: "center", justifyContent: "flex-end", paddingBottom: TAG.bottom(high) };
  const body = stamp
    ? {
        // Stamped on a paper slip, so it reads over a dark photo too.
        padding: "10px 30px 6px",
        border: `8px double ${colors.accentInk}`,
        color: colors.accentInk,
        background: colors.paper,
        boxShadow: "0 10px 30px rgba(0, 0, 0, 0.4)",
        transform: `rotate(-6deg) scale(${interpolate(pop, [0, 1], [1.45, 1])})`,
        opacity: Math.min(1, pop * 2.5) * 0.92,
      }
    : {
        padding: "12px 30px 8px",
        background: colors.accent,
        color: colors.shade,
        transform: `translateY(${interpolate(pop, [0, 1], [30, 0])}px)`,
        opacity: Math.min(1, pop * 2),
      };
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <AbsoluteFill style={{ background: `linear-gradient(to ${top ? "bottom" : "top"}, rgba(8, 12, 20, 0.55) 0%, rgba(8, 12, 20, 0) 40%)`, opacity: Math.min(1, pop * 1.5) }} />
      <AbsoluteFill style={place}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ fontFamily: fonts.figure, fontWeight: 800, fontSize: size, lineHeight: 1, letterSpacing: 1, textTransform: lookStyle.caps, ...body }}>{shown}</div>
          {note && (
            <div style={{ marginTop: 12, fontFamily: fonts.body, fontWeight: 600, fontSize: TAG.noteSize, color: colors.overlay, textShadow: "0 2px 8px rgba(0, 0, 0, 0.85)", opacity: Math.min(1, pop * 2) }}>
              {note}
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
