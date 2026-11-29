// Hand-drawn marks: loose circles, underlines and highlighter swipes that draw
// themselves on, like someone marking up the frame with a pen. Shapes are
// jittered from a seed, so every mark looks hand-made but renders the same each
// time.

// A small seeded random number generator (mulberry32).
function random(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// A seed from any text, so the same content always gets the same wobble.
export function seedOf(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// A smooth path through points (Catmull-Rom as cubic Béziers).
function smooth(points) {
  let d = `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

// A pen circle around (cx, cy): a smooth oval, slightly tilted and never quite
// round, going a little past one turn so the end overlaps the start just outside
// it. No wobble along the way: lumps read as sloppy, not hand-made.
export function loopPath(cx, cy, rx, ry, seed) {
  const rand = random(seed);
  const start = -2.4 + rand() * 0.5;
  const turn = Math.PI * 2 * (1.05 + rand() * 0.04);
  const squash = 1 + (rand() - 0.5) * 0.06;
  const tilt = (rand() - 0.5) * 0.12;
  const points = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    const a = start + turn * t;
    const drift = 1 + t * 0.035;
    const [x, y] = [Math.cos(a) * rx * drift * squash, Math.sin(a) * ry * drift / squash];
    points.push([cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  return smooth(points);
}

// A pen line from (x1, y) to (x2, y): nearly straight, with only the slight bow
// and tilt of a quick stroke (a few pixels at most), so it never runs into the
// words above or below.
export function strokePath(x1, x2, y, seed) {
  const rand = random(seed);
  const length = Math.abs(x2 - x1);
  const bow = (0.4 + rand() * 0.6) * Math.min(2.5, length * 0.006);
  const tilt = (rand() - 0.5) * Math.min(3, length * 0.006);
  const points = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    points.push([x1 + (x2 - x1) * t, y + Math.sin(t * Math.PI) * bow + (t - 0.5) * tilt]);
  }
  return smooth(points);
}

// One mark, drawn on as `progress` goes from 0 to 1. Use cap="butt" for marks
// stretched to fit (preserveAspectRatio="none"), where round ends would stretch too.
export function Mark({ d, progress, color, width = 6, opacity = 1, cap = "round" }) {
  if (progress <= 0) return null;
  return (
    <path
      d={d}
      pathLength={1}
      strokeDasharray="1 1"
      strokeDashoffset={1 - Math.min(1, progress)}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap={cap}
      strokeLinejoin="round"
      opacity={opacity}
    />
  );
}
