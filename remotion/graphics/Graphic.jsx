// A graphic from the library (remotion/graphics/), in one of four places:
//   corner: a card at the bottom right, over the shot;
//   lower:  over the shot's lower third, on a dark fade, left-aligned (where most
//           channels roll their counters);
//   side:   a panel down the right third, the shot still showing beside it;
//   full:   a screen of its own, on the look's ground;
//   over:   drawn on the picture itself, with no card.
// `g` is the graphic: { kind, place, at, until, ... its own fields } (at and until
// in frames from the start of the shot). Each kind draws into the box it's given,
// so the same graphic works at every size. It comes in on a spring, plays its
// move, holds, and fades out over its last six frames.
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BOTTOM_SPACE, H, W } from "../screen.js";
import { colors } from "../theme.js";
import { Backdrop } from "../scenes/Backdrop.jsx";
import { KINDS } from "./kinds.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const CORNER = { w: 640, h: 420, right: 64, bottom: BOTTOM_SPACE + 36 };
const SIDE = 0.4;

export function Graphic({ g }) {
  const frame = useCurrentFrame() - (g.at ?? 0);
  const { fps } = useVideoConfig();
  const Kind = KINDS[g.kind];
  if (!Kind || frame < 0) return null;
  const until = (g.until ?? Infinity) - (g.at ?? 0);
  if (frame > until) return null;
  // One that carries on from the shot before (`held`, src/beats.mjs) is there already.
  const pop = g.held ? 1 : spring({ frame, fps, config: { damping: 15, mass: 0.7 } });
  const out = until === Infinity ? 1 : interpolate(frame, [until - 6, until], [1, 0], clamp);
  // The graphic's own move starts as its card lands, and takes `g.seconds` (1.6 s by default).
  const move = { frame: frame - 6, fps, seconds: g.seconds ?? 1.6 };
  const place = g.place ?? "corner";

  if (place === "full")
    return (
      <AbsoluteFill style={{ opacity: out }}>
        <Backdrop seed={g.seed ?? 0} />
        <AbsoluteFill style={{ padding: `110px 150px ${BOTTOM_SPACE + 70}px`, opacity: Math.min(1, pop * 2) }}>
          <Kind g={g} move={move} box={{ w: W - 300, h: H - 180 - BOTTOM_SPACE }} size="full" />
        </AbsoluteFill>
      </AbsoluteFill>
    );
  if (place === "side") {
    const w = Math.round(W * SIDE);
    return (
      <AbsoluteFill style={{ opacity: out }}>
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            right: 0,
            width: w,
            background: `linear-gradient(90deg, rgba(14, 20, 32, 0) 0%, ${colors.background}F2 9%, ${colors.background}FA 100%)`,
            transform: `translateX(${interpolate(pop, [0, 1], [w * 0.6, 0])}px)`,
            opacity: Math.min(1, pop * 1.6),
          }}
        >
          <div style={{ position: "absolute", left: 90, right: 70, top: 120, bottom: BOTTOM_SPACE + 60 }}>
            <Kind g={g} move={move} box={{ w: w - 160, h: H - 180 - BOTTOM_SPACE }} size="side" />
          </div>
        </div>
      </AbsoluteFill>
    );
  }
  if (place === "lower")
    return (
      <AbsoluteFill style={{ opacity: out }}>
        <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.82) 0%, rgba(8, 12, 20, 0.45) 30%, rgba(8, 12, 20, 0) 55%)", opacity: Math.min(1, pop * 1.5) }} />
        <div style={{ position: "absolute", left: 96, bottom: BOTTOM_SPACE + 34, width: 1150, height: 330, opacity: Math.min(1, pop * 2), transform: `translateY(${interpolate(pop, [0, 1], [30, 0])}px)` }}>
          <Kind g={g} move={move} box={{ w: 1150, h: 330 }} size="lower" />
        </div>
      </AbsoluteFill>
    );
  if (place === "over")
    return (
      <AbsoluteFill style={{ opacity: out * Math.min(1, pop * 2) }}>
        {/* A soft shade under the words, except for a stamp, which has its own ground. */}
        {g.kind !== "stamp" && <AbsoluteFill style={{ background: "radial-gradient(ellipse 70% 65% at 50% 48%, rgba(8, 12, 20, 0.6) 0%, rgba(8, 12, 20, 0.28) 100%)" }} />}
        {/* In a layer of its own: the shade is positioned, so it would paint over any
            part of the graphic that isn't ("JETS" in "91 JETS", 2026-12-16). */}
        <AbsoluteFill>
          <Kind g={g} move={move} box={{ w: W, h: H }} size="over" />
        </AbsoluteFill>
      </AbsoluteFill>
    );
  return (
    <div
      style={{
        position: "absolute",
        right: CORNER.right,
        bottom: CORNER.bottom,
        width: CORNER.w,
        height: CORNER.h,
        borderRadius: 20,
        background: `${colors.panel}F0`,
        boxShadow: "0 22px 60px rgba(0, 0, 0, 0.5)",
        border: `2px solid ${colors.line}`,
        overflow: "hidden",
        opacity: Math.min(1, pop * 1.8) * out,
        transform: `translateY(${interpolate(pop, [0, 1], [70, 0])}px) scale(${interpolate(pop, [0, 1], [0.92, 1])})`,
        transformOrigin: "100% 100%",
      }}
    >
      <div style={{ position: "absolute", inset: "30px 34px 28px" }}>
        <Kind g={g} move={move} box={{ w: CORNER.w - 68, h: CORNER.h - 58 }} size="corner" />
      </div>
    </div>
  );
}
