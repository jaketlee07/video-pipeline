import { geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import us from "us-atlas/counties-albers-10m.json";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BOTTOM_SPACE, colors, fonts, lookStyle } from "../theme.js";
import { W, H } from "../screen.js";

// A bar map (`map.style` "bars", from src/graphics.mjs): the map lies flat, then
// tilts toward the horizon, and a bar rises from each place as the narrator says
// its number (`at`, in frames; one with none rises in turn, west to east), its
// height the place's number. The bar marked "accent" is the one that matters,
// "danger" one that loses out. When every place is in one state, the map closes in
// on that state. Plain CSS 3D, like the buildings (Build.jsx): each bar is four
// walls stood on the edges of its base and a top.

const path = geoPath();
const STATES = feature(us, us.objects.states).features;
const NATION = path(feature(us, us.objects.nation));
const STATE_LINES = path(mesh(us, us.objects.states, (a, b) => a !== b));
const US_BOX = [0, 0, 975, 610];

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const ease = Easing.inOut(Easing.cubic);
// The tallest bar, and the shortest a bar with any number can be, in pixels.
const TALLEST = 330;
const LEAST = 26;
const BASE = 30;
const VIEW_H = H - BOTTOM_SPACE;
// A longer lens than the aerials' (screen.js), so bars near the edges of a
// country-wide map stand up straight instead of leaning out.
const PERSPECTIVE = 2600;

const TONE = { accent: colors.accent, danger: colors.danger, plain: "#8C97AB" };

// Where a point on the plane, `z` above it, lands on screen under the plane's
// transform (scale, then turn, then tilt, about the frame's center) and the
// perspective. The labels are drawn flat over the scene at these points: text
// inside the 3D scene came out edge-on.
function lift(x, y, z, tilt, turn, zoom, shift) {
  const [t, r] = [(tilt * Math.PI) / 180, (turn * Math.PI) / 180];
  const [px, py, pz] = [(x - W / 2) * zoom, (y - H / 2) * zoom, z * zoom];
  const [u, v] = [px * Math.cos(r) - py * Math.sin(r), px * Math.sin(r) + py * Math.cos(r)];
  const [vy, vz] = [v * Math.cos(t) - pz * Math.sin(t), v * Math.sin(t) + pz * Math.cos(t)];
  const k = PERSPECTIVE / (PERSPECTIVE - vz);
  return [W / 2 + u * k, H / 2 + (vy + shift) * k];
}

// Each shown bar's label over its top, tallest first; one that would cover a label
// already placed goes beside its bar instead, on whichever side is clear.
function placed(bars, tilt, turn, zoom, shift) {
  const boxes = [];
  const out = [];
  const size = (b) => {
    const big = b.tone !== "plain";
    const w = Math.max((b.display ?? "").length * (big ? 30 : 22), (b.label ?? "").length * (big ? 17 : 14)) + 20;
    return [w, big ? 110 : 84];
  };
  const hits = ([x0, y0, x1, y1]) => boxes.some(([a0, b0, a1, b1]) => x0 < a1 && a0 < x1 && y0 < b1 && b0 < y1);
  // The bars themselves, so a label doesn't sit over another bar.
  const bodies = bars.map((b) => {
    const [x, top] = lift(b.x, b.y, b.height, tilt, turn, zoom, shift);
    const [, bottom] = lift(b.x, b.y, 0, tilt, turn, zoom, shift);
    return { b, box: [x - 24, top, x + 24, bottom] };
  });
  const clear = (box, own) => !hits(box) && !bodies.some(({ b, box: [a0, b0, a1, b1] }) => b !== own && box[0] < a1 && a0 < box[2] && box[1] < b1 && b0 < box[3]);
  for (const b of [...bars].filter((b) => b.shown).sort((p, q) => q.height - p.height)) {
    const [x, y] = lift(b.x, b.y, b.height, tilt, turn, zoom, shift);
    const [base] = lift(b.x, b.y, 0, tilt, turn, zoom, shift);
    const [w, h] = size(b);
    const tries = [{ side: null, box: [x - w / 2, y - 10 - h, x + w / 2, y - 10], x, y }];
    for (const gap of [34, 100]) {
      for (const drop of [10, 70]) {
        tries.push({ side: "right", box: [base + gap, y + drop, base + gap + w, y + drop + h], x: base + gap, y: y + drop + h });
        tries.push({ side: "left", box: [base - gap - w, y + drop, base - gap, y + drop + h], x: base - gap, y: y + drop + h });
      }
    }
    const pick = tries.find((t) => clear(t.box, b)) ?? tries.find((t) => !hits(t.box)) ?? tries[0];
    boxes.push(pick.box);
    out.push({ b, x: pick.x, y: pick.y, side: pick.side, top: [x, y], h });
  }
  return out;
}

function Label({ x, y, side, color, label, display, shown, big }) {
  const anchor = side === "right" ? "0%" : side === "left" ? "-100%" : "-50%";
  return (
    <div style={{ position: "absolute", left: x, top: y - 10, transform: `translate(${anchor}, -100%) translateY(${(1 - shown) * 14}px)`, textAlign: side ?? "center", whiteSpace: "nowrap", opacity: shown }}>
      {display && <div style={{ fontFamily: fonts.figure, fontWeight: 800, fontSize: big ? 64 : 46, lineHeight: 1, color: colors.text, textShadow: "0 3px 12px rgba(0,0,0,0.85)" }}>{display}</div>}
      {label && <div style={{ marginTop: 4, fontFamily: fonts.body, fontWeight: 700, fontSize: big ? 26 : 21, letterSpacing: 2, color: big ? color : colors.muted, textTransform: lookStyle.caps, textShadow: "0 2px 8px rgba(0,0,0,0.9)" }}>{label}</div>}
    </div>
  );
}

// A colour lit by which way its wall faces (the light from the upper left).
function shade(hex, angle) {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  const k = 0.62 + 0.3 * Math.cos(angle - 2.4);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(Math.min(255, v * k)));
  return `rgb(${c.join(", ")})`;
}

function Bar({ x, y, height, color }) {
  const half = BASE / 2;
  const corners = [
    [x - half, y - half],
    [x + half, y - half],
    [x + half, y + half],
    [x - half, y + half],
  ];
  return (
    <>
      {/* Its shadow, cast to the lower right. */}
      <div style={{ position: "absolute", left: x - half, top: y - half, width: BASE + height * 0.35, height: BASE, background: "rgba(0,0,0,0.4)", filter: "blur(6px)", transformOrigin: "0 50%", transform: "skewX(-30deg)", opacity: Math.min(1, height / 60) }} />
      {height > 0.5 &&
        corners.map(([px, py], i) => {
          const [qx, qy] = corners[(i + 1) % 4];
          const angle = Math.atan2(qy - py, qx - px);
          return <div key={i} style={{ position: "absolute", left: px, top: py, width: BASE + 0.5, height, transformOrigin: "top left", transform: `rotateZ(${angle}rad) rotateX(90deg)`, background: shade(color, angle) }} />;
        })}
      {height > 0.5 && <div style={{ position: "absolute", left: x - half, top: y - half, width: BASE, height: BASE, transform: `translateZ(${height + 0.5}px)`, background: color, boxShadow: "inset 0 0 0 2px rgba(255,255,255,0.35)" }} />}
    </>
  );
}

export function BarMap({ map }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const state = map.region ? STATES.find((s) => s.id === map.region) : null;
  // The view: the state with all its places, or the country, with room around.
  const [[sx0, sy0], [sx1, sy1]] = state ? path.bounds(state) : [US_BOX.slice(0, 2), US_BOX.slice(2)];
  const xs = map.bars.map((b) => b.x);
  const ys = map.bars.map((b) => b.y);
  const box = [Math.min(sx0, ...xs), Math.min(sy0, ...ys), Math.max(sx1, ...xs), Math.max(sy1, ...ys)];
  const k = Math.min((W * 0.8) / (box[2] - box[0]), (VIEW_H * 0.74) / (box[3] - box[1]));
  const [cx, cy] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  // Where a map point sits on the plane, which is the frame's size.
  const at = (x, y) => [W / 2 + (x - cx) * k, H / 2 - 30 + (y - cy) * k];

  // The camera: flat on the familiar map, then tilting toward the horizon and
  // turning slowly, closing in as it tilts (a tilted map looks smaller) and
  // lowering the map, so the bars have room above it.
  const tilted = interpolate(frame, [0.3 * fps, 1.5 * fps], [0, 1], { ...clamp, easing: ease });
  const tilt = 6 + 46 * tilted;
  const turn = interpolate(frame, [0, durationInFrames], [-5, 4], clamp);
  const zoom = (1 + 0.28 * tilted) * interpolate(frame, [0, durationInFrames], [1, 1.05], clamp);
  const shift = 90 * tilted;

  // Each bar rises when its number is said, or in turn from west to east.
  const order = [...map.bars].sort((a, b) => a.x - b.x);
  const riseAt = (b) => b.at ?? Math.round(1.2 * fps + order.indexOf(b) * 0.45 * fps);
  const top = Math.max(...map.bars.map((b) => Math.abs(b.value)));
  // Many bars: only the ones that matter, and the tallest three, carry words.
  const tallest = [...map.bars].sort((a, b) => b.value - a.value).slice(0, 3);
  const worded = (b) => map.bars.length <= 7 || b.tone !== "plain" || tallest.includes(b);
  const thin = { fill: "none", vectorEffect: "non-scaling-stroke" };
  const titleIn = interpolate(frame, [0.2 * fps, 0.7 * fps], [0, 1], clamp);
  const bars = order.map((b) => {
    const rise = spring({ frame: frame - riseAt(b), fps, config: { damping: 15, stiffness: 70 } });
    const [x, y] = at(b.x, b.y);
    return {
      ...b,
      x,
      y,
      color: TONE[b.tone] ?? TONE.plain,
      height: (LEAST + (Math.abs(b.value) / (top || 1)) * (TALLEST - LEAST)) * Math.max(0, rise),
      shown: worded(b) ? interpolate(frame - riseAt(b), [6, 16], [0, 1], clamp) : 0,
    };
  });

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, perspective: PERSPECTIVE, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          transformStyle: "preserve-3d",
          transformOrigin: `${W / 2}px ${H / 2}px`,
          transform: `translateY(${shift}px) rotateX(${tilt}deg) rotateZ(${turn}deg) scale3d(${zoom}, ${zoom}, ${zoom})`,
        }}
      >
        <svg width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          <g transform={`translate(${W / 2 - cx * k} ${H / 2 - 30 - cy * k}) scale(${k})`}>
            <path d={NATION} fill={state ? colors.background : colors.land} stroke={colors.mapNation} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
            {state && <path d={path(state)} fill={colors.land} />}
            <path d={STATE_LINES} stroke={colors.mapState} strokeWidth={state ? 1.5 : 2} {...thin} />
            {state && <path d={path(state)} stroke={colors.mapNation} strokeWidth={3} {...thin} />}
          </g>
        </svg>
        {bars.map((b, i) => <Bar key={i} x={b.x} y={b.y} height={b.height} color={b.color} />)}
      </div>
      {placed(bars, tilt, turn, zoom, shift).map(({ b, x, y, side, top: [tx, ty], h }, i) => (
        <div key={i}>
          {/* A label set beside its bar points back to the bar's top. */}
          {side && (
            <svg width={W} height={H} style={{ position: "absolute", inset: 0, opacity: b.shown }}>
              <line x1={x + (side === "right" ? -8 : 8)} y1={y - 10 - h / 2} x2={tx} y2={ty} stroke={b.color} strokeWidth={3} strokeLinecap="round" />
            </svg>
          )}
          <Label x={x} y={y} side={side} color={b.color} label={b.label} display={b.display} shown={b.shown} big={b.tone !== "plain"} />
        </div>
      ))}
      {/* On its own layer: closed in on one state, the map's plane was painted over it
          (the power bill video, 2026-12-31). */}
      {map.title && (
        <div style={{ position: "absolute", left: 70, top: 56, zIndex: 1, transform: "translateZ(0)", opacity: titleIn, fontFamily: fonts.display, fontWeight: 800, fontSize: 52, letterSpacing: 2, color: colors.muted, textTransform: lookStyle.caps }}>{map.title}</div>
      )}
    </AbsoluteFill>
  );
}
