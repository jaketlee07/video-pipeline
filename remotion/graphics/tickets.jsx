// Tickets: one concert ticket (what it's for, its face price, a stamp slammed on
// it, then its price struck and the resale price tagged on), or a pile of them
// dealt out while the count rolls up, with a limit line through the pile and the
// tickets past the limit in red.
import { interpolate, spring } from "remotion";
import { colors, fonts } from "../theme.js";
import { Caption, Figure, Note, RED, counted, numberIn, progress, random, scaleOf } from "./parts.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

// A ticket's outline: a body and a stub on the right (from `cut`), notched top and
// bottom where they tear apart, the corners rounded.
function outline(w, h, cut, notch, r) {
  return `M${r},0 H${cut - notch} A${notch},${notch} 0 0 0 ${cut + notch},0 H${w - r} Q${w},0 ${w},${r} V${h - r} Q${w},${h} ${w - r},${h} H${cut + notch} A${notch},${notch} 0 0 0 ${cut - notch},${h} H${r} Q0,${h} 0,${h - r} V${r} Q0,0 ${r},0 Z`;
}

// The ticket itself, drawn at w by h: paper (or red, past a limit), an accent edge,
// the perforation, and whatever goes on it.
function Blank({ w, h, fill = colors.paper, band = colors.accent, children, stub, seed = "ticket" }) {
  const cut = w * 0.76;
  const notch = h * 0.11;
  const rnd = random(seed);
  const bars = Array.from({ length: 14 }, () => 0.3 + rnd() * 0.7);
  const id = `t-${String(seed).replace(/\W/g, "")}-${Math.round(w)}`;
  return (
    <div style={{ position: "relative", width: w, height: h, filter: "drop-shadow(0 10px 22px rgba(0,0,0,0.45))" }}>
      <svg width={w} height={h} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <clipPath id={id}>
            <path d={outline(w, h, cut, notch, h * 0.06)} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id})`}>
          <rect width={w} height={h} fill={fill} />
          <rect width={w * 0.035} height={h} fill={band} />
          {/* A barcode down the stub. */}
          {h > 60 &&
            bars.map((b, i) => (
              <rect key={i} x={cut + (w - cut) * 0.62 + (i % 2) * 2} y={h * (0.14 + i * 0.052)} width={(w - cut) * 0.26 * b} height={h * 0.026} fill={colors.ink} opacity={0.75} />
            ))}
        </g>
        <line x1={cut} y1={notch + 3} x2={cut} y2={h - notch - 3} stroke={colors.inkMuted} strokeWidth={Math.max(1.5, h * 0.012)} strokeDasharray={`${h * 0.03} ${h * 0.03}`} opacity={0.7} />
      </svg>
      <div style={{ position: "absolute", left: w * 0.035, top: 0, width: cut - w * 0.035, height: h }}>{children}</div>
      {stub && (
        <div style={{ position: "absolute", left: cut, top: 0, width: (w - cut) * 0.6, height: h, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ transform: "rotate(-90deg)", whiteSpace: "nowrap", fontFamily: fonts.mono, fontWeight: 700, fontSize: h * 0.085, letterSpacing: 2, color: colors.ink }}>{stub}</div>
        </div>
      )}
    </div>
  );
}

// g: { label, event, when, price, stamp, resale, note } for one ticket;
// { shape: "stack", value, limit, label, note } for a pile.
export function Ticket({ g, move, box, size }) {
  if (g.shape === "stack") return <Pile g={g} move={move} box={box} size={size} />;
  const k = scaleOf(size);
  const { frame, fps, seconds } = move;
  const w = Math.min(box.w * 0.9, 640 * k, (box.h - 150 * k) / 0.44);
  const h = w * 0.44;
  const pad = h * 0.1;
  const body = w * 0.76 - w * 0.035;
  const enter = spring({ frame, fps, config: { damping: 14, mass: 0.7 } });
  const stampAt = g.stamp ? (g.resale ? seconds * 0.3 : seconds * 0.45) : null;
  const resaleAt = g.resale ? (g.stamp ? seconds * 0.6 : seconds * 0.45) : null;
  const land = stampAt == null ? 0 : spring({ frame: Math.max(0, frame - stampAt * fps), fps, config: { damping: 11, mass: 0.6, stiffness: 180 } });
  const strike = resaleAt == null ? 0 : progress(move, { delay: resaleAt, seconds: 0.3 });
  const tag = resaleAt == null ? 0 : spring({ frame: Math.max(0, frame - (resaleAt + 0.25) * fps), fps, config: { damping: 12, mass: 0.6 } });
  const event = String(g.event ?? "");
  const eventSize = Math.min(h * 0.2, (body - 2 * pad) / Math.max(6, event.length * 0.5) * 1.8);
  const stampWord = String(g.stamp ?? "").toUpperCase();
  const stampSize = Math.min(h * 0.22, (w * 0.46) / Math.max(3, stampWord.length * 0.56));
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: size === "full" ? "center" : "flex-start", gap: 22 * k }}>
      <Caption size={30 * k}>{g.label}</Caption>
      <div style={{ position: "relative", transform: `translateX(${(1 - enter) * -80 * k}px) rotate(${-3 + (1 - enter) * -8}deg)`, opacity: Math.min(1, enter * 2) }}>
        <Blank w={w} h={h} stub="ADMIT ONE" seed={event || "ticket"}>
          <div style={{ height: "100%", padding: `${pad}px ${pad * 1.2}px`, display: "flex", flexDirection: "column", justifyContent: "space-between", boxSizing: "border-box" }}>
            <div>
              <div style={{ fontFamily: fonts.mono, fontWeight: 600, fontSize: h * 0.07, letterSpacing: 2, color: colors.inkMuted }}>ADMIT ONE</div>
              <div style={{ marginTop: h * 0.03, fontFamily: fonts.display, fontWeight: 800, fontSize: eventSize, lineHeight: 1.02, color: colors.ink, textTransform: "uppercase" }}>{event}</div>
              {g.when && <div style={{ marginTop: h * 0.03, fontFamily: fonts.mono, fontWeight: 600, fontSize: h * 0.075, letterSpacing: 1, color: colors.inkMuted, textTransform: "uppercase" }}>{g.when}</div>}
            </div>
            {g.price && (
              <div style={{ display: "flex", alignItems: "baseline", gap: h * 0.06 }}>
                <div style={{ fontFamily: fonts.mono, fontWeight: 600, fontSize: h * 0.065, letterSpacing: 1, color: colors.inkMuted }}>FACE VALUE</div>
                <div style={{ position: "relative" }}>
                  <Figure size={h * 0.19} color={colors.ink}>{g.price}</Figure>
                  {strike > 0 && <div style={{ position: "absolute", left: -4, top: "48%", width: `calc(${strike * 100}% + 8px)`, height: Math.max(3, h * 0.025), background: RED, transform: "rotate(-4deg)" }} />}
                </div>
              </div>
            )}
          </div>
        </Blank>
        {g.stamp && land > 0 && (
          <div style={{ position: "absolute", left: w * 0.6, top: h * 0.6, transform: `translate(-50%, -50%) rotate(-11deg) scale(${interpolate(land, [0, 1], [2.2, 1])})`, opacity: Math.min(1, land * 3) }}>
            <div style={{ border: `${Math.max(4, stampSize / 10)}px double ${RED}`, borderRadius: stampSize * 0.12, padding: `${stampSize * 0.06}px ${stampSize * 0.22}px 0`, background: "rgba(255,255,255,0.55)" }}>
              <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: stampSize, lineHeight: 0.95, letterSpacing: stampSize / 22, color: RED, whiteSpace: "nowrap" }}>{stampWord}</div>
            </div>
          </div>
        )}
        {g.resale && tag > 0 && (
          <div style={{ position: "absolute", right: -18 * k, bottom: -h * 0.26, padding: `${h * 0.05}px ${h * 0.1}px`, background: RED, borderRadius: 8 * k, boxShadow: "0 10px 24px rgba(0,0,0,0.45)", transform: `rotate(5deg) scale(${interpolate(tag, [0, 1], [0.4, 1])})`, transformOrigin: "100% 100%", opacity: Math.min(1, tag * 2) }}>
            <div style={{ fontFamily: fonts.mono, fontWeight: 700, fontSize: h * 0.07, letterSpacing: 2, color: "#fff" }}>RESALE</div>
            <Figure size={h * 0.2} color="#fff">{g.resale}</Figure>
          </div>
        )}
      </div>
      <Note size={22 * k} style={{ marginTop: g.resale ? h * 0.2 : 0 }}>{g.note}</Note>
    </div>
  );
}

// A pile of tickets dealt out one after another while the count rolls up to the
// number said. With a limit, a dashed line marks it and the tickets past it come
// in red. It draws at most 24 tickets: the count, not the pile, is the number.
function Pile({ g, move, box, size }) {
  const k = scaleOf(size);
  const count = numberIn(g.value);
  const limit = g.limit != null ? numberIn(String(g.limit)) : null;
  const n = Math.max(2, Math.min(count ?? limit ?? 8, 24));
  const inside = limit == null ? n : Math.min(n, limit);
  const rowW = Math.min(box.w * 0.94, 820 * k);
  const tw = Math.min(130 * k, rowW * 0.3);
  const th = tw * 0.5;
  // Past a limit, the pile parts: the last ticket inside shows whole, then clear
  // space for the line, then the rest.
  const split = limit != null && n > limit;
  const room = 40 * k;
  const step = Math.min(tw * 0.7, split ? (rowW - 2 * tw - room) / Math.max(1, n - 2) : (rowW - tw) / Math.max(1, n - 1));
  const gap = split ? tw - step + room : 0;
  const dealt = move.seconds * 0.8;
  const rnd = random(`${g.value}-${g.limit}`);
  const tilt = Array.from({ length: n }, () => (rnd() - 0.5) * 10);
  const lift = Array.from({ length: n }, () => (rnd() - 0.5) * th * 0.25);
  const rolled = progress(move, { seconds: dealt + 0.2 });
  const line = limit != null ? progress(move, { delay: (dealt * inside) / n, seconds: 0.35 }) : 0;
  const lineX = limit != null ? (inside - 1) * step + tw + (split ? room / 2 : 12 * k) : 0;
  const width = (n - 1) * step + tw + gap;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: size === "full" ? "center" : "flex-start", gap: 20 * k }}>
      <Caption size={30 * k}>{g.label}</Caption>
      <div style={{ position: "relative", width, height: th * 1.9, marginTop: limit != null ? 30 * k : 0 }}>
        {Array.from({ length: n }, (_, i) => {
          const p = progress(move, { delay: (dealt * i) / n, seconds: 0.3 });
          const over = limit != null && i >= limit;
          return (
            <div key={i} style={{ position: "absolute", left: i * step + (over ? gap : 0), top: th * 0.45 + lift[i] - (1 - p) * th * 1.2, transform: `rotate(${tilt[i]}deg)`, opacity: Math.min(1, p * 2.5) }}>
              <Blank w={tw} h={th} fill={over ? RED : colors.paper} band={over ? "#8E1F23" : colors.accent} seed={`pile-${i}`} />
            </div>
          );
        })}
        {limit != null && line > 0 && (
          <div style={{ position: "absolute", left: lineX, top: -th * 0.2, height: th * 2.3 * line, borderLeft: `${4 * k}px dashed ${colors.accent}` }}>
            <div style={{ position: "absolute", left: -60 * k, width: 120 * k, top: -30 * k, textAlign: "center", fontFamily: fonts.mono, fontWeight: 700, fontSize: 20 * k, letterSpacing: 1.5, color: colors.accent, whiteSpace: "nowrap", opacity: line }}>LIMIT {limit}</div>
          </div>
        )}
      </div>
      {g.value && <Figure size={Math.min(110 * k, box.h * 0.2)}>{counted(String(g.value).toUpperCase(), rolled)}</Figure>}
      <Note size={22 * k}>{g.note}</Note>
    </div>
  );
}
