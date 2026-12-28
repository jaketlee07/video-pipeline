// Graphics that set things against each other or count them out: two sides head
// to head, a grid of icons filling in, a stamp slammed on the shot, and a checklist
// of promises kept, broken or not confirmed.
import { Easing, interpolate, spring } from "remotion";
import { colors, fonts, lookStyle } from "../theme.js";
import { Caption, Figure, Note, RED, counted, landsAt, numberIn, progress, quick, random, scaleOf, stacked } from "./parts.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

// Two (or three) bars growing side by side to their numbers, the bigger one (or
// the one marked `key`) in amber. g: { items: [{ name, value, key }], label, note }.
export function Versus({ g, move, box, size }) {
  const k = scaleOf(size);
  const items = (g.items ?? []).slice(0, 3);
  const values = items.map((it) => numberIn(it.value) ?? 0);
  const top = Math.max(...values, 1);
  const keyAt = items.findIndex((it) => it.key);
  const key = keyAt >= 0 ? keyAt : values.indexOf(top);
  const tall = stacked(size);
  const rowH = Math.min(96 * k, (box.h - 70 * k) / items.length / (tall ? 1.5 : 1));
  const nameW = tall ? 0 : 200 * k;
  const barMax = box.w - nameW - 170 * k;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 14 * k }}>
      <Caption size={30 * k} style={{ marginBottom: 6 * k }}>
        {g.label}
      </Caption>
      {items.map((it, i) => {
        const p = progress(move, { delay: landsAt(it, i * 0.25), seconds: quick(it, move.seconds - 0.25 * (items.length - 1), 0.8) });
        const hot = i === key;
        return (
          <div key={i}>
            {tall && <div style={{ fontFamily: fonts.display, fontWeight: 700, fontSize: 30 * k, lineHeight: 1, textTransform: lookStyle.caps, color: colors.text, marginBottom: 8 * k }}>{it.name}</div>}
            <div style={{ display: "flex", alignItems: "center", height: rowH, gap: 18 * k }}>
              {!tall && <div style={{ width: nameW, fontFamily: fonts.display, fontWeight: 700, fontSize: 30 * k, lineHeight: 1, textTransform: lookStyle.caps, color: colors.text, textAlign: "right" }}>{it.name}</div>}
              <div style={{ height: rowH * 0.62, width: Math.max(6, barMax * (values[i] / top) * p), background: hot ? colors.accent : colors.muted, borderRadius: `0 ${8 * k}px ${8 * k}px 0` }} />
              <Figure size={rowH * 0.62} color={hot ? colors.accent : colors.text} style={{ opacity: it.on == null ? 1 : Math.min(1, p * 5) }}>
                {counted(it.value, p)}
              </Figure>
            </div>
          </div>
        );
      })}
      <Note size={21 * k}>{g.note}</Note>
    </div>
  );
}

// A grid of icons, each one a unit ("1 = 100 jobs"), filling in a wave to the
// count; the rest stay hollow. g: { value: "2,000 JOBS", of (the grid's whole, default
// the next round number), icon: person | store | house | car | dollar, unit, label, note }.
export function Icons({ g, move, box, size }) {
  const k = scaleOf(size);
  const value = numberIn(g.value) ?? 0;
  const unit = g.unit ?? 1;
  const filled = Math.round(value / unit);
  const whole = Math.max(filled, Math.round((g.of ?? value) / unit), 1);
  const gridW = box.w;
  const gridH = box.h - 130 * k;
  // A share of 100 is a 10 by 10 square; any other count takes the column count
  // that draws its icons biggest in the box.
  const cellFor = (c) => Math.min(gridW / c, gridH / Math.ceil(whole / c));
  const cols = whole === 100 ? 10 : Array.from({ length: whole }, (_, i) => i + 1).reduce((best, c) => (cellFor(c) > cellFor(best) ? c : best), 1);
  const rows = Math.ceil(whole / cols);
  const cell = Math.min(cellFor(cols), 120 * k);
  const p = progress(move, { ease: Easing.linear });
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: size === "full" ? "center" : "flex-start", gap: 22 * k }}>
      <div style={{ display: "flex", flexWrap: "wrap", width: cell * cols }}>
        {Array.from({ length: rows * cols }, (_, i) => {
          if (i >= whole) return <div key={i} style={{ width: cell, height: cell }} />;
          const on = i < filled && p * filled > i;
          const pop = on ? Math.min(1, (p * filled - i) * 2) : 0;
          return (
            <div key={i} style={{ width: cell, height: cell, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon kind={g.icon ?? "person"} size={cell * 0.78} on={on} pop={pop} />
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 18 * k }}>
        <Figure size={70 * k}>{counted(g.value, p)}</Figure>
        <div>
          <Caption size={28 * k}>{g.label}</Caption>
          <Note size={19 * k}>{g.note ?? (unit > 1 ? `Each = ${unit.toLocaleString("en-US")}` : null)}</Note>
        </div>
      </div>
    </div>
  );
}

const ICONS = {
  square: "M3 3h18v18H3Z",
  person: "M12 2.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm-7.5 19c0-4.4 3.4-8 7.5-8s7.5 3.6 7.5 8Z",
  store: "M3 9 4.5 3h15L21 9v1.5a2.5 2.5 0 0 1-4.5 1.5 2.5 2.5 0 0 1-4.5 0 2.5 2.5 0 0 1-4.5 0A2.5 2.5 0 0 1 3 10.5Zm1.5 4.5h15V21h-5v-5h-5v5h-5Z",
  house: "M12 3 2.5 11h3v10h5v-6h3v6h5V11h3Z",
  car: "M5 11 7 5.5h10L19 11h1.5v6.5H18V20h-3v-2.5H9V20H6v-2.5H3.5V11Zm2.6 0h8.8l-1.2-3.5H8.8ZM7 13a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm10 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z",
  dollar: "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm-.9 4v1.3c-1.9.3-3.1 1.5-3.1 3.1 0 1.9 1.5 2.6 3.1 3v2.9c-1-.2-1.8-.8-2.1-1.7l-1.6.7c.5 1.5 1.9 2.4 3.7 2.6V19h1.8v-1.3c2-.3 3.2-1.5 3.2-3.2 0-2-1.6-2.7-3.2-3.1V8.6c.8.2 1.4.7 1.7 1.4l1.6-.7c-.5-1.2-1.6-2-3.3-2.2V6Zm0 3c-.7.2-1.2.7-1.2 1.4 0 .6.4 1 1.2 1.3Zm1.8 5.3v2.6c.8-.2 1.3-.7 1.3-1.4s-.5-1-1.3-1.2Z",
};
function Icon({ kind, size, on, pop }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ transform: `scale(${on ? 0.7 + 0.3 * pop + Math.sin(pop * Math.PI) * 0.15 : 0.82})` }}>
      <path d={ICONS[kind] ?? ICONS.person} fill={on ? colors.accent : "none"} stroke={on ? colors.accent : colors.muted} strokeOpacity={0.55} strokeWidth={on ? 0 : 1.4} />
    </svg>
  );
}

// A rubber stamp slamming down on the shot: it drops from large, lands with a
// jolt and leaves its ink a little uneven. g: { value: "SUED", tone (red, default,
// or amber), spot: [x, y] share of the frame (default the middle), tilt }.
export function Stamp({ g, move, box, size }) {
  // Big: on the picture it runs about a third of the frame wide.
  const k = size === "over" ? 2.1 : scaleOf(size) * 1.25;
  const { frame, fps } = move;
  const land = spring({ frame, fps, config: { damping: 11, mass: 0.6, stiffness: 180 } });
  const scale = interpolate(land, [0, 1], [2.4, 1]);
  const word = String(g.value ?? "").toUpperCase();
  const color = g.tone === "amber" ? colors.accent : RED;
  const fontSize = Math.min(150 * k, (box.w * 0.6) / Math.max(3, word.length * 0.55));
  const border = Math.max(8, fontSize / 11);
  const at = g.spot ?? [0.5, 0.5];
  const rnd = random(word);
  return (
    // Placed within its own box, so the spot means the same in every place.
    <div style={{ position: "relative", width: box.w, height: box.h }}>
    <div style={{ position: "absolute", left: at[0] * box.w, top: at[1] * box.h, transform: `translate(-50%, -50%) rotate(${g.tilt ?? -8 + rnd() * 4}deg) scale(${scale})`, opacity: Math.min(1, land * 3) }}>
      <svg width={0} height={0} style={{ position: "absolute" }}>
        <filter id={`ink-${word}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={Math.round(rnd() * 100)} />
          <feDisplacementMap in="SourceGraphic" scale="5" />
        </filter>
      </svg>
      <div style={{ border: `${border}px solid ${color}`, borderRadius: border * 1.2, padding: `${fontSize * 0.04}px ${fontSize * 0.22}px 0`, background: "rgba(255,255,255,0.86)", filter: `url(#ink-${word}) drop-shadow(0 8px 16px rgba(0,0,0,0.4))` }}>
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize, lineHeight: 0.95, letterSpacing: fontSize / 20, color, whiteSpace: "nowrap" }}>{word}</div>
      </div>
      {g.note && (
        <Note size={Math.min(40, 18 * k)} color={colors.overlay} style={{ textAlign: "center", marginTop: 14 * k, textShadow: "0 2px 8px rgba(0,0,0,0.8)", opacity: interpolate(frame, [fps * 0.5, fps * 0.8], [0, 1], clamp) }}>
          {g.note}
        </Note>
      )}
    </div>
    </div>
  );
}

// An item neither kept nor broken: `kept` null, or a word for it ("unconfirmed").
export const isOpen = (kept) => kept === null || /^(unconfirmed|unknown|pending|open)$/i.test(String(kept));

// A list of promises or conditions, each ticked (kept), crossed (broken) or, when
// it isn't confirmed either way, circled in amber with its words ("NOT CONFIRMED").
// g: { items: [{ text, kept: true | false | null, note }], label }.
export function Checklist({ g, move, box, size }) {
  const k = scaleOf(size);
  const items = (g.items ?? []).slice(0, 5);
  const rowH = Math.min(84 * k, (box.h - 60 * k) / Math.max(1, items.length));
  return (
    <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: size === "full" ? "center" : "flex-start" }}>
     <div style={{ display: "flex", flexDirection: "column", gap: 10 * k }}>
      <Caption size={30 * k} style={{ marginBottom: 8 * k }}>
        {g.label}
      </Caption>
      {items.map((it, i) => {
        const p = progress(move, { delay: landsAt(it, (i * move.seconds) / items.length), seconds: 0.45 });
        // Not confirmed either way (kept: null): an amber open circle and its words,
        // never forced into kept or broken.
        const open = isOpen(it.kept);
        const mark = open ? colors.accent : it.kept ? colors.accent2 ?? "#4FC1B0" : RED;
        const box2 = rowH * 0.62;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 18 * k, height: rowH, opacity: 0.35 + 0.65 * Math.min(1, p * 3) }}>
            <svg width={box2} height={box2} style={{ flex: "none" }}>
              <rect x={2} y={2} width={box2 - 4} height={box2 - 4} rx={6 * k} fill="none" stroke={colors.text} strokeWidth={3 * k} />
              {open ? (
                <circle cx={box2 / 2} cy={box2 / 2} r={box2 * 0.27} fill="none" stroke={mark} strokeWidth={6 * k} strokeLinecap="round" strokeDasharray={box2 * 1.7} strokeDashoffset={box2 * 1.7 * (1 - p)} transform={`rotate(-90 ${box2 / 2} ${box2 / 2})`} />
              ) : it.kept ? (
                <path d={`M${box2 * 0.2},${box2 * 0.52} L${box2 * 0.42},${box2 * 0.74} L${box2 * 0.82},${box2 * 0.24}`} fill="none" stroke={mark} strokeWidth={6 * k} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={box2 * 1.2} strokeDashoffset={box2 * 1.2 * (1 - p)} />
              ) : (
                <g stroke={mark} strokeWidth={6 * k} strokeLinecap="round">
                  <line x1={box2 * 0.22} y1={box2 * 0.22} x2={box2 * 0.22 + box2 * 0.56 * Math.min(1, p * 2)} y2={box2 * 0.22 + box2 * 0.56 * Math.min(1, p * 2)} />
                  <line x1={box2 * 0.78} y1={box2 * 0.22} x2={box2 * 0.78 - box2 * 0.56 * Math.max(0, p * 2 - 1)} y2={box2 * 0.22 + box2 * 0.56 * Math.max(0, p * 2 - 1)} />
                </g>
              )}
            </svg>
            <div>
              <div style={{ fontFamily: fonts.body, fontWeight: 600, fontSize: 30 * k, lineHeight: 1.2, color: colors.text, textDecoration: !open && !it.kept && p > 0.9 ? `line-through ${RED}` : "none" }}>{it.text}</div>
              {(open || (it.note && !it.kept)) && (
                <div style={{ display: "inline-block", marginTop: 4 * k, padding: `${2 * k}px ${10 * k}px`, border: `${2 * k}px solid ${mark}`, borderRadius: 4 * k, fontFamily: fonts.mono, fontWeight: 700, fontSize: 20 * k, letterSpacing: 1.5, color: colors.accent, whiteSpace: "nowrap", opacity: interpolate(p, [0.55, 1], [0, 1], clamp) }}>
                  {String(it.note ?? "NOT CONFIRMED").toUpperCase()}
                </div>
              )}
            </div>
          </div>
        );
      })}
     </div>
    </div>
  );
}
