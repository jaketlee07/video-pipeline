import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { brand, fonts } from "./theme.js";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

// The channel's name on a tab hanging from the top edge of the opening, coloured
// as on the banner: EVERYDAY on navy, CASE STUDY on amber. It's the brand's
// (brand.json), so it looks the same in every look. The tab is 52 px tall, above
// where labels, logos, tags and titles start (56 px down and lower). `tab` is
// src/looks.mjs's nameTab: when it drops in, when it lands, when it goes.
export function NameTab({ tab }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < tab.in || frame > tab.out + 12) return null;
  const down = spring({ frame: frame - tab.in, fps, config: { damping: 16, stiffness: 170 } });
  const up = interpolate(frame, [tab.out, tab.out + 10], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const { words, navy, paper } = brand.tab;
  const part = { display: "flex", alignItems: "center", padding: "5px 22px 0", fontFamily: fonts.figure, fontWeight: 800, fontSize: 34, letterSpacing: 2, whiteSpace: "nowrap" };
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: 0,
        height: 52,
        display: "flex",
        transform: `translate(-50%, ${(1 - down) * -70 - up * 70}px)`,
        borderRadius: "0 0 10px 10px",
        overflow: "hidden",
        boxShadow: "0 6px 20px rgba(0, 0, 0, 0.35)",
      }}
    >
      <div style={{ ...part, background: navy, color: paper }}>{words[0]}</div>
      <div style={{ ...part, background: brand.colors.accent, color: navy }}>{words[1]}</div>
    </div>
  );
}
