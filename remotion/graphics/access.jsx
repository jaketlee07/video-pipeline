// Graphics for who holds something of yours and how far away it went: a record
// card with one field struck through and rewritten, and rings of distance around
// a place that closed.
import { Easing, interpolate, spring } from "remotion";
import { colors, fonts, lookStyle } from "../theme.js";
import { Mark } from "../scenes/Scribble.jsx";
import { Caption, Figure, Note, counted, fit, landsAt, progress, scaleOf, stacked } from "./parts.jsx";

// The condensed capitals run a little under half an em a letter.
const fits = (text, width, max) => Math.max(10, Math.min(max, width / (Math.max(1, String(text ?? "").length) * 0.47)));

// A record card: a few labelled fields, and the one that changes (`to`) has its
// old value struck through and the new one landing under it, then a stamp. With
// `second`, another card deals in beside it: the same record held in two places.
// g: { label, fields: [{ name, value, to }], stamp, second: { title, value }, title, example, note }.
export function Record({ g, move, box, size }) {
  const k = scaleOf(size);
  const fields = (g.fields ?? []).slice(0, 4);
  const narrow = stacked(size);
  const full = size === "full";
  const two = Boolean(g.second);
  const noteH = (g.note ? 40 : 0) * k;
  const headH = (g.label ? 56 : 0) * k;
  const gap = 34 * k;
  const width = two && !narrow ? (box.w - gap) / 2 : Math.min(box.w, full ? 720 * k : box.w);
  const cardH = narrow && two ? (box.h - headH - noteH - gap * 2) / 2 : box.h - headH - noteH - gap;
  const pad = Math.min(30 * k, width * 0.06, cardH * 0.09);
  const inner = width - pad * 2;
  const changed = fields.some((f) => f.to);
  // The field that changes takes two lines, so both values stay on the card.
  const lines = fields.length + (changed ? 0.8 : 0);
  const barH = Math.min(40 * k, cardH * 0.13);
  const rowH = Math.min(104 * k, (cardH - pad * 2 - barH) / Math.max(1, lines));
  const nameW = inner * 0.36;
  const valueW = inner - nameW - 10 * k;
  const valueSize = Math.min(...fields.flatMap((f) => [f.value, f.to]).concat(g.second?.value).filter(Boolean).map((t) => fits(t, valueW - 20 * k, rowH * 0.5)));
  const cardIn = progress(move, { seconds: 0.35 });
  const strike = progress(move, { delay: 0.45, seconds: 0.35 });
  const landed = spring({ frame: Math.max(0, move.frame - 0.8 * move.fps), fps: move.fps, config: { damping: 13, mass: 0.5, stiffness: 180 } });
  const stampAt = two ? 1.5 : 1.2;
  const slam = spring({ frame: Math.max(0, move.frame - stampAt * move.fps), fps: move.fps, config: { damping: 12, mass: 0.5, stiffness: 200 } });
  const secondIn = progress(move, { delay: 0.95, seconds: 0.4 });

  const card = (title, rows, { shown, tilt, stamp }) => (
    <div style={{ position: "relative", width, boxSizing: "border-box", padding: pad, background: colors.paper, borderRadius: 10 * k, boxShadow: "0 16px 40px rgba(0, 0, 0, 0.45)", opacity: Math.min(1, shown * 2), transform: `translateY(${(1 - shown) * 40 * k}px) rotate(${tilt}deg)` }}>
      <div style={{ height: barH, display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: `${3 * k}px solid ${colors.ink}`, boxSizing: "border-box", fontFamily: fonts.mono, fontWeight: 700, fontSize: Math.min(20 * k, barH * 0.5), letterSpacing: 1.2, color: colors.inkMuted, textTransform: "uppercase", whiteSpace: "nowrap" }}>
        <span>{title}</span>
        {g.example !== false && <span>Example</span>}
      </div>
      {rows.map((f, i) => (
        <div key={i} style={{ height: rowH * (f.to ? 1.8 : 1), display: "flex", alignItems: "center", gap: 10 * k, borderBottom: i < rows.length - 1 ? `${1.5 * k}px solid rgba(27, 34, 51, 0.16)` : "none", boxSizing: "border-box" }}>
          <div style={{ width: nameW, fontFamily: fonts.body, fontWeight: 600, fontSize: Math.min(fits(f.name, nameW, 26 * k), rowH * 0.34), color: colors.inkMuted }}>{f.name}</div>
          <div style={{ width: valueW, fontFamily: fonts.display, fontWeight: 800, fontSize: valueSize, lineHeight: 1, textTransform: lookStyle.caps, whiteSpace: "nowrap", color: colors.ink }}>
            <span style={{ position: "relative", display: "inline-block", color: f.to && strike > 0.5 ? colors.inkMuted : colors.ink }}>
              {f.value}
              {f.to && (
                <svg viewBox="0 0 100 20" preserveAspectRatio="none" style={{ position: "absolute", left: "-3%", top: "30%", width: "106%", height: "46%", overflow: "visible" }}>
                  <Mark d="M0 12 L100 7" progress={strike} color={colors.accentOnPaper} width={5} />
                </svg>
              )}
            </span>
            {f.to && (
              <div style={{ marginTop: rowH * 0.12, opacity: Math.min(1, landed * 2), transform: `scale(${interpolate(landed, [0, 1], [1.35, 1])})`, transformOrigin: "0% 50%" }}>
                <span style={{ display: "inline-block", padding: `${4 * k}px ${10 * k}px`, borderRadius: 5 * k, background: colors.accent, color: colors.ink }}>{f.to}</span>
              </div>
            )}
          </div>
        </div>
      ))}
      {stamp && (
        <div style={{ position: "absolute", right: pad, bottom: -14 * k, padding: `${5 * k}px ${14 * k}px`, border: `${4 * k}px solid ${colors.accentOnPaper}`, borderRadius: 6 * k, background: colors.paper, color: colors.accentOnPaper, fontFamily: fonts.display, fontWeight: 800, fontSize: 30 * k, lineHeight: 1, textTransform: "uppercase", opacity: Math.min(1, slam * 2.5), transform: `rotate(-4deg) scale(${interpolate(slam, [0, 1], [1.7, 1])})` }}>{stamp}</div>
      )}
    </div>
  );

  // The second card repeats the first, with only its holder different.
  const holder = Math.max(0, fields.findIndex((f) => f.holder || f.to));
  const copy = fields.map((f, i) => ({ name: f.name, value: i === holder ? g.second?.value : f.value }));
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: full ? "center" : "flex-start", gap: 20 * k }}>
      <Caption size={fits(g.label, box.w, 38 * k)}>{g.label}</Caption>
      <div style={{ display: "flex", flexDirection: narrow ? "column" : "row", gap }}>
        {card(g.title ?? "Record", fields, { shown: cardIn, tilt: two ? -0.8 : 0, stamp: g.stamp })}
        {two && card(g.second.title ?? g.title ?? "Record", copy, { shown: secondIn, tilt: 0.8 })}
      </div>
      <Note size={22 * k} style={{ marginTop: g.stamp ? 12 * k : 0 }}>{g.note}</Note>
    </div>
  );
}

// Rings of distance around a place, drawn outward in turn, each with how many or
// what share fell inside it (or past it: `beyond`, a dashed ring). The rings are
// evenly spaced so each can be read; they aren't to scale, and the graphic says so.
// g: { label, center, rings: [{ distance, value, what, key, beyond }], note }.
export function Radius({ g, move, box, size }) {
  const k = scaleOf(size);
  const rings = (g.rings ?? []).slice(0, 4);
  const n = Math.max(1, rings.length);
  const tall = stacked(size);
  const labelH = (g.label ? 58 : 0) * k;
  const footH = 34 * k;
  // The outermost label sits on the edge of its ring, so it needs room under the title.
  const room = box.h - labelH - footH - 48 * k;
  const d = tall ? Math.min(box.w, room * 0.46) : Math.min(box.w * 0.46, room);
  const c = d / 2;
  const seconds = g.seconds ? move.seconds : Math.min(3, Math.max(move.seconds, 0.4 + n * 0.55));
  const each = (seconds - 0.3) / n;
  const pin = spring({ frame: Math.max(0, move.frame), fps: move.fps, config: { damping: 11, mass: 0.5 } });
  const textW = tall ? box.w : box.w - d - 60 * k;
  const rowH = Math.min(130 * k, (tall ? room - d - 16 * k : room) / n);
  const at = (i) => landsAt(rings[i], 0.3 + i * each);
  const colorOf = (r) => (r.key ? colors.accent : colors.text);
  const figure = Math.min(...rings.map((r) => fit(r.value ?? r.distance, textW * 0.62, rowH * 0.58)));
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: size === "full" ? "center" : "flex-start", gap: 28 * k }}>
      <Caption size={fits(g.label, box.w, 40 * k)}>{g.label}</Caption>
      <div style={{ display: "flex", flexDirection: tall ? "column" : "row", alignItems: tall ? "flex-start" : "center", gap: tall ? 16 * k : 60 * k }}>
        <svg width={d} height={d} style={{ flex: "none", overflow: "visible" }}>
          {/* Outermost first, so the inner rings lie on top. */}
          {rings.map((r, i) => ({ r, i })).reverse().map(({ r, i }) => {
            const p = progress(move, { delay: at(i), seconds: Math.min(0.6, each), ease: Easing.out(Easing.cubic) });
            const radius = (c - 4 * k) * ((i + 1) / n);
            return (
              <g key={i} opacity={Math.min(1, p * 3)}>
                <circle cx={c} cy={c} r={radius * (0.55 + 0.45 * p)} fill={r.beyond ? "none" : r.key ? colors.accent : colors.text} fillOpacity={r.key ? 0.2 : 0.06} stroke={r.key ? colors.accent : colors.muted} strokeWidth={(r.key ? 6 : 3) * k} strokeDasharray={r.beyond ? `${12 * k} ${10 * k}` : undefined} />
              </g>
            );
          })}
          <g transform={`translate(${c} ${c}) scale(${pin})`}>
            <circle r={11 * k} fill={colors.text} stroke={colors.background} strokeWidth={4 * k} />
            <path d={`M${-4 * k} ${-4 * k} L${4 * k} ${4 * k} M${4 * k} ${-4 * k} L${-4 * k} ${4 * k}`} stroke={colors.background} strokeWidth={3 * k} strokeLinecap="round" />
          </g>
          {rings.map((r, i) => {
            const p = progress(move, { delay: at(i) + 0.15, seconds: 0.3 });
            const y = c - (c - 4 * k) * ((i + 1) / n);
            const fs = Math.min(20 * k, (c / n) * 0.42);
            const w = String(r.distance ?? "").length * fs * 0.56 + 14 * k;
            return (
              <g key={i} opacity={p}>
                <rect x={c - w / 2} y={y - fs * 0.72} width={w} height={fs * 1.44} rx={5 * k} fill={r.key ? colors.accent : colors.background} stroke={r.key ? "none" : colors.muted} strokeWidth={1.5 * k} />
                <text x={c} y={y + fs * 0.36} textAnchor="middle" fontFamily={fonts.display} fontWeight={800} fontSize={fs} fill={r.key ? colors.ink : colors.text}>{String(r.distance ?? "").toUpperCase()}</text>
              </g>
            );
          })}
        </svg>
        <div style={{ width: tall ? textW : undefined, maxWidth: textW }}>
          {rings.map((r, i) => {
            const p = progress(move, { delay: at(i) + 0.1, seconds: 0.4 });
            return (
              <div key={i} style={{ height: rowH, display: "flex", flexDirection: "column", justifyContent: "center", opacity: p, transform: `translateX(${(1 - p) * 24 * k}px)`, borderLeft: `${6 * k}px solid ${r.key ? colors.accent : colors.line}`, paddingLeft: 18 * k, boxSizing: "border-box" }}>
                <Figure size={figure} color={colorOf(r)}>{counted(r.value ?? r.distance, progress(move, { delay: at(i) + 0.1, seconds: 0.6 }))}</Figure>
                <Note size={Math.min(24 * k, rowH * (tall ? 0.27 : 0.2), (textW - 30 * k) / (Math.max(1, String(r.what ?? r.distance).length) * 0.54))} style={{ marginTop: 4 * k, whiteSpace: "nowrap" }}>{r.what ?? r.distance}</Note>
              </div>
            );
          })}
        </div>
      </div>
      <Note size={18 * k}>{[g.center, "Rings not to scale", g.note].filter(Boolean).join(" · ")}</Note>
    </div>
  );
}
