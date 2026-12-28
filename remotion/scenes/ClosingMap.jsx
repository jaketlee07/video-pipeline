// A chain closing, on the whole country: every store's dot lit from the first
// frame, going dark in a wave from west to east until only the last few (`stay`)
// are lit and named, and then those at `outAt`. With `relight` it comes back later
// with every dot dark, and only the ones in `stay` light up again, in amber.
// `stamp` lands on the empty middle at `stampAt`; `ask` rings one dark dot with a
// question mark at `askAt`.
// map: { dots: [[x, y]], stay: [{ x, y, label, note }], title, source, relight, fadeAt, outAt }.
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Stamp } from "../graphics/compare.jsx";
import { BOTTOM_SPACE, colors, fonts, lookStyle } from "../theme.js";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const LAND = { cx: 487.5, cy: 305, w: 975, h: 610 };

export function ClosingMap({ map, nation, states }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const viewH = 1080 - BOTTOM_SPACE + 40;
  const base = Math.min(1920 / LAND.w, viewH / LAND.h) * 0.94;
  // Pushing in as the stores go; pulling back at the end.
  const drift = interpolate(frame, [0, durationInFrames], map.relight ? [1.1, 1] : [1, 1.06], { ...clamp, easing: Easing.out(Easing.quad) });
  const scale = base * drift;
  const tx = 960 - LAND.cx * scale;
  const ty = viewH / 2 + 20 - LAND.cy * scale;
  const at = (x, y) => [tx + x * scale, ty + y * scale];
  const xs = map.dots.map((d) => d[0]);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const fadeAt = map.fadeAt ?? Math.round(0.5 * fps);
  const spread = 2 * fps;
  const outAt = map.outAt ?? null;
  const thin = { fill: "none", vectorEffect: "non-scaling-stroke" };
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background }}>
      <svg width={1920} height={1080}>
        <g transform={`translate(${tx} ${ty}) scale(${scale})`}>
          <path d={nation} fill={colors.land} />
          <path d={states} stroke={colors.mapState} strokeWidth={2} {...thin} />
          <path d={nation} stroke={colors.mapNation} strokeWidth={2.5} {...thin} />
        </g>
        {map.dots.map(([dx, dy], i) => {
          const [x, y] = at(dx, dy);
          // The wave has a ragged edge, so it reads as stores closing, not a wipe.
          const ragged = ((i * 7919) % 97) / 97;
          const goes = fadeAt + ((dx - x0) / (x1 - x0)) * spread * 0.8 + ragged * spread * 0.2;
          const lit = map.relight ? 0 : interpolate(frame, [goes, goes + 7], [1, 0], clamp);
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={4.5} fill={colors.muted} opacity={0.45 * (1 - lit)} />
              {lit > 0 && <circle cx={x} cy={y} r={13} fill={colors.danger} opacity={0.18 * lit} />}
              {lit > 0 && <circle cx={x} cy={y} r={6} fill={colors.danger} opacity={lit} />}
            </g>
          );
        })}
        {map.stay.map((s, i) => {
          const [x, y] = at(s.x, s.y);
          const start = map.relight ? (map.fadeAt ?? Math.round(0.7 * fps)) + i * 12 : fadeAt + spread * 0.85 + i * 6;
          const pop = spring({ frame: Math.max(0, frame - start), fps, config: { damping: 13, mass: 0.6 } });
          const out = !map.relight && outAt != null ? interpolate(frame, [outAt + i * 9, outAt + i * 9 + 10], [1, 0], clamp) : 1;
          const color = map.relight ? colors.accent : colors.danger;
          const on = map.relight ? Math.min(1, pop) : 1;
          const ring = ((frame - start) % 36) / 36;
          return (
            <g key={s.label}>
              <circle cx={x} cy={y} r={(6 + 7 * pop) * out} fill={color} opacity={on * out} />
              {frame > start && <circle cx={x} cy={y} r={14 + 42 * ring} fill="none" stroke={color} strokeWidth={4} opacity={(1 - ring) * out} />}
              <g opacity={Math.min(1, pop) * out} style={{ fontFamily: fonts.display, fontWeight: 800, textTransform: lookStyle.caps }} stroke={colors.background} strokeWidth={9} paintOrder="stroke">
                <text x={x + 34} y={y + 14} fontSize={46} letterSpacing={0.5} fill={colors.text}>
                  {s.label}
                  {map.relight && s.note && <tspan dx={18} fill={colors.accent}>{s.note}</tspan>}
                </text>
              </g>
            </g>
          );
        })}
        {map.ask && map.askAt != null && frame >= map.askAt && (() => {
          const [x, y] = at(...map.ask);
          const pop = spring({ frame: frame - map.askAt, fps, config: { damping: 12, mass: 0.6 } });
          return (
            <g transform={`translate(${x} ${y})`} opacity={Math.min(1, pop * 2)}>
              <circle r={7} fill={colors.accent} />
              <circle r={64 * pop} fill={colors.background} fillOpacity={0.55} stroke={colors.accent} strokeWidth={6} />
              <text y={36} textAnchor="middle" fontFamily={fonts.display} fontWeight={800} fontSize={104 * pop} fill={colors.accent}>?</text>
            </g>
          );
        })()}
      </svg>
      {map.stamp && map.stampAt != null && frame >= map.stampAt && (
        <AbsoluteFill>
          <Stamp g={{ value: map.stamp, spot: [0.47, 0.42] }} move={{ frame: frame - map.stampAt, fps }} box={{ w: 1920, h: 1080 }} size="full" />
        </AbsoluteFill>
      )}
      <div style={{ position: "absolute", left: 70, bottom: BOTTOM_SPACE + 30 }}>
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 40, lineHeight: 1.1, color: colors.text, textTransform: lookStyle.caps }}>{map.title}</div>
        {map.source && <div style={{ marginTop: 6, fontFamily: fonts.body, fontWeight: 600, fontSize: 22, color: colors.muted, whiteSpace: "pre-line" }}>{map.source}</div>}
      </div>
    </AbsoluteFill>
  );
}
