// Graphics for time: a calendar whose days get crossed off (or whose pages flip
// through months or years), a clock whose hands sweep, and a timeline ribbon whose
// dates land one by one.
import { Easing, interpolate } from "remotion";
import { colors, fonts } from "../theme.js";
import { Caption, Figure, Note, counted, fit, numberIn, progress, scaleOf, stacked } from "./parts.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// A wall calendar. With `pages` (a list of what each page says: months, years) its
// pages flip from the first to the last; otherwise a month grid whose days are
// crossed off in amber, up to the number in `value` ("47 DAYS"), the count beside it.
export function Calendar({ g, move, box, size }) {
  const k = scaleOf(size);
  const p = progress(move, { ease: Easing.inOut(Easing.quad) });
  const tall = stacked(size);
  const cw = tall ? Math.min(box.w * 0.7, box.h * 0.5, 330 * k) : Math.min(box.h * 0.92, 300 * k, box.w * 0.42);
  const ch = cw * 1.08;
  const head = ch * 0.22;
  const pages = g.pages?.length ? g.pages : null;
  const card = (children, key, style) => (
    <div key={key} style={{ position: "absolute", inset: 0, borderRadius: 10 * k, background: colors.paper, overflow: "hidden", boxShadow: "0 10px 24px rgba(0,0,0,0.4)", ...style }}>
      <div style={{ height: head, background: colors.danger, display: "flex", alignItems: "center", justifyContent: "center", gap: cw * 0.22 }}>
        {[0, 1].map((i) => (
          <div key={i} style={{ width: 12 * k, height: 12 * k, borderRadius: "50%", background: colors.paper, opacity: 0.85 }} />
        ))}
      </div>
      {children}
    </div>
  );
  let face;
  if (pages) {
    const at = p * (pages.length - 1);
    const i = Math.min(pages.length - 1, Math.floor(at));
    const flip = at - i;
    face = (
      <div style={{ position: "relative", width: cw, height: ch, perspective: 900 }}>
        {card(<Page text={pages[Math.min(pages.length - 1, i + 1)]} k={k} cw={cw} />, "next")}
        {card(<Page text={pages[i]} k={k} cw={cw} />, "now", { transformOrigin: "50% 0%", transform: `rotateX(${flip * 100}deg)`, opacity: 1 - flip * 0.6 })}
      </div>
    );
  } else {
    const days = Math.max(1, Math.round(numberIn(g.value) ?? 30));
    const shown = Math.min(days, 35);
    const cell = (cw - 24 * k) / 7;
    const crossed = Math.floor(p * shown + 0.001);
    face = (
      <div style={{ position: "relative", width: cw, height: ch }}>
        {card(
          <div style={{ display: "flex", flexWrap: "wrap", padding: `${10 * k}px ${12 * k}px` }}>
            {Array.from({ length: 35 }, (_, d) => (
              <div key={d} style={{ width: cell, height: cell * 0.86, position: "relative", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: fonts.body, fontWeight: 600, fontSize: cell * 0.34, color: colors.inkMuted }}>
                {(d % 31) + 1}
                {d < crossed && (
                  <svg width={cell} height={cell * 0.86} style={{ position: "absolute", left: 0, top: 0 }}>
                    <line x1={cell * 0.2} y1={cell * 0.7} x2={cell * 0.8} y2={cell * 0.16} stroke={colors.accentOnPaper} strokeWidth={4 * k} strokeLinecap="round" />
                    <line x1={cell * 0.2} y1={cell * 0.16} x2={cell * 0.8} y2={cell * 0.7} stroke={colors.accentOnPaper} strokeWidth={4 * k} strokeLinecap="round" />
                  </svg>
                )}
              </div>
            ))}
          </div>,
          "grid",
        )}
      </div>
    );
  }
  const textW = tall ? box.w : box.w - cw - 36 * k;
  const big = fit(g.value ?? pages?.at(-1), textW, (pages ? 84 : 96) * k);
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: tall ? "column" : "row", alignItems: tall ? "flex-start" : "center", gap: 36 * k, justifyContent: size === "corner" || tall ? "flex-start" : "center", paddingTop: tall ? box.h * 0.08 : 0 }}>
      <div style={{ flex: "none" }}>{face}</div>
      <div style={{ maxWidth: textW }}>
        {!pages && <Figure size={big}>{counted(g.value, p)}</Figure>}
        {pages && <Figure size={big}>{g.value ?? pages.at(-1)}</Figure>}
        <Caption size={30 * k} style={{ marginTop: 10 * k }}>
          {g.label}
        </Caption>
        <Note size={21 * k} style={{ marginTop: 4 }}>{g.note}</Note>
      </div>
    </div>
  );
}

function Page({ text, k, cw }) {
  const month = MONTHS.includes(String(text).slice(0, 3).toUpperCase());
  return (
    <div style={{ height: "70%", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: fonts.figure, fontWeight: 800, fontSize: (month ? 0.3 : 0.34) * cw, color: colors.ink, letterSpacing: 1 }}>
      {text}
    </div>
  );
}

// A clock face whose hands sweep through the time said: `turns` full turns of the
// hour hand (default 2), fast at first and settling. g: { value: "18 MONTHS", label, note, turns }.
export function Clock({ g, move, box, size }) {
  const k = scaleOf(size);
  const p = progress(move, { ease: Easing.out(Easing.cubic) });
  const tall = stacked(size);
  const r = tall ? Math.min(box.w * 0.36, box.h * 0.28, 170 * k) : Math.min(box.h * 0.42, 150 * k, box.w * 0.2);
  const textW = tall ? box.w : box.w - r * 2 - 40 * k;
  const turns = g.turns ?? 2;
  const hour = p * turns * 360;
  const minute = hour * 12;
  const hand = (deg, len, w, color) => <line x1={r} y1={r} x2={r + Math.sin((deg * Math.PI) / 180) * len} y2={r - Math.cos((deg * Math.PI) / 180) * len} stroke={color} strokeWidth={w} strokeLinecap="round" />;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: tall ? "column" : "row", alignItems: tall ? "flex-start" : "center", gap: 40 * k, justifyContent: size === "corner" ? "flex-start" : "center" }}>
      <svg width={r * 2} height={r * 2} style={{ flex: "none", overflow: "visible", filter: "drop-shadow(0 10px 20px rgba(0,0,0,0.4))" }}>
        <circle cx={r} cy={r} r={r - 4 * k} fill={colors.paper} stroke={colors.accent} strokeWidth={8 * k} />
        {/* The time swept so far, as a wedge behind the hands. */}
        <path d={wedge(r, r - 14 * k, Math.min(359.9, hour))} fill={colors.accent} opacity={0.28} />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i * 30 * Math.PI) / 180;
          const r1 = r - 16 * k;
          const r2 = r - (i % 3 ? 26 : 38) * k;
          return <line key={i} x1={r + Math.sin(a) * r1} y1={r - Math.cos(a) * r1} x2={r + Math.sin(a) * r2} y2={r - Math.cos(a) * r2} stroke={colors.ink} strokeWidth={(i % 3 ? 3 : 6) * k} strokeLinecap="round" />;
        })}
        {hand(hour, r * 0.48, 10 * k, colors.ink)}
        {hand(minute, r * 0.72, 6 * k, colors.ink)}
        <circle cx={r} cy={r} r={10 * k} fill={colors.accent} />
      </svg>
      <div style={{ maxWidth: textW }}>
        <Figure size={fit(g.value, textW, 96 * k)}>{counted(g.value, p)}</Figure>
        <Caption size={30 * k} style={{ marginTop: 10 * k }}>
          {g.label}
        </Caption>
        <Note size={21 * k} style={{ marginTop: 4 }}>{g.note}</Note>
      </div>
    </div>
  );
}

const wedge = (c, r, deg) => {
  if (deg <= 0.1) return "";
  const a = (deg * Math.PI) / 180;
  const large = deg > 180 ? 1 : 0;
  return `M${c},${c} L${c},${c - r} A${r},${r} 0 ${large} 1 ${c + Math.sin(a) * r},${c - Math.cos(a) * r} Z`;
};

// A ribbon of dates: the line draws across and each date lands on it in turn, the
// last (or the one marked `key`) in amber. g: { items: [{ when, what, key }], label }.
export function Timeline({ g, move, box, size }) {
  const k = scaleOf(size);
  const items = g.items ?? [];
  // Dates with a time of their own (`on`, in seconds) land as they're said, the line
  // reaching each as it does; otherwise they land one after another.
  const timed = items.length > 1 && items.every((it) => it.on != null);
  const now = (move.frame + 6) / move.fps;
  const p = timed
    ? items.reduce((sum, it, i) => sum + (i ? interpolate(now, [Math.max(items[i - 1].on + 0.2, it.on - 0.5), Math.max(items[i - 1].on + 0.3, it.on)], [0, 1], clamp) : 0), 0) / (items.length - 1)
    : progress(move, { ease: Easing.inOut(Easing.quad) });
  if (size === "corner" || size === "side") return <TimelineDown g={g} box={box} k={k} items={items} p={p} now={timed ? now : null} />;
  const w = box.w;
  const y = box.h * 0.5;
  // The first and last dates sit in from the ends, so their words stay in the box.
  const inset = Math.min(110 * k, w * 0.12);
  const x = (i) => (items.length < 2 ? w / 2 : inset + (i / (items.length - 1)) * (w - inset * 2));
  const keyAt = items.findIndex((it) => it.key);
  const key = keyAt >= 0 ? keyAt : items.length - 1;
  return (
    <div style={{ position: "relative", width: w, height: box.h }}>
      <Caption size={30 * k} style={{ position: "absolute", left: 0, top: 0 }}>
        {g.label}
      </Caption>
      <svg width={w} height={box.h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <line x1={x(0)} y1={y} x2={x(0) + (x(items.length - 1) - x(0)) * p} y2={y} stroke={colors.line} strokeWidth={6 * k} strokeLinecap="round" />
        <line x1={x(0)} y1={y} x2={x(0) + (x(key) - x(0)) * Math.min(1, p * ((items.length - 1) / Math.max(1, key)))} y2={y} stroke={colors.accent} strokeWidth={6 * k} strokeLinecap="round" />
      </svg>
      {items.map((it, i) => {
        const when = items.length < 2 ? 0 : i / (items.length - 1);
        const land = timed ? interpolate(now, [it.on - 0.05, it.on + 0.25], [0, 1], clamp) : interpolate(p, [when * 0.9, when * 0.9 + 0.12], [0, 1], clamp);
        const up = i % 2 === 0;
        const hot = i === key;
        return (
          <div key={i} style={{ position: "absolute", left: x(i), top: y, opacity: land }}>
            <div style={{ position: "absolute", left: -12 * k, top: -12 * k, width: 24 * k, height: 24 * k, borderRadius: "50%", background: hot ? colors.accent : colors.text, transform: `scale(${0.4 + 0.6 * land})` }} />
            <div style={{ position: "absolute", left: 0, [up ? "bottom" : "top"]: 26 * k, transform: `translate(-50%, ${(1 - land) * (up ? 12 : -12)}px)`, textAlign: "center", width: Math.min(220 * k, inset * 2) }}>
              <Figure size={46 * k} color={hot ? colors.accent : colors.text}>
                {it.when}
              </Figure>
              <Note size={19 * k} color={colors.text} style={{ marginTop: 4 }}>
                {it.what}
              </Note>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// The timeline standing up, for narrow places: the ribbon draws down the left and
// each date lands beside its words.
function TimelineDown({ g, box, k, items, p, now }) {
  const head = g.label ? 50 * k : 0;
  const rowH = Math.min(130 * k, (box.h - head) / Math.max(1, items.length));
  const x = 14 * k;
  const y = (i) => head + rowH * (i + 0.5);
  const keyAt = items.findIndex((it) => it.key);
  const key = keyAt >= 0 ? keyAt : items.length - 1;
  const fig = Math.min(46 * k, rowH * 0.5);
  // Wide enough for the longest date ("JAN 2027", not just "2032").
  const longest = Math.max(4, ...items.map((it) => String(it.when ?? "").length));
  const yearW = Math.min(box.w * 0.45, Math.max(Math.min(120 * k, box.w * 0.3), 0.6 * fig * longest));
  const textW = box.w - x - 30 * k - 16 * k - yearW;
  return (
    <div style={{ position: "relative", width: box.w, height: box.h }}>
      <Caption size={30 * k} style={{ position: "absolute", left: 0, top: 0 }}>
        {g.label}
      </Caption>
      <svg width={box.w} height={box.h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <line x1={x} y1={y(0)} x2={x} y2={y(0) + (y(items.length - 1) - y(0)) * p} stroke={colors.line} strokeWidth={6 * k} strokeLinecap="round" />
        <line x1={x} y1={y(0)} x2={x} y2={y(0) + (y(key) - y(0)) * Math.min(1, p * ((items.length - 1) / Math.max(1, key)))} stroke={colors.accent} strokeWidth={6 * k} strokeLinecap="round" />
      </svg>
      {items.map((it, i) => {
        const when = items.length < 2 ? 0 : i / (items.length - 1);
        const land = now != null ? interpolate(now, [it.on - 0.05, it.on + 0.25], [0, 1], clamp) : interpolate(p, [when * 0.9, when * 0.9 + 0.12], [0, 1], clamp);
        const hot = i === key;
        return (
          <div key={i} style={{ position: "absolute", left: 0, top: y(i), width: box.w, opacity: land }}>
            <div style={{ position: "absolute", left: x - 12 * k, top: -12 * k, width: 24 * k, height: 24 * k, borderRadius: "50%", background: hot ? colors.accent : colors.text, transform: `scale(${0.4 + 0.6 * land})` }} />
            <div style={{ position: "absolute", left: x + 30 * k, top: 0, transform: `translate(${(1 - land) * 14}px, -50%)`, display: "flex", alignItems: "center", gap: 16 * k }}>
              <Figure size={fig} color={hot ? colors.accent : colors.text} style={{ width: yearW }}>
                {it.when}
              </Figure>
              <Note size={Math.min(21 * k, rowH * 0.24)} color={colors.text} style={{ width: textW }}>
                {it.what}
              </Note>
            </div>
          </div>
        );
      })}
    </div>
  );
}
