import { AbsoluteFill, interpolate } from "remotion";
import { TAG } from "../screen.js";
import { BOTTOM_SPACE, colors, fonts, lookStyle } from "../theme.js";

// Labels and number tags in a look's own style (remotion/theme.js, lookStyle):
// the standing look's accent bar and big accent numbers are drawn where they're
// used (Beats.jsx, Aerial.jsx); these are the others.
//   label "box":    the words in an outlined box on a dark ground
//   label "typed":  typed on a strip of paper, taped on at a slight angle
//   label "survey": an outlined box with the place's coordinates (`at`, [lat, lon],
//                   when the shot knows them), and the frame's corners ticked
//   tag "box":      the number on a solid accent block
//   tag "stamp":    the number as a rubber stamp, thumped on
//   tag "receipt":  the number as the total on a till receipt, with what it's
//                   for as the line above it
// `p` is how far in it is (0 to 1), `out` how far it has faded out (1 to 0).

// 41.4325, -81.5319 as "41.4325° N  81.5319° W".
const coords = ([lat, lon]) => `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? "N" : "S"}   ${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? "E" : "W"}`;

// A surveyor's frame: an L at each corner, clear of the label and the logos.
function CornerTicks({ p }) {
  const arm = 34;
  const tick = (style) => <div style={{ position: "absolute", width: arm, height: arm, borderColor: colors.overlay, borderStyle: "solid", borderWidth: 0, opacity: 0.8 * p, ...style }} />;
  return (
    <>
      {tick({ left: 26, top: 26, borderLeftWidth: 3, borderTopWidth: 3 })}
      {tick({ right: 26, top: 26, borderRightWidth: 3, borderTopWidth: 3 })}
      {tick({ left: 26, bottom: 26, borderLeftWidth: 3, borderBottomWidth: 3 })}
      {tick({ right: 26, bottom: 26, borderRightWidth: 3, borderBottomWidth: 3 })}
    </>
  );
}

// `low` puts it at the bottom left, for a photo whose sign is at the top.
export function StyledLabel({ text, note, p, out = 1, at = null, low = false }) {
  const typed = lookStyle.label === "typed";
  const survey = lookStyle.label === "survey";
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
      <div style={{ position: "absolute", left: 70, ...(low ? { bottom: BOTTOM_SPACE + 20 } : { top: 58 }), maxWidth: 1100, opacity: p, ...box }}>
        {typed && <div style={{ position: "absolute", left: "38%", top: -14, width: 110, height: 28, background: "rgba(239, 230, 207, 0.85)", transform: "rotate(3deg)" }} />}
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: typed ? 54 : 50, lineHeight: 1.02, letterSpacing: typed ? 0 : 1, textTransform: lookStyle.caps }}>{text}</div>
        {note && <div style={{ marginTop: 8, fontFamily: typed ? fonts.mono : fonts.body, fontWeight: 600, fontSize: 28, lineHeight: 1.3, opacity: 0.85 }}>{note}</div>}
        {survey && at && <div style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${colors.overlay}66`, fontFamily: fonts.mono, fontWeight: 500, fontSize: 24, letterSpacing: 1, opacity: 0.85 }}>{coords(at)}</div>}
      </div>
      {survey && <CornerTicks p={p} />}
    </AbsoluteFill>
  );
}

// A till receipt: what it's for, a dashed rule, then TOTAL and the number on an
// amber highlight (or the words alone), with a torn bottom edge.
export function Receipt({ shown, note, size, pop, width = 460 }) {
  // TOTAL only before an amount ("$4.9B", "~3 POINTS"), never before words: the Six
  // Flags video read "TOTAL FILED", "TOTAL UNKNOWN" and "TOTAL DOWN 14%" (2026-12-14).
  // Nor before a share, a multiple or a place in line, which total nothing ("TOTAL 55%",
  // "TOTAL 3–4X", "TOTAL 2ND"), nor before a rise: "TOTAL +$16" was one part of a $21
  // total (the power bill video, 2026-12-31).
  const said = String(shown ?? "").trim();
  const amount = /^[~≈$€£]*\d/.test(said) && !/%|\d\s*[x×](?![a-z])|\btimes\b|\d(st|nd|rd|th)\b/i.test(said);
  const teeth = 18;
  const edge = Array.from({ length: teeth * 2 + 1 }, (_, i) => `${(i * 100) / (teeth * 2)}% ${i % 2 ? "100%" : "calc(100% - 12px)"}`).join(", ");
  return (
    <div
      style={{
        minWidth: width,
        // A long note wraps: on one line, Ticketmaster's 55% ran off both sides of the frame.
        maxWidth: Math.max(width, 860),
        padding: "22px 34px 34px",
        background: colors.paper,
        color: colors.ink,
        clipPath: `polygon(0 0, 100% 0, ${edge.split(", ").reverse().join(", ")})`,
        boxShadow: "0 14px 34px rgba(0, 0, 0, 0.45)",
        transform: `translateY(${interpolate(pop, [0, 1], [40, 0])}px) rotate(-1.5deg)`,
        opacity: Math.min(1, pop * 2),
      }}
    >
      {note && <div style={{ fontFamily: fonts.mono, fontWeight: 500, fontSize: 26, lineHeight: 1.3, color: colors.inkMuted, textTransform: "uppercase", letterSpacing: 1 }}>{note}</div>}
      <div style={{ margin: "14px 0 12px", borderTop: `3px dashed ${colors.inkMuted}`, opacity: 0.6 }} />
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: amount ? "space-between" : "flex-end", gap: 40 }}>
        {amount && <div style={{ fontFamily: fonts.mono, fontWeight: 700, fontSize: 30, letterSpacing: 2 }}>TOTAL</div>}
        <div style={{ fontFamily: fonts.figure, fontWeight: 800, fontSize: size, lineHeight: 1, padding: "0 10px", background: `linear-gradient(transparent 18%, ${colors.marker} 18%, ${colors.marker} 88%, transparent 88%)`, textTransform: lookStyle.caps }}>{shown}</div>
      </div>
    </div>
  );
}

export function StyledTag({ shown, text, note, pop, out = 1, high = false, top = false }) {
  const stamp = lookStyle.tag === "stamp";
  const receipt = lookStyle.tag === "receipt";
  const size = Math.round(TAG.size(text) * (stamp ? 0.86 : 0.72));
  const place = top ? { alignItems: "center", justifyContent: "flex-start", paddingTop: TAG.top } : { alignItems: "center", justifyContent: "flex-end", paddingBottom: TAG.bottom(high) };
  const body = stamp
    ? {
        // Stamped on a paper slip, so it reads over a dark photo too.
        padding: "10px 30px 6px",
        border: `8px double ${colors.accentOnPaper}`,
        color: colors.accentOnPaper,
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
      <AbsoluteFill style={{ background: `linear-gradient(to ${top ? "bottom" : "top"}, rgba(8, 12, 20, 0.75) 0%, rgba(8, 12, 20, 0.4) 22%, rgba(8, 12, 20, 0) 46%)`, opacity: Math.min(1, pop * 1.5) }} />
      <AbsoluteFill style={place}>
        {receipt ? (
          <Receipt shown={shown} note={note} size={Math.round(TAG.size(text) * 0.62)} pop={pop} />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ fontFamily: fonts.figure, fontWeight: 800, fontSize: size, lineHeight: 1, letterSpacing: 1, textTransform: lookStyle.caps, ...body }}>{shown}</div>
            {note && (
              <div style={{ marginTop: 12, fontFamily: fonts.body, fontWeight: 600, fontSize: TAG.noteSize, color: colors.overlay, textShadow: "0 2px 8px rgba(0, 0, 0, 0.85)", opacity: Math.min(1, pop * 2) }}>
                {note}
              </div>
            )}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
