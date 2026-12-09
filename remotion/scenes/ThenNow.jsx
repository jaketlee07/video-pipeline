import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { H, W } from "../screen.js";
import { colors, fonts, graded, lookStyle } from "../theme.js";
import { WIPE_SECONDS, wipeTimes } from "../wipeTimes.js";
import { PlaceLabel } from "./Aerial.jsx";

// A then-and-now map (`map.style` "then", from src/oldmap.mjs): the place on an
// old USGS topographic map, pushing in slowly; then a bright edge sweeps across to
// the next edition (up to three, oldest first) and finally to today's aerial photo
// of the same ground, each on the narrator's cue (`wipeAt`, in frames, one per
// change; spread through the scene when a cue is missing). The places stay pinned
// throughout, and the year in the corner follows each picture to "Today".

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const TONE = { accent: colors.accent, danger: colors.danger, green: colors.accent2, plain: colors.text };

function Chip({ text, note, p }) {
  return (
    <div style={{ position: "absolute", right: 64, top: 52, textAlign: "right", opacity: p, transform: `translateY(${(1 - p) * -10}px)` }}>
      <div style={{ display: "inline-block", padding: "6px 18px 4px", background: colors.accent, color: colors.shade, fontFamily: fonts.display, fontWeight: 800, fontSize: 64, lineHeight: 1, letterSpacing: 1, textTransform: lookStyle.caps, boxShadow: "0 6px 24px rgba(0,0,0,0.45)" }}>{text}</div>
      <div style={{ marginTop: 8, fontFamily: fonts.body, fontWeight: 700, fontSize: 22, letterSpacing: 2, color: colors.text, textTransform: "uppercase", textShadow: "0 2px 6px rgba(0,0,0,0.9)" }}>{note}</div>
    </div>
  );
}

export function ThenNow({ map }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const pictures = [
    ...map.steps.map((s, i) => ({ src: s.src, text: s.year, note: "USGS map", credit: s.credit, filter: graded("saturate(0.92) contrast(1.04)"), key: i })),
    { src: map.now, text: "Today", note: "Aerial photo", credit: map.nowCredit, filter: graded("saturate(1.05)"), key: "now" },
  ];
  const wipes = wipeTimes(pictures.length - 1, map.wipeAt, durationInFrames, fps);
  const progress = wipes.map((at) => interpolate(frame, [at, at + WIPE_SECONDS * fps], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) }));
  // The picture underneath and the one wiping in over it.
  const current = progress.filter((p) => p >= 1).length;
  const moving = current < wipes.length && progress[current] > 0 ? current : null;
  // Both pictures push in together, toward the place the story is about.
  const focus = map.points.find((p) => p.tone === "accent") ?? map.points[0];
  const zoom = interpolate(frame, [0, durationInFrames], [1.02, 1.12], clamp);
  const origin = `${(focus?.fx ?? 0.5) * 100}% ${(focus?.fy ?? 0.5) * 100}%`;
  const style = (pic) => ({ position: "absolute", inset: 0, width: W, height: H, objectFit: "cover", transform: `scale(${zoom})`, transformOrigin: origin, filter: pic.filter });
  const edge = moving == null ? 0 : progress[moving] * W;
  const pinsIn = interpolate(frame, [0.5 * fps, 1 * fps], [0, 1], clamp);
  const chipIn = interpolate(frame, [0.3 * fps, 0.7 * fps], [0, 1], clamp);
  // The corner and the credit follow the picture covering most of the frame.
  const shown = pictures[moving != null && progress[moving] > 0.5 ? moving + 1 : current];
  const swap = moving == null ? 1 : Math.min(1, Math.abs(progress[moving] - 0.5) * 10);

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, overflow: "hidden" }}>
      <Img src={staticFile(pictures[current].src)} style={style(pictures[current])} />
      {moving != null && (
        <>
          <div style={{ position: "absolute", inset: 0, clipPath: `inset(0 ${W - edge}px 0 0)` }}>
            <Img src={staticFile(pictures[moving + 1].src)} style={style(pictures[moving + 1])} />
          </div>
          <div style={{ position: "absolute", top: 0, bottom: 0, left: edge - 3, width: 6, background: colors.text, boxShadow: `0 0 24px 6px ${colors.accent}` }} />
        </>
      )}
      {/* The pins, where each place sits on every picture (moved with the push-in). */}
      {map.points.map((p, i) => {
        const fx = (focus?.fx ?? 0.5) + (p.fx - (focus?.fx ?? 0.5)) * zoom;
        const fy = (focus?.fy ?? 0.5) + (p.fy - (focus?.fy ?? 0.5)) * zoom;
        const tone = TONE[p.tone] ?? TONE.plain;
        const big = p.tone !== "plain";
        return (
          <div key={i} style={{ position: "absolute", left: fx * W, top: fy * H, opacity: pinsIn }}>
            <div style={{ position: "absolute", left: -11, top: -11, width: 22, height: 22, borderRadius: 11, background: tone, border: `3px solid ${colors.shade}`, boxShadow: "0 2px 10px rgba(0,0,0,0.6)", transform: `scale(${pinsIn})` }} />
            <div style={{ position: "absolute", left: 20, top: -24, whiteSpace: "nowrap", fontFamily: fonts.display, fontWeight: 800, fontSize: big ? 44 : 32, letterSpacing: 1, color: tone, textTransform: lookStyle.caps, textShadow: "0 3px 12px rgba(0,0,0,0.95), 0 0 3px rgba(0,0,0,0.95)" }}>{p.label}</div>
          </div>
        );
      })}
      {map.title && <PlaceLabel label={map.title} sublabel={null} t={frame / durationInFrames} />}
      <div style={{ opacity: swap }}>
        <Chip text={shown.text} note={shown.note} p={chipIn} />
      </div>
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.55) 0%, rgba(8, 12, 20, 0) 16%)" }} />
      <div style={{ position: "absolute", right: 28, bottom: 22, fontFamily: fonts.body, fontWeight: 500, fontSize: 20, color: "rgba(243, 239, 230, 0.75)", textShadow: "0 1px 3px rgba(0, 0, 0, 0.8)" }}>{shown.credit}</div>
    </AbsoluteFill>
  );
}
