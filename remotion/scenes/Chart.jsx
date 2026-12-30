import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BOTTOM_SPACE, colors, fonts, lookStyle } from "../theme.js";
import { Backdrop } from "./Backdrop.jsx";
import { Mark, loopPath, seedOf } from "./Scribble.jsx";
import { linePlaces, steppedLine, SWEEP_SECONDS } from "../chartTimes.js";

// Decimal places in a value as given (at most two), so 154 never shows as 128.8
// while its bar grows.
const decimalsOf = (value) => Math.min(2, (String(value).split(".")[1] ?? "").length);

// A scale in the unit ("$ millions", "billion dollars") as a suffix, so 684.6
// in millions reads $684.6M rather than $684.6.
const SCALE = { thousand: "K", million: "M", billion: "B", trillion: "T" };

function format(value, unit = "", decimals = 1) {
  const n = value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const scale = SCALE[unit.match(/\b(thousand|million|billion|trillion)s?\b/i)?.[1].toLowerCase()] ?? "";
  if (/^\$|dollar/i.test(unit)) return `$${n}${scale}`;
  if (/%|percent/i.test(unit)) return `${n}%`;
  return unit ? `${n} ${unit}` : n;
}

// Widths of the display font's characters (Barlow Condensed ExtraBold), per 100
// px of font size, so a hand-drawn circle fits the number it goes around.
const CHAR_WIDTH = { 0: 46, 1: 29, 2: 45, 3: 45, 4: 51, 5: 45, 6: 45, 7: 42, 8: 45, 9: 45, $: 45, ".": 24, ",": 22, "%": 76, M: 56, K: 51, B: 48, T: 49, " ": 20, "-": 34 };
const textWidth = (text, size) => ([...text].reduce((sum, c) => sum + (CHAR_WIDTH[c] ?? 46), 0) * size) / 100;
// Room between a circled number and the circle, and the circle's wobble past that.
const CIRCLE_PAD = 30;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

// The frames over which the top value gets circled: when the narration says it
// (`circleAt`, seconds into the scene, from src/render.mjs), but never before
// `ready`; without it, as soon as it's ready.
const circling = (frame, fps, ready, circleAt) => {
  const start = Math.max(ready, circleAt == null ? 0 : Math.round(circleAt * fps));
  return interpolate(frame, [start, start + 18], [0, 1], clamp);
};

const LEFT = 180;
const WIDTH = 1560;
const TOP = 270;
const BOTTOM = 1080 - BOTTOM_SPACE - 70;

function Frame({ chart, children }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // A chart carried on from the scene before (`still`) is already there.
  const enter = chart.still ? 1 : spring({ frame, fps, config: { damping: 200 } });
  return (
    <Backdrop>
      {chart.headline ? (
        <div style={{ position: "absolute", left: LEFT, top: 56, opacity: enter }}>
          <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 116, lineHeight: 1, color: colors.text, textTransform: lookStyle.caps, letterSpacing: 2 }}>
            {chart.headline}
          </div>
          <div style={{ marginTop: 10, fontFamily: fonts.body, fontWeight: 600, fontSize: 28, letterSpacing: 2, textTransform: lookStyle.caps, color: colors.muted }}>
            {chart.title}
          </div>
        </div>
      ) : (
        <div style={{ position: "absolute", left: LEFT, top: 100, opacity: enter, fontFamily: fonts.display, fontWeight: 800, fontSize: 76, color: colors.text }}>
          {chart.title}
        </div>
      )}
      {children}
      <div style={{ position: "absolute", left: LEFT, top: BOTTOM + 30, fontFamily: fonts.body, fontWeight: 500, fontSize: 24, color: colors.muted, opacity: enter }}>
        Source: {chart.source}
      </div>
    </Backdrop>
  );
}

// Horizontal bars, which leave room for long labels. Every bar draws in the
// first second, so the chart never sits empty; each one is muted, its value
// hidden, until the narrator says its number (`at`, seconds into the scene, from
// src/render.mjs), when it lights up with a small pulse and its value shows. A bar
// whose number isn't said is lit, with its value, from the start. (Values used to
// show at half strength before they were said: Party City, 2026-12-29.)
function BarChart({ chart }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const max = Math.max(...chart.points.map((p) => p.value));
  const row = Math.min(170, (BOTTOM - TOP) / chart.points.length);
  const enter = spring({ frame, fps, config: { damping: 200 } });
  const growFrom = (i) => 6 + i * 5;
  const growFor = () => 22;
  const saidAt = (i) => (chart.points[i].at == null ? null : Math.max(growFrom(i) + growFor(i), Math.round((chart.points[i].at - 0.15) * fps)));
  // The value the narration lands on (`circled`, from src/render.mjs; otherwise
  // the biggest) gets circled by hand when it's said, once its bar has grown. The
  // circle is centred on the number itself and the number set a little further
  // from its bar, so the two never touch.
  const circledIndex = chart.circled ?? chart.points.findIndex((p) => p.value === max);
  const shown = (point, grow = 1) => point.display ?? format(point.value * grow, chart.unit, decimalsOf(point.value));
  const labelW = textWidth(shown(chart.points[circledIndex]), 56);
  const circled = circling(frame, fps, growFrom(circledIndex) + growFor(circledIndex), chart.circleAt);
  return (
    <Frame chart={chart}>
      {chart.points.map((point, i) => {
        const grow = spring({ frame: frame - growFrom(i), fps, config: { damping: 200 }, durationInFrames: growFor(i) });
        // Zero gets no bar at all, just its value.
        const full = point.value === 0 ? 0 : Math.max(10, ((WIDTH - 380) * point.value) / max);
        const width = full * grow;
        const top = TOP + i * row;
        const highlight = i === circledIndex;
        const height = Math.min(64, row * 0.4);
        const said = saidAt(i);
        const lit = said == null ? 1 : interpolate(frame, [said, said + 8], [0, 1], clamp);
        const pulse = said == null ? 0 : interpolate(frame, [said, said + 5, said + 16], [0, 1, 0], clamp);
        return (
          <div key={i} style={{ position: "absolute", left: LEFT, top, width: WIDTH }}>
            <div style={{ fontFamily: fonts.body, fontWeight: 600, fontSize: 32, color: colors.text, marginBottom: 12, opacity: enter }}>{point.label}</div>
            <div style={{ position: "relative", display: "flex", alignItems: "center", gap: width ? 20 : 0 }}>
              <div style={{ position: "relative", width, height, borderRadius: 6, background: highlight && lit > 0.5 ? colors.accent : colors.accent2, opacity: 0.42 + 0.58 * lit, transform: `scaleY(${1 + 0.22 * pulse})`, transformOrigin: "left center" }} />
              <div style={{ position: "relative", marginLeft: highlight ? CIRCLE_PAD : 0, fontFamily: fonts.figure, fontWeight: 800, fontSize: 56, whiteSpace: "nowrap", color: highlight && lit > 0.5 ? colors.accent : colors.text, opacity: grow * lit, transform: `scale(${1 + 0.12 * pulse})`, transformOrigin: "left center" }}>
                {shown(point, grow)}
                {i === circledIndex && (
                  <svg width={labelW + 4 * CIRCLE_PAD} height={160} style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", overflow: "visible", pointerEvents: "none" }}>
                    <Mark d={loopPath(labelW / 2 + 2 * CIRCLE_PAD, 80, labelW / 2 + CIRCLE_PAD - 6, 48, seedOf(chart.title))} progress={circled} color={colors.text} width={5} opacity={0.9} />
                  </svg>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </Frame>
  );
}

// A line drawn left to right, with each value labelled as the line reaches it:
// in one sweep, or in steps as each value is said (`steps`; ../chartTimes.js).
// A `marker` draws a dated line across the chart, labelled at the top.
function LineChart({ chart }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const values = chart.points.map((p) => p.value);
  const max = Math.max(...values) * 1.15;
  const min = Math.min(0, ...values);
  const { places, placeOf } = linePlaces(chart);
  const x = (i) => LEFT + 60 + (WIDTH - 120) * places[i];
  const y = (v) => BOTTOM - 60 - ((BOTTOM - TOP - 60) * (v - min)) / (max - min);
  const xy = chart.points.map((p, i) => [x(i), y(p.value)]);
  const lengths = xy.map((p, i) => (i ? Math.hypot(p[0] - xy[i - 1][0], p[1] - xy[i - 1][1]) : 0));
  const steps = chart.steps ? steppedLine(chart, fps) : null;
  // How much of the line is drawn, how many points it has, and whether point i is reached.
  const count = steps ? steps.shown : chart.points.length;
  const total = lengths.slice(0, count).reduce((a, b) => a + b, 0);
  let drawn;
  let reachedAt;
  if (steps) {
    const progress = (i) => (steps.reach[i] <= steps.from[i] ? (frame >= steps.reach[i] ? 1 : 0) : interpolate(frame, [steps.from[i], steps.reach[i]], [0, 1], clamp));
    drawn = lengths.slice(0, count).reduce((sum, len, i) => sum + (i ? len * progress(i) : 0), 0);
    reachedAt = (i) => frame >= steps.reach[i];
  } else {
    drawn = interpolate(frame, [10, 10 + SWEEP_SECONDS * fps], [0, total], clamp);
    let sum = 0;
    const along = lengths.map((len) => (sum += len));
    reachedAt = (i) => drawn >= along[i] - 1;
  }
  const peak = steps ? steps.circled : (chart.circle ?? values.indexOf(Math.max(...values)));
  const peakLabel = chart.points[peak]?.display ?? format(values[peak], chart.unit, decimalsOf(values[peak]));
  const circled = steps ? interpolate(frame, [steps.circleFrame, steps.circleFrame + 18], [0, 1], clamp) : circling(frame, fps, 12 + SWEEP_SECONDS * fps, chart.circleAt);
  const marker = chart.marker && placeOf(chart.marker.x) != null ? chart.marker : null;
  let markerView = null;
  if (marker) {
    const mx = LEFT + 60 + (WIDTH - 120) * placeOf(marker.x);
    const mf = steps ? steps.markerFrame : marker.at != null ? Math.round(marker.at * fps) : 12 + SWEEP_SECONDS * fps;
    const grow = interpolate(frame, [mf, mf + 14], [0, 1], { ...clamp, easing: (t) => 1 - (1 - t) ** 3 });
    const top = TOP + 4;
    const left = mx > LEFT + WIDTH * 0.62;
    markerView = grow > 0 && (
      <g>
        <line x1={mx} x2={mx} y1={y(min)} y2={y(min) - (y(min) - top) * grow} stroke={colors.danger} strokeWidth={4} strokeDasharray="14 10" />
        <text x={mx + (left ? -16 : 16)} y={top + 30} textAnchor={left ? "end" : "start"} fontFamily={fonts.display} fontWeight={800} fontSize={38} letterSpacing={2} fill={colors.danger} opacity={grow}>
          {marker.label}
        </text>
      </g>
    );
  }
  return (
    <Frame chart={chart}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <Mark d={loopPath(xy[peak][0], xy[peak][1] - 34, Math.max(80, textWidth(peakLabel, 44) / 2 + CIRCLE_PAD), 62, seedOf(chart.title))} progress={circled} color={colors.text} width={5} opacity={0.9} />
        <line x1={LEFT} x2={LEFT + WIDTH} y1={y(min)} y2={y(min)} stroke={colors.line} strokeWidth={3} />
        {markerView}
        <polyline
          points={xy
            .slice(0, count)
            .map((p) => p.join(","))
            .join(" ")}
          fill="none"
          stroke={colors.accent}
          strokeWidth={8}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={total}
          strokeDashoffset={total - drawn}
        />
        {chart.points.map((point, i) => (
          <g key={i} opacity={i < count && reachedAt(i) ? 1 : 0}>
            <circle cx={xy[i][0]} cy={xy[i][1]} r={12} fill={colors.accent} stroke={colors.background} strokeWidth={4} />
            <text x={xy[i][0]} y={xy[i][1] - 30} textAnchor="middle" fontFamily={fonts.figure} fontWeight={800} fontSize={44} fill={colors.text}>
              {point.display ?? format(point.value, chart.unit, decimalsOf(point.value))}
            </text>
            <text x={xy[i][0]} y={y(min) + 50} textAnchor="middle" fontFamily={fonts.body} fontWeight={600} fontSize={28} fill={colors.muted}>
              {point.label}
            </text>
          </g>
        ))}
      </svg>
    </Frame>
  );
}

// The rating scales, by notches above junk: 1 is the lowest investment grade
// (BBB- / Baa3), 0 the top of junk (BB+ / Ba1).
const SP_SCALE = ["B-", "B", "B+", "BB-", "BB", "BB+", "BBB-", "BBB", "BBB+", "A-", "A", "A+", "AA-", "AA", "AA+", "AAA"];
const MOODYS_SCALE = ["B3", "B2", "B1", "Ba3", "Ba2", "Ba1", "Baa3", "Baa2", "Baa1", "A3", "A2", "A1", "Aa3", "Aa2", "Aa1", "Aaa"];
const SCALE_ZERO = 5;
const ratingAt = (scale, notches) => scale[notches + SCALE_ZERO] ?? "";
const LADDER_X = 640;
const LADDER_W = 300;

// Credit ratings as a ladder with a red line where junk begins. Each point is an
// agency: `value` is how many notches above junk it rates the city (BBB-/Baa3 is
// 1, BB+/Ba1 is 0, below that negative), `display` its rating as the brief gives
// it. The rungs and the line draw in the first second; each agency's marker
// lands on its rung when the narration names it (`at`, from src/render.mjs), or
// one after another without.
function Ladder({ chart }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const values = chart.points.map((p) => Math.round(p.value));
  const lo = Math.min(-1, ...values.map((v) => v - 1));
  let hi = Math.max(2, ...values.map((v) => v + 1));
  while (hi - lo + 1 < 6) hi++;
  const rungs = [...Array(hi - lo + 1).keys()].map((i) => hi - i);
  const row = Math.min(92, (BOTTOM - TOP - 20) / rungs.length);
  const top = TOP + 20 + ((BOTTOM - TOP - 20) - row * rungs.length) / 2;
  const yOf = (n) => top + (hi - n) * row + row / 2;
  const junkY = (yOf(1) + yOf(0)) / 2;
  const rails = interpolate(frame, [0, 18], [0, 1], { ...clamp, easing: (t) => 1 - (1 - t) ** 3 });
  const line = interpolate(frame, [8, 26], [0, 1], { ...clamp, easing: (t) => 1 - (1 - t) ** 3 });
  const lands = chart.points.map((p, i) => (p.at == null ? 24 + i * 10 : Math.max(20, Math.round((p.at - 0.1) * fps))));
  const lit = new Set(values.filter((_, i) => frame >= lands[i]));
  // Two agencies on the same rung sit side by side.
  const slot = chart.points.map((_, i) => values.slice(0, i).filter((v) => v === values[i]).length);
  return (
    <Frame chart={chart}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <rect x={LEFT} y={junkY} width={WIDTH} height={(yOf(lo) + row / 2 - junkY) * line} fill={colors.danger} opacity={0.12} />
        {[LADDER_X, LADDER_X + LADDER_W].map((x) => (
          <line key={x} x1={x} x2={x} y1={top} y2={top + row * rungs.length * rails} stroke={colors.line} strokeWidth={8} strokeLinecap="round" />
        ))}
        {rungs.map((n, i) => {
          const on = interpolate(frame, [4 + i * 2, 12 + i * 2], [0, 1], clamp);
          const hit = lit.has(n);
          return (
            <g key={n} opacity={on}>
              <line x1={LADDER_X} x2={LADDER_X + LADDER_W} y1={yOf(n)} y2={yOf(n)} stroke={hit ? colors.accent : colors.line} strokeWidth={hit ? 8 : 6} />
              <text x={LADDER_X - 40} y={yOf(n) + 18} textAnchor="end" fontFamily={fonts.figure} fontWeight={800} fontSize={52} fill={hit ? colors.accent : n > 0 ? colors.text : colors.muted}>
                {ratingAt(SP_SCALE, n)}
              </text>
              <text x={LADDER_X - 200} y={yOf(n) + 12} textAnchor="end" fontFamily={fonts.body} fontWeight={600} fontSize={28} fill={colors.muted}>
                {ratingAt(MOODYS_SCALE, n)}
              </text>
            </g>
          );
        })}
        <text x={LADDER_X - 40} y={top - 14} textAnchor="end" fontFamily={fonts.body} fontWeight={700} fontSize={20} letterSpacing={2} fill={colors.muted} opacity={rails}>
          S&amp;P · FITCH
        </text>
        <text x={LADDER_X - 200} y={top - 14} textAnchor="end" fontFamily={fonts.body} fontWeight={700} fontSize={20} letterSpacing={2} fill={colors.muted} opacity={rails}>
          MOODY'S
        </text>
        <line x1={LEFT} x2={LEFT + WIDTH * line} y1={junkY} y2={junkY} stroke={colors.danger} strokeWidth={7} />
        <text x={LEFT + WIDTH} y={junkY + 44} textAnchor="end" fontFamily={fonts.display} fontWeight={800} fontSize={40} letterSpacing={3} fill={colors.danger} opacity={line}>
          JUNK
        </text>
      </svg>
      {chart.points.map((point, i) => {
        const land = lands[i];
        const enter = spring({ frame: frame - land, fps, config: { damping: 16, stiffness: 140 } });
        const pulse = interpolate(frame, [land, land + 5, land + 16], [0, 1, 0], clamp);
        const y = yOf(values[i]);
        const x = LADDER_X + LADDER_W + 70 + slot[i] * 420;
        return (
          <div key={i} style={{ position: "absolute", left: 0, top: 0, opacity: Math.min(1, enter * 1.4) }}>
            <div style={{ position: "absolute", left: LADDER_X + LADDER_W / 2 - 18, top: y - 18, width: 36, height: 36, borderRadius: 18, background: colors.accent, border: `5px solid ${colors.background}`, transform: `scale(${enter * (1 + 0.3 * pulse)})` }} />
            <div style={{ position: "absolute", left: LADDER_X + LADDER_W / 2 + 18, top: y - 2, width: x - (LADDER_X + LADDER_W / 2 + 18) - 8, height: 4, background: colors.accent, transformOrigin: "left center", transform: `scaleX(${enter})` }} />
            <div style={{ position: "absolute", left: x + (1 - enter) * 120, top: y - 38, height: 76, display: "flex", alignItems: "center", gap: 18, padding: "0 26px", borderRadius: 12, background: colors.panel, border: `3px solid ${colors.accent}`, transform: `scale(${1 + 0.08 * pulse})`, transformOrigin: "left center", whiteSpace: "nowrap" }}>
              <span style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 52, color: colors.text, textTransform: lookStyle.caps }}>{point.label}</span>
              {point.display && <span style={{ fontFamily: fonts.body, fontWeight: 600, fontSize: 30, color: colors.muted }}>{point.display}</span>}
            </div>
          </div>
        );
      })}
    </Frame>
  );
}

export function Chart({ chart }) {
  if (chart.kind === "ladder") return <Ladder chart={chart} />;
  return chart.kind === "line" ? <LineChart chart={chart} /> : <BarChart chart={chart} />;
}
