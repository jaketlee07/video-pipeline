import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { H, W } from "../screen.js";
import { colors, fonts, graded, lookStyle } from "../theme.js";
import { PlaceLabel } from "./Aerial.jsx";

// A relief map (`map.style` "relief", from src/relief.mjs): it opens straight down
// on the aerial photo, like any aerial, then the land rises into its real shape
// as the camera tilts toward the horizon and turns slowly, and the places the
// narration names are pinned on it. The land is a stack of layers, each the same
// shaded photo masked to the ground above its height, raised apart: a card model
// of the terrain. Plain CSS 3D. The credit says how much the heights are raised.

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const ease = Easing.inOut(Easing.cubic);
const PERSPECTIVE = 1800;
// src/relief.mjs gives `rise` for a plane this wide.
const SOURCE_W = 1600;
const PLANE_W = 2400;
const PIN = 80;
const TONE = { accent: colors.accent, danger: colors.danger, green: colors.accent2, plain: colors.text };

// Where a point of the plane, `z` above it, lands on screen (as in BarMap.jsx).
function lift(x, y, z, tilt, turn, zoom, shift) {
  const [t, r] = [(tilt * Math.PI) / 180, (turn * Math.PI) / 180];
  const [px, py, pz] = [(x - W / 2) * zoom, (y - H / 2) * zoom, z * zoom];
  const [u, v] = [px * Math.cos(r) - py * Math.sin(r), px * Math.sin(r) + py * Math.cos(r)];
  const [vy, vz] = [v * Math.cos(t) - pz * Math.sin(t), v * Math.sin(t) + pz * Math.cos(t)];
  const k = PERSPECTIVE / (PERSPECTIVE - vz);
  return [W / 2 + u * k, H / 2 + (vy + shift) * k];
}

export function Relief({ map }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const planeH = PLANE_W * map.aspect;
  const [left, top] = [(W - PLANE_W) / 2, (H - planeH) / 2];
  // Straight down for a moment, then tilting and turning while the land rises.
  const tilted = interpolate(frame, [0.4 * fps, 2.2 * fps], [0, 1], { ...clamp, easing: ease });
  const up = interpolate(frame, [0.7 * fps, 2.6 * fps], [0, 1], { ...clamp, easing: ease });
  const tilt = 2 + 54 * tilted;
  const turn = interpolate(frame, [0, durationInFrames], [-7, 7], clamp);
  const zoom = (1 + 0.12 * tilted) * interpolate(frame, [0, durationInFrames], [1, 1.06], clamp);
  const shift = 70 * tilted;
  const rise = map.rise * (PLANE_W / SOURCE_W) * up;
  const steps = map.layers.length;
  const ground = staticFile(map.ground);
  const pinsIn = interpolate(frame, [2.4 * fps, 2.9 * fps], [0, 1], clamp);

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, perspective: PERSPECTIVE, overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, transformStyle: "preserve-3d", transformOrigin: `${W / 2}px ${H / 2}px`, transform: `translateY(${shift}px) rotateX(${tilt}deg) rotateZ(${turn}deg) scale3d(${zoom}, ${zoom}, ${zoom})` }}>
        <Img src={ground} style={{ position: "absolute", left, top, width: PLANE_W, height: planeH, filter: graded("saturate(1.08)") }} />
        {/* Under each layer, a dark copy of its shape, a few pixels toward the
            viewer: the step's edge, as on a model cut from card (a CSS shadow
            filter on every layer made a frame take five times as long). */}
        {map.layers.map((mask, i) => (
          <div
            key={`edge-${i}`}
            style={{
              position: "absolute",
              left,
              top: top + 3,
              width: PLANE_W,
              height: planeH,
              transform: `translateZ(${(rise * (i + 1)) / steps - 0.4}px)`,
              backgroundColor: `rgba(0, 0, 0, ${0.5 * up})`,
              maskImage: `url(${staticFile(mask)})`,
              maskSize: "100% 100%",
              WebkitMaskImage: `url(${staticFile(mask)})`,
              WebkitMaskSize: "100% 100%",
            }}
          />
        ))}
        {map.layers.map((mask, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left,
              top,
              width: PLANE_W,
              height: planeH,
              transform: `translateZ(${(rise * (i + 1)) / steps}px)`,
              backgroundImage: `url(${ground})`,
              backgroundSize: "100% 100%",
              maskImage: `url(${staticFile(mask)})`,
              maskSize: "100% 100%",
              WebkitMaskImage: `url(${staticFile(mask)})`,
              WebkitMaskSize: "100% 100%",
            }}
          />
        ))}
        {/* The pins: a stick standing on the land at each place. */}
        {pinsIn > 0 &&
          map.points.map((p, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: left + p.fx * PLANE_W - 2,
                top: top + p.fy * planeH,
                width: 4,
                height: PIN * pinsIn,
                transformOrigin: "top left",
                transform: `translateZ(${rise * p.level + 1}px) rotateX(90deg)`,
                background: TONE[p.tone] ?? TONE.plain,
              }}
            />
          ))}
      </div>
      {/* The far edge of the photo fades into the background. */}
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 72% 70% at 50% 58%, transparent 62%, ${colors.background} 100%)` }} />
      {map.points.map((p, i) => {
        const [px, y] = lift(left + p.fx * PLANE_W, top + p.fy * planeH, rise * p.level + PIN * pinsIn, tilt, turn, zoom, shift);
        // Kept inside the frame (its stick still shows where it is).
        const x = Math.min(W - 60 - p.label.length * 14, Math.max(60 + p.label.length * 14, px));
        const big = p.tone !== "plain";
        return (
          <div key={i} style={{ position: "absolute", left: x, top: y - 8, transform: `translate(-50%, -100%) translateY(${(1 - pinsIn) * 12}px)`, opacity: pinsIn, whiteSpace: "nowrap" }}>
            <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: big ? 46 : 34, letterSpacing: 1, color: TONE[p.tone] ?? TONE.plain, textTransform: lookStyle.caps, textShadow: "0 3px 12px rgba(0,0,0,0.9), 0 0 3px rgba(0,0,0,0.9)" }}>{p.label}</div>
          </div>
        );
      })}
      <PlaceLabel label={map.title ?? map.points[0]?.label} sublabel={null} t={frame / durationInFrames} />
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.55) 0%, rgba(8, 12, 20, 0) 16%)" }} />
      <div style={{ position: "absolute", right: 28, bottom: 22, fontFamily: fonts.body, fontWeight: 500, fontSize: 20, color: "rgba(243, 239, 230, 0.7)", textShadow: "0 1px 3px rgba(0, 0, 0, 0.8)" }}>{map.credit}</div>
    </AbsoluteFill>
  );
}
