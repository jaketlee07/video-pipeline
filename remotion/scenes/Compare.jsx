import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BOTTOM_SPACE, colors, fonts, lookStyle } from "../theme.js";
import { Backdrop } from "./Backdrop.jsx";
import { Footage } from "./Footage.jsx";

const GAP = 10;

// Two or three places side by side, each in the shot the video last showed of
// it, darkened, with its name and a short label. Each comes in as the narrator
// names it (`at`, in seconds); when none is named, they all land together.
export function Compare({ panels, seed }) {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const n = panels.length;
  const w = (width - GAP * (n - 1)) / n;
  const step = Math.min(1.2 * fps, durationInFrames / (n + 1));
  const named = panels.some((p) => p.at != null);
  return (
    <Backdrop>
      {panels.map((p, i) => {
        // None named: all land together, a beat apart, so the screen never opens empty.
        const start = p.at != null ? Math.max(0, Math.round((p.at - 0.3) * fps)) : named ? Math.round(8 + i * step) : i * 4;
        const enter = spring({ frame: frame - start, fps, config: { damping: 200 } });
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: i * (w + GAP),
              top: 0,
              width: w,
              height,
              overflow: "hidden",
              opacity: enter,
              transform: `translateY(${interpolate(enter, [0, 1], [40, 0])}px)`,
            }}
          >
            {/* The shot at full size, cropped to the middle of the panel. */}
            {p.media && (
              <div style={{ position: "absolute", width, height, left: (w - width) / 2, top: 0 }}>
                <Footage media={p.media} seed={seed + i} dim="light" />
              </div>
            )}
            <AbsoluteFill style={{ background: `linear-gradient(transparent 35%, ${colors.background}F0 100%)` }} />
            <div style={{ position: "absolute", left: 40, right: 40, bottom: BOTTOM_SPACE + 30 }}>
              <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 44, letterSpacing: 2, color: colors.accentInk, textTransform: lookStyle.caps }}>
                {p.place.split(",")[0]}
              </div>
              <div style={{ marginTop: 10, fontFamily: fonts.body, fontWeight: 700, fontSize: 50, lineHeight: 1.15, color: colors.text }}>{p.label}</div>
            </div>
          </div>
        );
      })}
    </Backdrop>
  );
}
