import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts, lookStyle } from "../theme.js";

// The year an old photo, film or newspaper page is from, in the top right corner,
// so a viewer knows at once it's the past (src/render.mjs sets `year` only for
// archive material: the Library of Congress, Chronicling America, the Internet
// Archive). Comes in a moment after its picture, at frame `at`.
export function YearTag({ year, at = 0 }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!year) return null;
  const p = interpolate(frame, [at + 0.3 * fps, at + 0.6 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  if (p <= 0) return null;
  return (
    <div
      style={{
        position: "absolute",
        right: 64,
        top: 54,
        padding: "5px 14px 3px",
        background: colors.accent,
        color: colors.shade,
        fontFamily: fonts.display,
        fontWeight: 800,
        fontSize: 46,
        lineHeight: 1,
        letterSpacing: 1,
        textTransform: lookStyle.caps,
        boxShadow: "0 6px 20px rgba(0,0,0,0.45)",
        opacity: p,
        transform: `translateY(${(1 - p) * -8}px)`,
      }}
    >
      {year}
    </div>
  );
}
