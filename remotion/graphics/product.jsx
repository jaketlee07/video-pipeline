// A real product cut into slices, each as deep as its share of the price, with
// what it comes to and who gets it beside it. The same product can come back
// through a video with a little more of it named each time.
import { Easing, Img, spring, staticFile } from "remotion";
import { colors, fonts, lookStyle } from "../theme.js";
import { Caption, Figure, Note, fit, progress, scaleOf } from "./parts.jsx";

// A plain carton, for a sample with no photo of a product.
function Carton({ w, h }) {
  return (
    <div style={{ width: w, height: h, background: "linear-gradient(160deg, #3FA66B 0%, #2C7F51 60%, #226642 100%)", position: "relative", overflow: "hidden" }}>
      <div style={{ position: "absolute", left: "8%", top: "6%", width: "48%", height: "5%", background: "rgba(255,255,255,0.85)" }} />
      <div style={{ position: "absolute", left: 0, top: "18%", width: "100%", height: "42%", background: "rgba(255,255,255,0.16)" }} />
      <div style={{ position: "absolute", left: "16%", top: "64%", width: w * 0.42, height: w * 0.42, borderRadius: "50%", background: "#4A2F22" }} />
      <div style={{ position: "absolute", left: "46%", top: "68%", width: w * 0.42, height: w * 0.42, borderRadius: "50%", background: "#5C3B2B" }} />
    </div>
  );
}

// The slices' labels, kept in order and apart: each as near its slice's middle as
// the ones around it allow, within `top` and `bottom`.
export function spread(middles, gap, top, bottom) {
  const ys = [...middles];
  for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], i ? ys[i - 1] + gap : top + gap / 2);
  for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i < ys.length - 1 ? ys[i + 1] - gap : bottom - gap / 2);
  return ys;
}

// g: { image, ratio, credit, label, note, total: "$5",
//      parts: [{ name, value, share, key, open, now, on }] }, top to bottom.
// A part with only a `share` is still whole; `open` is dark with a question mark;
// one with a name and a value is cut and slid out, the `key` one furthest, in
// amber. A share of 0 is an empty slot. When some parts are marked `now`, only
// those move, each at its own `on` (seconds from the start) when it has one, and
// the rest are out already; with `still`, all of them are.
export function Product({ g, move, box, size }) {
  const full = size === "full";
  // Full screen the product fills the height, so its words run smaller than a card's.
  const k = full ? 1.3 : scaleOf(size);
  const parts = (g.parts ?? []).slice(0, 6);
  const share = (p) => Math.max(0, Number(p.share) || 0);
  const whole = parts.reduce((s, p) => s + share(p), 0) || 100;
  const named = (p) => Boolean(p.name && p.value && !p.open);
  const moves = (p) => named(p) || p.open;
  const some = parts.some((p) => p.now);
  const landing = g.still ? [] : parts.filter((p) => moves(p) && (!some || p.now));
  const each = (g.seconds ?? Math.min(3, Math.max(move.seconds, landing.length * 0.7))) / Math.max(1, landing.length);
  const at = (p) => (p.on != null ? p.on : 0.35 + landing.indexOf(p) * each);
  const out = (p) => {
    if (!moves(p)) return 0;
    if (!landing.includes(p)) return 1;
    return spring({ frame: Math.max(0, move.frame - (at(p) + 0.22) * move.fps), fps: move.fps, config: { damping: 16, mass: 0.7, stiffness: 120 } });
  };
  const pulled = parts.map(out);
  const keyIn = Math.max(0, ...parts.map((p, i) => (p.key && named(p) ? pulled[i] : 0)));

  const slot = 14 * k;
  const gap = 13 * k;
  const slide = (p) => (p.key ? 58 : 18) * k;
  const head = g.label ? 60 * k : 0;
  const foot = (g.note ? 46 * k : 0) + (g.credit ? 26 * k : 0);
  const ratio = g.ratio ?? 0.6;
  const spare = parts.length * gap + parts.filter((p) => !share(p)).length * slot;
  const labelMin = (full ? 420 : 250) * k;
  const h = Math.min(box.h - head - foot - spare - 16 * k, (box.w - labelMin) / ratio);
  const w = h * ratio;
  // Everything that could ever slide out has its room from the start, so nothing
  // jumps when the product comes back with more of it cut.
  const textX = w + 58 * k + 44 * k;
  const textMax = Math.min(box.w - textX, full ? 620 * k : box.w);
  const stageH = h + spare;

  // Each slice's top: the ones above it, and a gap where either side has moved.
  const tops = [];
  let y = 0;
  let from = 0;
  const cuts = [];
  parts.forEach((p, i) => {
    const deep = share(p) ? (share(p) / whole) * h : slot * pulled[i];
    const opened = (q, n) => (named(q) ? pulled[n] : 0);
    if (i) y += gap * Math.max(opened(parts[i - 1], i - 1), opened(p, i));
    tops.push({ top: y, deep, from });
    if (i) cuts.push(y);
    y += deep;
    from += share(p) ? deep : 0;
  });
  const lift = (stageH - y) / 2;

  const tagged = parts.map((p, i) => ({ p, i })).filter(({ p }) => named(p));
  const big = full ? 1.35 : 1;
  const row = Math.min(104 * k * big, stageH / Math.max(1, tagged.length));
  // Full screen, the names run larger: at phone width they have to read too.
  const figure = Math.min(row * 0.56, ...tagged.map(({ p }) => fit(p.value, textMax, (full ? 72 : 64) * k * big)));
  const nameSize = Math.min(row * (full ? 0.34 : 0.28), ...tagged.map(({ p }) => fit(p.name, textMax, (full ? 44 : 30) * k * big)));
  // The box and its words are centred together, by every name it will ever show.
  const textW = full ? Math.min(textMax, Math.max(260 * k, ...parts.map((p) => Math.max(String(p.name ?? "").length * nameSize * 0.5, String(p.value ?? "").length * figure * 0.5)))) : textMax;
  const rows = spread(tagged.map(({ i }) => lift + tops[i].top + tops[i].deep / 2), row, 0, stageH);

  // Open slices side by side are one dark piece, with one question mark.
  const runs = [];
  parts.forEach((p, i) => {
    if (!p.open) return;
    const last = runs.at(-1);
    if (last && last.end === i - 1) last.end = i;
    else runs.push({ start: i, end: i });
  });

  const enter = g.held ? 1 : progress(move, { seconds: 0.4 });
  const picture = g.image ? <Img src={staticFile(g.image)} style={{ width: w, height: h, display: "block" }} /> : <Carton w={w} h={h} />;

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: full ? "center" : "flex-start", gap: 16 * k }}>
      {g.label && <Caption size={full ? 36 * k : fit(g.label, box.w, 32 * k)}>{g.label}</Caption>}
      <div style={{ position: "relative", flex: "none", width: textX + textW, height: stageH, opacity: Math.min(1, enter * 2), transform: `translateY(${(1 - enter) * 40 * k}px)` }}>
        {parts.map((p, i) => {
          const { top, deep, from: start } = tops[i];
          const x = named(p) ? slide(p) * pulled[i] : 0;
          const hot = p.key && named(p);
          if (!share(p))
            return <div key={i} style={{ position: "absolute", left: x, top: lift + top, width: w, height: deep, boxSizing: "border-box", border: `${2.5 * k}px dashed ${hot ? colors.accent : colors.muted}`, opacity: pulled[i] }} />;
          const dark = p.open ? 0.78 * pulled[i] : hot ? 0 : 0.5 * keyIn;
          return (
            <div key={i} style={{ position: "absolute", left: x, top: lift + top, width: w, height: deep + 0.6, overflow: "hidden", boxShadow: named(p) && pulled[i] > 0.02 ? `0 ${10 * k}px ${22 * k}px rgba(0, 0, 0, ${0.45 * pulled[i]})` : `0 ${18 * k}px ${40 * k}px rgba(0, 0, 0, 0.35)` }}>
              <div style={{ position: "absolute", left: 0, top: -start }}>{picture}</div>
              <div style={{ position: "absolute", inset: 0, background: colors.background, opacity: dark }} />
              {hot && <div style={{ position: "absolute", inset: 0, boxShadow: `inset 0 0 0 ${5 * k * pulled[i]}px ${colors.accent}` }} />}
            </div>
          );
        })}
        {/* The blade: a bright line across the box just before a slice comes out. */}
        {landing.filter((p) => named(p) && share(p)).map((p) => {
          const i = parts.indexOf(p);
          const across = progress(move, { delay: at(p), seconds: 0.22, ease: Easing.inOut(Easing.quad) });
          if (across <= 0 || pulled[i] > 0.9) return null;
          const edges = [i ? tops[i].top : null, i < parts.length - 1 ? tops[i].top + tops[i].deep : null].filter((e) => e != null);
          return edges.map((e) => <div key={`${i}-${e}`} style={{ position: "absolute", left: -18 * k, top: lift + e - 2 * k, width: (w + 36 * k) * across, height: 4 * k, background: colors.accent, opacity: 1 - pulled[i] }} />);
        })}
        {runs.map(({ start, end }) => {
          const top = tops[start].top;
          const deep = tops[end].top + tops[end].deep - top;
          const p = pulled[start];
          return (
            <div key={`q${start}`} style={{ position: "absolute", left: 0, top: lift + top, width: w, height: deep, display: "flex", alignItems: "center", justifyContent: "center", opacity: p, transform: `scale(${0.7 + 0.3 * p})` }}>
              <Figure size={Math.min(deep * 0.8, w * 0.8, 190 * k)}>?</Figure>
            </div>
          );
        })}
        {tagged.map(({ p, i }, n) => {
          const hot = Boolean(p.key);
          const quiet = keyIn > 0 && !hot;
          const mid = lift + tops[i].top + tops[i].deep / 2;
          const x0 = w + slide(p) * pulled[i] + 6 * k;
          const x1 = textX - 12 * k;
          return (
            <div key={`t${i}`} style={{ opacity: pulled[i] * (quiet ? 1 - 0.12 * keyIn : 1) }}>
              <svg width={x1 - x0} height={stageH} style={{ position: "absolute", left: x0, top: 0, overflow: "visible" }}>
                <polyline points={`0,${mid} ${(x1 - x0) * 0.45},${mid} ${(x1 - x0) * 0.7},${rows[n]} ${x1 - x0},${rows[n]}`} fill="none" stroke={hot ? colors.accent : colors.muted} strokeWidth={2.5 * k} />
              </svg>
              <div style={{ position: "absolute", left: textX, top: rows[n] - row / 2, height: row, display: "flex", flexDirection: "column", justifyContent: "center", gap: 5 * k }}>
                <Figure size={figure} color={hot ? colors.accent : colors.text}>{p.value}</Figure>
                <div style={{ fontFamily: fonts.display, fontWeight: 700, fontSize: nameSize, lineHeight: 1, textTransform: lookStyle.caps, color: hot ? colors.text : colors.muted, whiteSpace: "nowrap" }}>{p.name}</div>
              </div>
            </div>
          );
        })}
        {g.total && (
          <div style={{ position: "absolute", left: -78 * k, top: lift - 18 * k, width: 96 * k, height: 96 * k, borderRadius: "50%", background: colors.accent, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 ${8 * k}px ${20 * k}px rgba(0, 0, 0, 0.4)`, transform: `rotate(-8deg) scale(${enter})` }}>
            <Figure size={fit(g.total, 70 * k, 50 * k)} color={colors.ink}>{g.total}</Figure>
          </div>
        )}
      </div>
      <Note size={21 * k}>{g.note}</Note>
      {g.credit && <Note size={14 * k} style={{ opacity: 0.8 }}>{g.credit}</Note>}
    </div>
  );
}
