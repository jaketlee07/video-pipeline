import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BOTTOM_SPACE, colors, fonts } from "../theme.js";
import { Backdrop } from "./Backdrop.jsx";
import { Mark, loopPath, seedOf } from "./Scribble.jsx";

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
  const enter = spring({ frame, fps, config: { damping: 200 } });
  return (
    <Backdrop>
      {chart.headline ? (
        <div style={{ position: "absolute", left: LEFT, top: 56, opacity: enter }}>
          <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 116, lineHeight: 1, color: colors.text, textTransform: "uppercase", letterSpacing: 2 }}>
            {chart.headline}
          </div>
          <div style={{ marginTop: 10, fontFamily: fonts.body, fontWeight: 600, fontSize: 28, letterSpacing: 2, textTransform: "uppercase", color: colors.muted }}>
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
// first second, with its value, so the chart never sits empty; each one is muted
// until the narrator says its number (`at`, seconds into the scene, from
// src/render.mjs), when it lights up with a small pulse. A bar whose number isn't
// said is lit from the start.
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
              <div style={{ position: "relative", marginLeft: highlight ? CIRCLE_PAD : 0, fontFamily: fonts.display, fontWeight: 800, fontSize: 56, whiteSpace: "nowrap", color: highlight && lit > 0.5 ? colors.accent : colors.text, opacity: grow * (0.5 + 0.5 * lit), transform: `scale(${1 + 0.12 * pulse})`, transformOrigin: "left center" }}>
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

// A line drawn left to right, with each value labelled as the line reaches it.
function LineChart({ chart }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const values = chart.points.map((p) => p.value);
  const max = Math.max(...values) * 1.15;
  const min = Math.min(0, ...values);
  const x = (i) => LEFT + 60 + ((WIDTH - 120) * i) / Math.max(1, chart.points.length - 1);
  const y = (v) => BOTTOM - 60 - ((BOTTOM - TOP - 60) * (v - min)) / (max - min);
  const xy = chart.points.map((p, i) => [x(i), y(p.value)]);
  const lengths = xy.map((p, i) => (i ? Math.hypot(p[0] - xy[i - 1][0], p[1] - xy[i - 1][1]) : 0));
  const total = lengths.reduce((a, b) => a + b, 0);
  const drawn = interpolate(frame, [10, 10 + 1.6 * fps], [0, total], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  let reached = 0;
  const peak = values.indexOf(Math.max(...values));
  const peakLabel = format(values[peak], chart.unit, decimalsOf(values[peak]));
  const circled = circling(frame, fps, 12 + 1.6 * fps, chart.circleAt);
  return (
    <Frame chart={chart}>
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        <Mark d={loopPath(xy[peak][0], xy[peak][1] - 34, Math.max(80, textWidth(peakLabel, 44) / 2 + CIRCLE_PAD), 62, seedOf(chart.title))} progress={circled} color={colors.text} width={5} opacity={0.9} />
        <line x1={LEFT} x2={LEFT + WIDTH} y1={y(min)} y2={y(min)} stroke={colors.line} strokeWidth={3} />
        <polyline
          points={xy.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke={colors.accent}
          strokeWidth={8}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={total}
          strokeDashoffset={total - drawn}
        />
        {chart.points.map((point, i) => {
          reached += lengths[i];
          const shown = drawn >= reached - 1;
          return (
            <g key={i} opacity={shown ? 1 : 0}>
              <circle cx={xy[i][0]} cy={xy[i][1]} r={12} fill={colors.accent} stroke={colors.background} strokeWidth={4} />
              <text x={xy[i][0]} y={xy[i][1] - 30} textAnchor="middle" fontFamily={fonts.display} fontWeight={800} fontSize={44} fill={colors.text}>
                {format(point.value, chart.unit, decimalsOf(point.value))}
              </text>
              <text x={xy[i][0]} y={y(min) + 50} textAnchor="middle" fontFamily={fonts.body} fontWeight={600} fontSize={28} fill={colors.muted}>
                {point.label}
              </text>
            </g>
          );
        })}
      </svg>
    </Frame>
  );
}

export function Chart({ chart }) {
  return chart.kind === "line" ? <LineChart chart={chart} /> : <BarChart chart={chart} />;
}
