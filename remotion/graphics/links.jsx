// Graphics that connect things: money flowing out of one sum into where it went,
// and a web of who owns whom (a chain of companies, or one owner with its shells).
import { useId } from "react";
import { Easing, interpolate } from "remotion";
import { colors, fonts, lookStyle } from "../theme.js";
import { Caption, Figure, Note, counted, fit, landsAt, numberIn, progress, quick, scaleOf } from "./parts.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

// One sum on the left splitting into streams, each as thick as its share, that
// run right into where the money went; the one that matters (`key`, default the
// biggest) in amber. g: { value: "$10M", label, note, items: [{ name, value, key }] }.
export function Streams({ g, move, box, size }) {
  const k = scaleOf(size);
  const id = useId().replace(/:/g, "");
  const items = (g.items ?? []).slice(0, 6);
  const values = items.map((it) => numberIn(it.value) ?? 0);
  const total = values.reduce((a, b) => a + b, 0) || 1;
  const keyAt = items.findIndex((it) => it.key);
  const key = keyAt >= 0 ? keyAt : values.indexOf(Math.max(...values));
  const head = (g.note ? 132 : 104) * k;
  const labelW = Math.min(box.w * 0.36, 320 * k);
  const srcW = 26 * k;
  const dstW = 18 * k;
  const x2 = box.w - labelW - dstW - 16 * k;
  const gap = 14 * k;
  const minRow = 50 * k;
  const avail = box.h - head;
  // How thick all the streams are together: as thick as fits, once each
  // destination has room for its name.
  let thick = avail - gap * (items.length - 1);
  const slots = () => values.map((v) => Math.max((thick * v) / total, minRow));
  for (let i = 0; i < 60 && slots().reduce((a, b) => a + b, 0) + gap * (items.length - 1) > avail; i++) thick *= 0.95;
  const slot = slots();
  const used = slot.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
  const top = head + (avail - used) / 2;
  const srcTop = top + (used - thick) / 2;
  let sy = srcTop;
  let dy = top;
  const streams = items.map((it, i) => {
    const t = (thick * values[i]) / total;
    const s = { t, sy, dy: dy + (slot[i] - t) / 2, mid: dy + slot[i] / 2 };
    sy += t;
    dy += slot[i] + gap;
    return s;
  });
  const mx = (srcW + x2) / 2;
  return (
    <div style={{ position: "relative", width: box.w, height: box.h }}>
      <div style={{ position: "absolute", left: 0, top: 0 }}>
        <Figure size={fit(g.value, box.w * 0.5, 64 * k)}>{counted(g.value, progress(move, { seconds: 0.6 }))}</Figure>
        <Caption size={26 * k} style={{ marginTop: 6 * k }}>
          {g.label}
        </Caption>
        <Note size={19 * k} style={{ marginTop: 2 }}>{g.note}</Note>
      </div>
      <svg width={box.w} height={box.h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        <rect x={0} y={srcTop} width={srcW} height={thick} rx={4 * k} fill={colors.text} />
        {streams.map((s, i) => {
          const r = progress(move, { delay: landsAt(items[i], 0.25 + i * 0.12), seconds: quick(items[i], move.seconds * 0.7, 0.9), ease: Easing.inOut(Easing.cubic) });
          const hot = i === key;
          const fill = hot ? colors.accent : colors.muted;
          const d = `M${srcW},${s.sy} C${mx},${s.sy} ${mx},${s.dy} ${x2},${s.dy} L${x2},${s.dy + s.t} C${mx},${s.dy + s.t} ${mx},${s.sy + s.t} ${srcW},${s.sy + s.t} Z`;
          return (
            <g key={i}>
              <clipPath id={`${id}-${i}`}>
                <rect x={srcW} y={0} width={(x2 - srcW) * r + 1} height={box.h} />
              </clipPath>
              <path d={d} fill={fill} opacity={hot ? 0.9 : 0.42} clipPath={`url(#${id}-${i})`} />
              <rect x={x2} y={s.dy} width={dstW} height={s.t} fill={fill} opacity={interpolate(r, [0.92, 1], [0, 1], clamp)} />
            </g>
          );
        })}
      </svg>
      {streams.map((s, i) => {
        const r = progress(move, { delay: landsAt(items[i], 0.25 + i * 0.12), seconds: quick(items[i], move.seconds * 0.7, 0.9), ease: Easing.inOut(Easing.cubic) });
        const land = interpolate(r, [0.85, 1], [0, 1], clamp);
        const hot = i === key;
        return (
          <div key={i} style={{ position: "absolute", left: x2 + dstW + 16 * k, top: s.mid, width: labelW, transform: `translate(${(1 - land) * -12}px, -50%)`, opacity: land, display: "flex", alignItems: "baseline", gap: 12 * k }}>
            <Figure size={Math.min(40 * k, minRow * 0.8)} color={hot ? colors.accent : colors.text}>
              {counted(items[i].value, land)}
            </Figure>
            <div style={{ fontFamily: fonts.display, fontWeight: 700, fontSize: Math.min(24 * k, minRow * 0.45), lineHeight: 1.05, textTransform: lookStyle.caps, color: hot ? colors.text : colors.muted }}>{items[i].name}</div>
          </div>
        );
      })}
    </div>
  );
}

// Names joined by lines that draw in turn: a chain (each one owned by, paid by or
// behind the next; the last, or the one marked `key`, in amber), or with
// shape: "hub", one name in the middle and the rest around it. Each item's `link`
// labels the line to the next one in a chain ("owned by").
// g: { items: [{ name, role, link, key }], shape: "chain" | "hub", label }.
export function Web({ g, move, box, size }) {
  const k = scaleOf(size);
  const items = (g.items ?? []).slice(0, 7);
  const n = items.length;
  const hub = g.shape === "hub";
  const keyAt = items.findIndex((it) => it.key);
  const key = keyAt >= 0 ? keyAt : hub ? 0 : n - 1;
  const head = g.label ? 54 * k : 0;
  const area = { w: box.w, h: box.h - head };
  const narrow = size === "corner" || size === "side";
  const down = !hub && narrow;
  // A hub in a narrow place stands as a tree: the owner on top, the rest listed under it.
  const tree = hub && narrow;
  let nodeW, nodeH, at;
  let gapX = 0;
  const linkSize = 18 * k;
  const linkWidth = Math.max(0, ...items.slice(0, -1).map((it) => String(it.link ?? "").length * linkSize * 0.66));
  if (tree) {
    const gapY = 10 * k;
    const indent = 56 * k;
    nodeH = Math.min(92 * k, (area.h - gapY * n - 10 * k) / n);
    nodeW = Math.min(area.w - indent, 420 * k);
    const used = nodeH * n + gapY * (n - 1) + 10 * k;
    const y0 = head + (area.h - used) / 2;
    at = items.map((_, i) => [nodeW / 2 + (i ? indent : 0), y0 + nodeH / 2 + i * (nodeH + gapY) + (i ? 10 * k : 0)]);
  } else if (hub) {
    nodeW = Math.min(280 * k, area.w / 3.3);
    nodeH = Math.min(96 * k, area.h / 3.6);
    const rx = (area.w - nodeW) / 2;
    const ry = (area.h - nodeH) / 2;
    at = items.map((_, i) => {
      if (i === 0) return [area.w / 2, head + area.h / 2];
      // Two names sit either side of the middle, so it reads as a split; more go round from the top.
      const a = (n === 3 ? Math.PI : -Math.PI / 2) + ((i - 1) / (n - 1)) * Math.PI * 2;
      return [area.w / 2 + Math.cos(a) * rx, head + area.h / 2 + Math.sin(a) * ry];
    });
  } else if (down) {
    const gapY = 46 * k;
    nodeW = Math.min(area.w * 0.8, 440 * k);
    nodeH = Math.min(100 * k, (area.h - gapY * (n - 1)) / n);
    const used = nodeH * n + gapY * (n - 1);
    at = items.map((_, i) => [nodeW / 2 + 4 * k, head + (area.h - used) / 2 + nodeH / 2 + i * (nodeH + gapY)]);
  } else {
    // The gap between names grows to fit the words on its line ("the company that
    // owns"), as far as names a readable width allow; past that the words wrap.
    gapX = Math.max(120 * k, Math.min(linkWidth + 32 * k, (area.w - 220 * k * n) / Math.max(1, n - 1)));
    nodeW = Math.min(320 * k, (area.w - gapX * (n - 1)) / n);
    nodeH = Math.min(130 * k, area.h * 0.5);
    const used = nodeW * n + gapX * (n - 1);
    at = items.map((_, i) => [(area.w - used) / 2 + nodeW / 2 + i * (nodeW + gapX), head + area.h / 2]);
  }
  // When each name lands and each line draws: names in order, a line between each pair.
  const step = move.seconds / Math.max(1, n - 0.4);
  const popOf = (i) => progress(move, { delay: landsAt(items[i], hub && i > 0 ? step * 0.6 + (i - 1) * step * 0.45 : i * step), seconds: 0.4 });
  const lineDelay = (i) => {
    // Just ahead of the name it runs to.
    const to = items[hub ? i : i + 1];
    return to?.on == null ? (hub ? step * 0.3 + (i - 1) * step * 0.45 : i * step + 0.25) : Math.max(0, landsAt(to, 0) - 0.4);
  };
  const lineOf = (i) => progress(move, { delay: lineDelay(i), seconds: quick(items[hub ? i : i + 1], step * 0.7), ease: Easing.inOut(Easing.quad) });
  // The point on a name's card edge facing another point.
  const edge = ([x, y], [tx, ty]) => {
    const dx = tx - x;
    const dy = ty - y;
    const s = Math.min(Math.abs(nodeW / 2 / (dx || 1e-6)), Math.abs(nodeH / 2 / (dy || 1e-6)));
    return [x + dx * s, y + dy * s];
  };
  const lines = hub ? items.slice(1).map((_, j) => [0, j + 1]) : items.slice(1).map((_, j) => [j, j + 1]);
  return (
    <div style={{ position: "relative", width: box.w, height: box.h }}>
      <Caption size={30 * k} style={{ position: "absolute", left: 0, top: 0 }}>
        {g.label}
      </Caption>
      <svg width={box.w} height={box.h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        {tree &&
          lines.map(([a, b], j) => {
            // An elbow from under the owner, down and across to each name.
            const p = lineOf(b);
            const tx = at[0][0] - nodeW / 2 + 26 * k;
            const y1 = at[0][1] + nodeH / 2;
            const y2 = at[b][1];
            const x2 = at[b][0] - nodeW / 2;
            const len = y2 - y1 + (x2 - tx);
            return <path key={`t${j}`} d={`M${tx},${y1} V${y2} H${x2}`} fill="none" stroke={b === key ? colors.accent : colors.muted} strokeWidth={4 * k} strokeLinejoin="round" strokeDasharray={len} strokeDashoffset={len * (1 - p)} opacity={p > 0 ? 1 : 0} />;
          })}
        {!tree && lines.map(([a, b], j) => {
          const p = lineOf(hub ? b : a);
          const [x1, y1] = edge(at[a], at[b]);
          const [x2, y2] = edge(at[b], at[a]);
          const hot = b === key || a === key;
          return <line key={j} x1={x1} y1={y1} x2={x1 + (x2 - x1) * p} y2={y1 + (y2 - y1) * p} stroke={hot ? colors.accent : colors.muted} strokeWidth={5 * k} strokeLinecap="round" opacity={p > 0 ? 1 : 0} />;
        })}
      </svg>
      {!hub &&
        items.slice(0, -1).map((it, i) => {
          if (!it.link) return null;
          const [x1, y1] = at[i];
          const [x2, y2] = at[i + 1];
          const show = interpolate(lineOf(i), [0.5, 1], [0, 1], clamp);
          return (
            <div key={`l${i}`} style={{ position: "absolute", left: down ? x1 + 24 * k : (x1 + x2) / 2, top: (y1 + y2) / 2 - (down ? 0 : 16 * k), transform: down ? "translateY(-50%)" : "translate(-50%, -100%)", width: down ? undefined : gapX - 16 * k, maxWidth: down ? box.w - x1 - 32 * k : undefined, textAlign: down ? "left" : "center", lineHeight: 1.15, opacity: show, fontFamily: fonts.body, fontWeight: 700, fontSize: linkSize, color: colors.muted, textTransform: "uppercase", letterSpacing: 1 }}>
              {it.link}
            </div>
          );
        })}
      {items.map((it, i) => {
        const pop = popOf(i);
        const hot = i === key;
        const glow = hot ? interpolate(pop, [0.6, 1], [0, 1], clamp) : 0;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: at[i][0] - nodeW / 2,
              top: at[i][1] - nodeH / 2,
              width: nodeW,
              height: nodeH,
              borderRadius: 12 * k,
              background: colors.panel,
              border: `${3 * k}px solid ${hot ? colors.accent : colors.line}`,
              boxShadow: hot ? `0 0 ${34 * k * glow}px ${colors.accent}88, 0 12px 26px rgba(0,0,0,0.4)` : "0 12px 26px rgba(0,0,0,0.4)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              padding: `0 ${16 * k}px`,
              opacity: Math.min(1, pop * 2),
              transform: `scale(${0.85 + 0.15 * pop + (hot ? Math.sin(glow * Math.PI) * 0.06 : 0)})`,
            }}
          >
            <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: Math.min(32 * k, nodeH * (it.role && nodeH > 60 * k ? 0.36 : 0.44), (nodeW * 1.9) / Math.max(8, String(it.name).length)), lineHeight: 1.02, textTransform: lookStyle.caps, color: hot ? colors.accent : colors.text }}>{it.name}</div>
            {it.role && nodeH > 60 * k && <div style={{ fontFamily: fonts.body, fontWeight: 600, fontSize: Math.min(19 * k, nodeH * 0.2), color: colors.muted, marginTop: 3 * k }}>{it.role}</div>}
          </div>
        );
      })}
    </div>
  );
}
