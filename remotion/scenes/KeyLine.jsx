import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BOTTOM_SPACE, colors, fonts } from "../theme.js";
import { Mark, seedOf, strokePath } from "./Scribble.jsx";

const sizeFor = (text, sizes) => sizes.find(([max]) => text.length <= max)?.[1] ?? sizes.at(-1)[1];

// A key line over whatever is on screen: the words rise in on a soft dark plate,
// so they read over a busy picture while the picture stays visible around them.
// `at` is when it comes in, in frames; `low` puts it in the lower part of the
// frame (over a web page, whose top is the point); `dim` darkens the picture a
// little, for a scene that isn't already darkened.
export function KeyLine({ text, at = 0, low = false, dim = false }) {
  const frame = useCurrentFrame() - at;
  const { fps } = useVideoConfig();
  if (frame < 0) return null;
  const bar = spring({ frame, fps, config: { damping: 200 } });
  const size = sizeFor(text, [[30, 120], [60, 96], [100, 78], [999, 64]]) * (low ? 0.8 : 1);
  return (
    <AbsoluteFill>
      {dim && <AbsoluteFill style={{ background: "rgba(8, 12, 20, 0.3)", opacity: bar }} />}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: low ? "flex-end" : "center", paddingBottom: low ? BOTTOM_SPACE + 40 : BOTTOM_SPACE - 60 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            maxWidth: 1560,
            padding: low ? "26px 52px 30px" : "34px 60px 40px",
            borderRadius: 18,
            background: "rgba(10, 14, 22, 0.58)",
            backdropFilter: "blur(8px)",
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.35)",
            opacity: Math.min(1, bar * 1.4),
            transform: low ? `translateY(${interpolate(bar, [0, 1], [24, 0])}px)` : "none",
          }}
        >
          <svg width={200} height={30} style={{ marginBottom: low ? 18 : 30, overflow: "visible" }}>
            <Mark d={strokePath(10, 190, 14, seedOf(text))} progress={bar} color={colors.accent} width={10} />
          </svg>
          <div style={{ maxWidth: 1500, textAlign: "center", textWrap: "balance", color: colors.overlay, fontFamily: fonts.display, fontWeight: 600, fontSize: size, lineHeight: 1.1, textShadow: "0 2px 6px rgba(0, 0, 0, 0.85), 0 4px 30px rgba(0, 0, 0, 0.6)" }}>
            {text.split(" ").map((word, i) => {
              const p = spring({ frame: frame - i * 2, fps, config: { damping: 200 } });
              return (
                <span key={i} style={{ display: "inline-block", opacity: p, transform: `translateY(${interpolate(p, [0, 1], [30, 0])}px)` }}>
                  {word}&nbsp;
                </span>
              );
            })}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
