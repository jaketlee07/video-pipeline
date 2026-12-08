// Where a line chart's points sit, and, for a line drawn in steps, when it reaches
// each one: shared by remotion/scenes/Chart.jsx and src/sfx.mjs, so the sounds
// land on the drawing.
//
// A point may carry `x` (a year, say 2008.5): when every point has one, they sit
// by it, so 1999, 2002 and 2008 aren't drawn as evenly spaced as 2008, 2020 and
// 2026. A chart with `steps` draws in steps instead of one sweep: a point with
// `at` (seconds into the scene, its words) is reached as it's said, one marked
// `shown: "before"` is already there (the chart carries on from an earlier
// scene), and one marked `shown: "hidden"` only sets the axes for later. A
// `marker` ({ x, label, at }) is a dated line across the chart ("RANDALL PARK
// CLOSES · 2009").

// A line drawn in one go takes this long, in seconds.
export const SWEEP_SECONDS = 1.6;

// Each point's place along the axis, 0 to 1, and the same for any `x`.
export function linePlaces(chart) {
  const points = chart.points;
  const byX = points.every((p) => typeof p.x === "number");
  const raw = points.map((p, i) => (byX ? p.x : i));
  const lo = Math.min(...raw);
  const hi = Math.max(...raw);
  const at = (v) => (hi > lo ? (v - lo) / (hi - lo) : 0);
  return { places: raw.map(at), placeOf: (x) => (byX ? at(x) : null) };
}

// For a chart with `steps`, in frames: when the line reaches each point (`reach`,
// Infinity for a hidden one) and starts towards it (`from`), which point is
// circled and when, and when the marker comes in.
export function steppedLine(chart, fps) {
  const points = chart.points;
  const { places } = linePlaces(chart);
  const sweep = SWEEP_SECONDS * fps;
  // Points neither already shown nor on a cue share one sweep, by distance.
  const free = points.map((p) => !p.shown && p.at == null);
  const freeLength = points.reduce((sum, p, i) => sum + (free[i] && i > 0 ? places[i] - places[i - 1] : 0), 0) || 1;
  const reach = [];
  const from = [];
  let prev = 0;
  for (const [i, p] of points.entries()) {
    if (p.shown === "hidden") {
      reach.push(Infinity);
      from.push(Infinity);
      continue;
    }
    if (p.shown === "before") {
      reach.push(0);
      from.push(0);
      continue;
    }
    if (p.at != null) {
      const r = Math.max(prev, Math.round(p.at * fps));
      reach.push(r);
      from.push(Math.max(prev, r - Math.round(0.7 * fps)));
      prev = r;
      continue;
    }
    const start = Math.max(prev, 10);
    const r = Math.round(start + ((i > 0 ? places[i] - places[i - 1] : 0) / freeLength) * sweep);
    reach.push(r);
    from.push(start);
    prev = r;
  }
  const shown = reach.filter((r) => r !== Infinity).length;
  const circled = Math.max(0, shown - 1);
  const circleFrame = Math.max(12, reach[circled] + 6);
  const m = chart.marker;
  const markerFrame = !m ? null : m.shown === "before" ? 0 : m.at != null ? Math.round(m.at * fps) : Math.max(12, prev + 4);
  return { reach, from, shown, circled, circleFrame, markerFrame };
}
