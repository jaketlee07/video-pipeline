// Graphics for a number: a counter rolling up to it, a trend line climbing or
// crashing to it, a stack of money growing or draining, and a share filling.
import { Easing, interpolate, spring } from "remotion";
import { colors, fonts } from "../theme.js";
import { Caption, Figure, Note, RED, counted, fit, numberIn, progress, random, scaleOf, stacked, toneOf } from "./parts.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

// An odometer: each digit rolls into place, the last ones longest, then the
// caption. With `then`, a second line lands under the number once it's rolled:
// an old sum in today's dollars ("≈ $98,000 TODAY"), as the narration says it
// (so the claims log has checked it), never estimated here. g: { value: "$3.2 BILLION", then, label, note }.
export function Counter({ g, move, size }) {
  const k = scaleOf(size);
  const p = progress(move, { ease: Easing.out(Easing.quad) });
  const text = String(g.value);
  const digits = [...text];
  const h = 118 * k;
  const lift = progress(move, { delay: 0.2, seconds: 0.5 });
  const thenIn = progress(move, { delay: move.seconds * 0.95, seconds: 0.4 });
  // Digits roll in from the left, each a full turn plus its own value, so the
  // number reads like a counter landing, not a font flicker.
  let place = 0;
  const count = digits.filter((c) => /\d/.test(c)).length;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: size === "lower" ? "flex-end" : "center", alignItems: size === "corner" || size === "lower" ? "flex-start" : "center" }}>
      <div style={{ display: "flex", alignItems: "flex-end", height: h, overflow: "hidden" }}>
        {digits.map((c, i) => {
          if (!/\d/.test(c)) return <Figure key={i} size={h} style={{ height: h, opacity: Math.min(1, p * 3) }}>{c === " " ? " " : c}</Figure>;
          const order = place++;
          const share = interpolate(p, [(order / count) * 0.35, 0.6 + (order / count) * 0.4], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
          const target = Number(c) + 10;
          const at = target * share;
          return (
            // The column is as wide as the digit it lands on, so a narrow "1" leaves no gap.
            <div key={i} style={{ position: "relative", height: h }}>
              <Figure size={h} style={{ height: h, visibility: "hidden" }}>{c}</Figure>
              <div style={{ position: "absolute", top: 0, left: "50%", textAlign: "center", transform: `translate(-50%, ${-(at % 20) * h}px)` }}>
                {Array.from({ length: 20 }, (_, n) => (
                  <Figure key={n} size={h} style={{ height: h }}>
                    {n % 10}
                  </Figure>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {g.then && (
        <Figure size={h * 0.4} color={colors.text} style={{ marginTop: 10 * k, opacity: thenIn, transform: `translateY(${(1 - thenIn) * -10}px)` }}>
          {g.then}
        </Figure>
      )}
      <div style={{ marginTop: 18 * k, opacity: lift, transform: `translateY(${(1 - lift) * 14}px)`, textAlign: size === "corner" || size === "lower" ? "left" : "center" }}>
        <Caption size={34 * k}>{g.label}</Caption>
        <Note size={22 * k} style={{ marginTop: 6 }}>{g.note}</Note>
      </div>
    </div>
  );
}

// A line that climbs or crashes from `from` to `value`, drawn left to right, with a
// marker riding its tip and the end number landing beside it. With `points`
// (a real series, [[label, number], ...]) it draws those; otherwise it's a clean
// line between the two numbers, never invented wiggles.
export function Trend({ g, move, box, size }) {
  const k = scaleOf(size);
  const down = g.direction === "down";
  const color = toneOf(g.tone ?? (down ? "down" : "up"));
  const series = g.points?.length >= 2 ? g.points.map((x) => Number(x[1])) : [numberIn(g.from) ?? (down ? 100 : 20), numberIn(g.value) ?? (down ? 20 : 100)];
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const w = box.w;
  const h = box.h - 120 * k;
  const pad = 18 * k;
  // Room at the right for the end number beside the tip ("ABOUT $1B" is wider than "$1B").
  const room = Math.min(w * 0.5, Math.max(150 * k, 22 * k + 0.62 * 78 * k * String(g.value ?? "").length));
  const x = (i) => pad + (i / (series.length - 1)) * (w - pad * 2 - room);
  const y = (v) => pad + (1 - (v - lo) / (hi - lo || 1)) * (h - pad * 2);
  const p = progress(move, { ease: Easing.inOut(Easing.cubic) });
  // The line's length so far, as a share of its segments.
  const reach = p * (series.length - 1);
  const pts = [];
  for (let i = 0; i <= Math.floor(reach); i++) pts.push([x(i), y(series[i])]);
  if (reach < series.length - 1) {
    const i = Math.floor(reach);
    const f = reach - i;
    pts.push([x(i) + (x(i + 1) - x(i)) * f, y(series[i]) + (y(series[i + 1]) - y(series[i])) * f]);
  }
  const tip = pts.at(-1);
  const d = pts.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ");
  const area = `${d} L${tip[0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`;
  const land = progress(move, { delay: move.seconds * 0.85, seconds: 0.4 });
  return (
    <div style={{ position: "relative", width: w, height: box.h }}>
      <svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <defs>
          <linearGradient id={`trend-${g.seed ?? 0}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.35" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1={0} x2={w} y1={h * f} y2={h * f} stroke={colors.line} strokeWidth={1.5} strokeDasharray="4 8" />
        ))}
        <path d={area} fill={`url(#trend-${g.seed ?? 0})`} />
        <path d={d} fill="none" stroke={color} strokeWidth={7 * k} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={tip[0]} cy={tip[1]} r={11 * k} fill={color} stroke={colors.background} strokeWidth={4 * k} />
      </svg>
      {g.from && (
        // The starting number beside the first point, so the drop reads without the voice
        // (Six Flags: "ABOUT $1B" landed from an unlabeled dot, 2026-12-14). Above the
        // point when the line falls from it, below when it climbs: off the line's path.
        <div style={{ position: "absolute", left: x(0) + 26 * k, top: down ? y(series[0]) - 66 * k : y(series[0]) + 14 * k, opacity: progress(move, { seconds: 0.4 }) }}>
          <Figure size={52 * k} color={colors.text}>
            {g.from}
          </Figure>
        </div>
      )}
      <div style={{ position: "absolute", left: tip[0] + 22 * k, top: tip[1] - 46 * k, opacity: land, transform: `scale(${0.8 + 0.2 * land})`, transformOrigin: "0 50%" }}>
        <Figure size={78 * k} color={color}>
          {g.value}
        </Figure>
      </div>
      <div style={{ position: "absolute", left: 0, bottom: 0 }}>
        <Caption size={32 * k}>{g.label}</Caption>
        <Note size={21 * k} style={{ marginTop: 4 }}>{g.note}</Note>
      </div>
    </div>
  );
}

// Bills landing one on another into a stack (or, going down, lifting off and
// flying away), the amount counting beside it. g: { value: "$400K", label, note, direction }.
export function Money({ g, move, box, size }) {
  const k = scaleOf(size);
  const down = g.direction === "down";
  const n = 14;
  const rnd = random(`${g.value}${g.label}`);
  const bills = Array.from({ length: n }, () => ({ dx: (rnd() - 0.5) * 22 * k, tilt: (rnd() - 0.5) * 7 }));
  const p = progress(move, { ease: Easing.linear });
  const tall = stacked(size);
  const billW = tall ? Math.min(box.w * 0.75, 340 * k) : Math.min(box.w * 0.5, 300 * k);
  const billH = billW * 0.42;
  const step = Math.min(15 * k, ((tall ? box.h * 0.55 : box.h) - billH - 20) / n);
  const counting = progress(move);
  const textW = tall ? box.w : box.w - billW - 34 * k;
  // Going down, the stack's outline stays behind, dashed, where the money was.
  const gone = down ? interpolate(p, [0.15, 0.6], [0, 1], clamp) : 0;
  return (
    <div style={{ position: "relative", width: box.w, height: box.h, display: "flex", flexDirection: tall ? "column" : "row", alignItems: tall ? "flex-start" : "flex-end", justifyContent: tall ? "center" : "flex-start", gap: 34 * k }}>
      <div style={{ position: "relative", width: billW, height: billH + step * n, flex: "none" }}>
        {down && <div style={{ position: "absolute", left: 0, bottom: 0, width: billW, height: billH + step * (n - 1), border: `${3 * k}px dashed ${colors.muted}`, borderRadius: 8 * k, opacity: gone * 0.7 }} />}
        {bills.map((b, i) => {
          // Up: bill i lands at its share of the move. Down: the top bills leave first.
          const when = down ? (n - 1 - i) / n : i / n;
          const local = interpolate(p, [when * 0.85, when * 0.85 + 0.15], [0, 1], clamp);
          const there = down ? 1 - local : local;
          if (there <= 0.001) return null;
          const fall = down ? -local * 260 * k : (1 - there) * -220 * k;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: b.dx,
                bottom: i * step,
                width: billW,
                height: billH,
                borderRadius: 6 * k,
                background: "linear-gradient(135deg, #7FB685 0%, #5E9A68 55%, #4F8659 100%)",
                border: `${3 * k}px solid #3E6E48`,
                boxShadow: "0 6px 14px rgba(0,0,0,0.35)",
                transform: `translateY(${fall}px) rotate(${b.tilt + (down ? local * 25 : (1 - there) * 12)}deg)`,
                opacity: down ? 1 - local : Math.min(1, there * 3),
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div style={{ width: billH * 0.62, height: billH * 0.62, borderRadius: "50%", border: `${2.5 * k}px solid #3E6E48`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: fonts.figure, fontWeight: 800, fontSize: billH * 0.38, color: "#2F5A38" }}>$</div>
            </div>
          );
        })}
      </div>
      <div style={{ paddingBottom: 8 * k, maxWidth: textW }}>
        <Figure size={fit(g.value, textW, 92 * k)} color={down ? toneOf("down") : colors.accent}>
          {counted(g.value, down ? 1 : counting)}
        </Figure>
        <Caption size={30 * k} style={{ marginTop: 10 * k }}>
          {g.label}
        </Caption>
        <Note size={21 * k} style={{ marginTop: 4 }}>{g.note}</Note>
      </div>
    </div>
  );
}

// A ring (or, wide, a bar) filling to a share. g: { value: "18%", label, note }.
export function Share({ g, move, box, size }) {
  const k = scaleOf(size);
  const share = Math.max(0, Math.min(1, (numberIn(g.value) ?? 0) / (g.of ?? 100)));
  const p = progress(move, { ease: Easing.inOut(Easing.cubic) });
  const tall = stacked(size);
  const r = tall ? Math.min(box.w * 0.36, box.h * 0.28, 160 * k) : Math.min(box.h * 0.36, 130 * k);
  const textW = tall ? box.w : box.w - r * 2 - 40 * k;
  const sw = r * 0.28;
  const c = 2 * Math.PI * (r - sw / 2);
  const color = toneOf(g.tone);
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: tall ? "column" : "row", alignItems: tall ? "flex-start" : "center", gap: 40 * k, justifyContent: size === "corner" ? "flex-start" : "center" }}>
      <svg width={r * 2} height={r * 2} style={{ flex: "none", transform: "rotate(-90deg)" }}>
        <circle cx={r} cy={r} r={r - sw / 2} fill="none" stroke={colors.line} strokeWidth={sw} />
        <circle cx={r} cy={r} r={r - sw / 2} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={`${c * share * p} ${c}`} strokeLinecap="butt" />
      </svg>
      <div>
        <Figure size={fit(g.value, textW, 100 * k)} color={color}>
          {counted(g.value, p)}
        </Figure>
        <Caption size={30 * k} style={{ marginTop: 10 * k, maxWidth: textW }}>
          {g.label}
        </Caption>
        <Note size={21 * k} style={{ marginTop: 4, maxWidth: textW }}>
          {g.note}
        </Note>
      </div>
    </div>
  );
}

// A big arrow drawing itself along a stock-chart zigzag, up (green) or down (red),
// its head riding the tip and the change landing beside it. Over the picture it
// runs across most of the frame. g: { value: "-62%", direction: "up" | "down", label, note, tone }.
export function Arrow({ g, move, box, size }) {
  const k = scaleOf(size);
  const down = g.direction === "down" || /^[-−–]/.test(String(g.value ?? ""));
  const color = toneOf(g.tone ?? (down ? "down" : "up"));
  const tall = stacked(size);
  const rw = tall ? box.w : size === "over" ? box.w * 0.42 : box.w * 0.5;
  const rh = tall ? box.h * 0.5 : size === "over" ? box.h * 0.58 : box.h * 0.82;
  const sw = Math.max(10, Math.min(rw, rh) * 0.07);
  const head = sw * 2.6;
  const pad = head;
  const zig = [[0, 0.92], [0.3, 0.52], [0.46, 0.68], [1, 0.06]].map(([x, y]) => [pad + x * (rw - pad * 2), pad + (down ? 1 - y : y) * (rh - pad * 2)]);
  const p = progress(move, { ease: Easing.inOut(Easing.cubic) });
  const lens = zig.slice(1).map((q, i) => Math.hypot(q[0] - zig[i][0], q[1] - zig[i][1]));
  let left = p * lens.reduce((a, b) => a + b, 0);
  const pts = [zig[0]];
  let angle = 0;
  for (let i = 0; i < lens.length && left > 0; i++) {
    const f = Math.min(1, left / lens[i]);
    const [a, b] = [zig[i], zig[i + 1]];
    pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    left -= lens[i];
  }
  const tip = pts.at(-1);
  const d = pts.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ");
  const ax = (along, across) => [tip[0] + Math.cos(angle) * along - Math.sin(angle) * across, tip[1] + Math.sin(angle) * along + Math.cos(angle) * across];
  const tri = [ax(head * 0.7, 0), ax(-head * 0.3, head * 0.62), ax(-head * 0.3, -head * 0.62)].map((q) => q.map((v) => v.toFixed(1)).join(",")).join(" ");
  const land = progress(move, { delay: move.seconds * 0.8, seconds: 0.45 });
  const textW = tall ? box.w : box.w - rw - 30 * k;
  const shadow = size === "over" ? "0 3px 14px rgba(0,0,0,0.75)" : "none";
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: tall ? "column" : "row", alignItems: tall ? "flex-start" : down ? "flex-end" : "flex-start", justifyContent: "center", gap: 30 * k, paddingTop: size === "over" ? box.h * 0.12 : 0, paddingBottom: size === "over" ? box.h * 0.2 : 0 }}>
      <svg width={rw} height={rh} style={{ flex: "none", overflow: "visible", filter: `drop-shadow(0 ${8 * k}px ${16 * k}px rgba(0,0,0,0.45))` }}>
        <path d={d} fill="none" stroke={color} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round" />
        {p > 0.02 && <polygon points={tri} fill={color} />}
      </svg>
      <div style={{ maxWidth: textW, opacity: land, transform: `translateY(${(1 - land) * (down ? -16 : 16)}px)`, textShadow: shadow }}>
        <Figure size={fit(g.value, textW, 120 * k)} color={color}>
          {counted(g.value, land)}
        </Figure>
        <Caption size={32 * k} style={{ marginTop: 10 * k }}>
          {g.label}
        </Caption>
        <Note size={21 * k} color={size === "over" ? colors.overlay : colors.muted} style={{ marginTop: 4 }}>
          {g.note}
        </Note>
      </div>
    </div>
  );
}

// A dial whose needle swings up to the number, overshooting a little and
// settling; the arc fills behind it. With `limit` a red mark shows the line it
// shouldn't cross (`limitLabel`), and the fill turns red past it.
// g: { value: "68 MW", of: 100 (the dial's top), min (default 0), limit, limitLabel, label, note }.
export function Gauge({ g, move, box, size }) {
  const k = scaleOf(size);
  const tall = stacked(size);
  const lo = g.min ?? 0;
  const hi = g.of ?? 100;
  const share = (x) => Math.max(0, Math.min(1, (x - lo) / (hi - lo || 1)));
  const want = share(numberIn(g.value) ?? 0);
  const swing = spring({ frame: move.frame, fps: move.fps, config: { damping: 9, mass: 0.9, stiffness: 55 } });
  const now = Math.min(1.02, want * swing);
  const r = tall ? Math.min(box.w * 0.46, box.h * 0.36, 210 * k) : Math.min(box.h * 0.7, box.w * 0.3, 175 * k);
  const sw = r * 0.17;
  const cx = r + 6 * k;
  const cy = r + 30 * k;
  const pt = (s, rad) => [cx - Math.cos(s * Math.PI) * rad, cy - Math.sin(s * Math.PI) * rad];
  const arc = (s, rad) => {
    const [x, y] = pt(s, rad);
    return `M${cx - rad},${cy} A${rad},${rad} 0 0 1 ${x.toFixed(1)},${y.toFixed(1)}`;
  };
  const limit = g.limit != null ? share(g.limit) : null;
  const over = limit != null && now > limit;
  const color = over ? RED : toneOf(g.tone);
  const [nx, ny] = pt(now, r * 0.8);
  const textW = tall ? box.w : box.w - (cx + r + 6 * k) - 36 * k;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: tall ? "column" : "row", alignItems: tall ? "flex-start" : "center", gap: 36 * k, justifyContent: size === "corner" ? "flex-start" : "center" }}>
      <svg width={cx * 2} height={cy + 20 * k} style={{ flex: "none", overflow: "visible", filter: "drop-shadow(0 10px 20px rgba(0,0,0,0.4))" }}>
        <path d={arc(1, r - sw / 2)} fill="none" stroke={colors.line} strokeWidth={sw} />
        {now > 0.002 && <path d={arc(now, r - sw / 2)} fill="none" stroke={color} strokeWidth={sw} />}
        {Array.from({ length: 11 }, (_, i) => {
          const [x1, y1] = pt(i / 10, r - sw - 8 * k);
          const [x2, y2] = pt(i / 10, r - sw - (i % 5 ? 20 : 32) * k);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={colors.muted} strokeWidth={(i % 5 ? 2.5 : 4) * k} strokeLinecap="round" />;
        })}
        {limit != null && (
          <g>
            <line x1={pt(limit, r + 6 * k)[0]} y1={pt(limit, r + 6 * k)[1]} x2={pt(limit, r - sw - 6 * k)[0]} y2={pt(limit, r - sw - 6 * k)[1]} stroke={RED} strokeWidth={6 * k} strokeLinecap="round" />
            {g.limitLabel && (
              <text x={pt(limit, r + 16 * k)[0]} y={pt(limit, r + 16 * k)[1]} textAnchor={limit < 0.4 ? "end" : limit > 0.6 ? "start" : "middle"} fill={RED} style={{ fontFamily: fonts.display, fontWeight: 700, fontSize: 26 * k, textTransform: "uppercase" }}>
                {g.limitLabel}
              </text>
            )}
          </g>
        )}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={colors.text} strokeWidth={8 * k} strokeLinecap="round" />
        <circle cx={cx} cy={cy} r={14 * k} fill={color} stroke={colors.text} strokeWidth={4 * k} />
      </svg>
      <div style={{ maxWidth: textW }}>
        <Figure size={fit(g.value, textW, 96 * k)} color={color}>
          {counted(g.value, Math.min(1, swing))}
        </Figure>
        <Caption size={30 * k} style={{ marginTop: 10 * k }}>
          {g.label}
        </Caption>
        <Note size={21 * k} style={{ marginTop: 4 }}>{g.note}</Note>
      </div>
    </div>
  );
}
