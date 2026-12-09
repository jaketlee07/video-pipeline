import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { H, W } from "../screen.js";
import { colors, fonts, graded, lookStyle } from "../theme.js";
import { PlaceLabel } from "./Aerial.jsx";

// A Sanborn fire insurance map (`map.style` "sanborn", from src/sanborn.mjs): the
// whole sheet on the ground, then the camera pushes in until the spot the story
// is about fills the middle of the frame, and a circle draws around it. The year
// of the atlas sits in the corner.

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
// How much of the sheet's width is in view at the end of the push-in: close
// enough to read the buildings, wide enough to keep the street names in view.
const END_VIEW = 0.55;

export function Sanborn({ map }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  // The sheet fits the frame's height to start.
  const sheetH = H * 0.92;
  const sheetW = sheetH / map.aspect;
  const push = interpolate(frame, [0.6 * fps, Math.max(1.6 * fps, durationInFrames * 0.62)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const endZoom = W / (sheetW * END_VIEW);
  const zoom = interpolate(push, [0, 1], [1, endZoom]) * interpolate(frame, [0, durationInFrames], [1, 1.03], clamp);
  // The point of the sheet at the frame's center: its middle, moving to the spot,
  // or as near it as keeps the frame on the sheet.
  const halfW = END_VIEW / 2;
  const halfH = (H * END_VIEW) / (map.aspect * W) / 2;
  const cx = interpolate(push, [0, 1], [0.5, Math.min(1 - halfW, Math.max(halfW, map.spot.x))]);
  const cy = interpolate(push, [0, 1], [0.5, Math.min(1 - halfH, Math.max(halfH, map.spot.y))]);
  const left = W / 2 - cx * sheetW * zoom;
  const top = H / 2 - cy * sheetH * zoom;
  const spotX = left + map.spot.x * sheetW * zoom;
  const spotY = top + map.spot.y * sheetH * zoom;
  const ring = interpolate(frame, [durationInFrames * 0.6, durationInFrames * 0.6 + 0.7 * fps], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const radius = 130;
  const around = 2 * Math.PI * radius;
  const chipIn = interpolate(frame, [0.3 * fps, 0.7 * fps], [0, 1], clamp);

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, overflow: "hidden" }}>
      <div style={{ position: "absolute", left, top, width: sheetW * zoom, height: sheetH * zoom, boxShadow: "0 30px 80px rgba(0,0,0,0.6)" }}>
        <Img src={staticFile(map.sheet)} style={{ width: "100%", height: "100%", filter: graded("saturate(0.95)") }} />
      </div>
      {ring > 0 && (
        <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
          <circle cx={spotX} cy={spotY} r={radius} fill="none" stroke={colors.accent} strokeWidth={8} strokeDasharray={around} strokeDashoffset={around * (1 - ring)} transform={`rotate(-90 ${spotX} ${spotY})`} style={{ filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.7))" }} />
        </svg>
      )}
      <PlaceLabel label={map.city} sublabel={map.title} t={frame / durationInFrames} />
      <div style={{ position: "absolute", right: 64, top: 52, textAlign: "right", opacity: chipIn, transform: `translateY(${(1 - chipIn) * -10}px)` }}>
        <div style={{ display: "inline-block", padding: "6px 18px 4px", background: colors.accent, color: colors.shade, fontFamily: fonts.display, fontWeight: 800, fontSize: 64, lineHeight: 1, letterSpacing: 1, textTransform: lookStyle.caps, boxShadow: "0 6px 24px rgba(0,0,0,0.45)" }}>{map.year}</div>
        <div style={{ marginTop: 8, fontFamily: fonts.body, fontWeight: 700, fontSize: 22, letterSpacing: 2, color: colors.text, textTransform: "uppercase", textShadow: "0 2px 6px rgba(0,0,0,0.9)" }}>Fire insurance map</div>
      </div>
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.55) 0%, rgba(8, 12, 20, 0) 16%)" }} />
      <div style={{ position: "absolute", right: 28, bottom: 22, fontFamily: fonts.body, fontWeight: 500, fontSize: 20, color: "rgba(243, 239, 230, 0.75)", textShadow: "0 1px 3px rgba(0, 0, 0, 0.8)" }}>{map.credit}</div>
    </AbsoluteFill>
  );
}
