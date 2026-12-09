import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BOTTOM_SPACE, colors, fonts, lookStyle } from "../theme.js";
import { Backdrop } from "./Backdrop.jsx";
import { Receipt } from "./LookLabel.jsx";
import { Mark, seedOf, strokePath } from "./Scribble.jsx";

// One big number with a short label. Single numbers count up from zero. After a
// shot, the number goes over that shot, darkened. Laid out as the look says
// (lookStyle.layouts.number): "center" (big, centred, the label under it),
// "receipt" (the total on a till receipt, the label the line above it) or "split"
// (big on the left, an amber rule, the label beside it).
export function BigNumber({ number, backdrop, seed }) {
  // Over a shot the words stay light; on the look's own background they take its text colour.
  const ink = backdrop ? colors.overlay : colors.text;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 } });
  const labelIn = spring({ frame: frame - 12, fps, config: { damping: 200 } });
  const counted = interpolate(frame, [0, 1.3 * fps], [0, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const { count } = number;
  const shown = count
    ? `${count.prefix}${(count.to * counted).toLocaleString("en-US", { minimumFractionDigits: count.decimals, maximumFractionDigits: count.decimals })}${count.suffix}`
    : number.headline;
  const size = Math.min(300, 1900 / Math.max(4, number.headline.length * 0.62));
  // Underlined by hand once it has landed, about as wide as the number.
  const underline = interpolate(frame, [1.4 * fps, 1.9 * fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const width = Math.min(1500, number.headline.length * size * 0.5);
  const layout = lookStyle.layouts.number;
  if (layout === "receipt")
    return (
      <Backdrop media={backdrop} seed={seed}>
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingBottom: BOTTOM_SPACE - 60 }}>
          <div style={{ transform: "scale(1.45)" }}>
            <Receipt shown={shown} note={number.label} size={Math.min(150, size * 0.6)} pop={enter} width={720} />
          </div>
        </AbsoluteFill>
      </Backdrop>
    );
  if (layout === "split") {
    const splitSize = Math.min(260, 1000 / Math.max(3, number.headline.length * 0.6));
    return (
      <Backdrop media={backdrop} seed={seed}>
        <AbsoluteFill style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 56, padding: `0 120px ${BOTTOM_SPACE - 60}px` }}>
          <div style={{ fontFamily: fonts.figure, fontWeight: 800, fontSize: splitSize, lineHeight: 1, color: colors.accent, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", opacity: enter, transform: `translateX(${interpolate(enter, [0, 1], [-50, 0])}px)` }}>{shown}</div>
          <div style={{ alignSelf: "stretch", margin: "300px 0", width: 8, background: colors.accent, transform: `scaleY(${labelIn})`, transformOrigin: "top" }} />
          <div style={{ maxWidth: 720, fontFamily: fonts.display, fontWeight: 800, fontSize: 64, lineHeight: 1.05, textTransform: lookStyle.caps, color: ink, opacity: labelIn, transform: `translateX(${interpolate(labelIn, [0, 1], [30, 0])}px)` }}>{number.label}</div>
        </AbsoluteFill>
      </Backdrop>
    );
  }
  return (
    <Backdrop media={backdrop} seed={seed}>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingBottom: BOTTOM_SPACE - 60 }}>
        <div
          style={{
            fontFamily: fonts.figure,
            fontWeight: 800,
            fontSize: size,
            lineHeight: 1,
            color: colors.accent,
            fontVariantNumeric: "tabular-nums",
            opacity: enter,
            transform: `scale(${interpolate(enter, [0, 1], [0.85, 1])})`,
          }}
        >
          {shown}
        </div>
        <svg width={width + 40} height={34} style={{ marginTop: 6, overflow: "visible" }}>
          <Mark d={strokePath(20, width + 20, 14, seedOf(number.headline))} progress={underline} color={ink} width={7} opacity={0.9} />
        </svg>
        <div
          style={{
            marginTop: 14,
            maxWidth: 1300,
            fontFamily: fonts.body,
            fontWeight: 600,
            fontSize: 50,
            lineHeight: 1.25,
            textAlign: "center",
            color: ink,
            opacity: labelIn,
            transform: `translateY(${interpolate(labelIn, [0, 1], [24, 0])}px)`,
          }}
        >
          {number.label}
        </div>
      </AbsoluteFill>
    </Backdrop>
  );
}
