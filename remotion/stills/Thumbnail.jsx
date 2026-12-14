import { AbsoluteFill, Img, staticFile } from "remotion";
import { colors, fonts } from "../theme.js";
import { Mark, loopPath, seedOf } from "../scenes/Scribble.jsx";

const W = 1280;
const H = 720;
// The split between two pictures leans this far, top to bottom.
const LEAN = 70;
// The display font's capitals average a little under half the type size across,
// its digits and symbols about half.
const fit = (text, width, biggest, em = 0.48) => Math.min(biggest, Math.floor(width / (Math.max(1, text.length) * em)));
// "33-40%" reads as a range: an en dash between numbers.
const dashed = (text) => text.replace(/(\d)\s*-\s*(\d)/g, "$1–$2");
const shadow = "0 6px 26px rgba(0, 0, 0, 0.75), 0 2px 6px rgba(0, 0, 0, 0.6)";
// Words compare without punctuation around them ("WALMART." matches "Walmart").
const bare = (word) => word.toUpperCase().replace(/^[^\p{L}\p{N}$<]+|[^\p{L}\p{N}%]+$/gu, "");

// Bold marks: red for a verdict (a stamp, a strike, a fall), green for a rise.
const RED = "#E3171E";
const GREEN = "#2BD46A";
const TONE = { red: RED, green: GREEN, amber: colors.accent };
const NIGHT = "#0B0F18";

// A video's thumbnail, made to say what the video is about at a glance: a headline
// naming the subject (across the top, or in a block of short lines at the bottom
// left), a bright photo filling the frame (or two side by side, to set one thing
// against another), and a callout on it: a number tag, or a receipt with one line
// circled. Each picture is placed so `image.focus` (a point in its pixels) lands
// at `image.at` on the thumbnail, at `image.scale` thumbnail pixels per image
// pixel; `image.circle` (radii in image pixels) gets a pen loop, as the videos
// circle a site.
//
// The bold devices, any one or two of them: `cards` (a logo cut out as a sticker,
// or a picture on a tilted card, and with `versus`, the VS between two sides),
// `stamp` (one word stamped in red), `strike` (a ban circle or an X), `arrow` (a
// hand-drawn arrow at one thing), `number` (one huge number, red or green, with its
// direction), `chart` (the video's own chart, bold), `quote` (a person's words),
// and `heat` (a red glow rising from the bottom). Laid out by src/thumbnail.mjs.
export function Thumbnail({
  kicker = "",
  headline = "",
  accent = "",
  style = "top",
  panels = [],
  ground = false,
  receipt = null,
  cards = [],
  versus = null,
  stamp = null,
  strike = null,
  arrow = null,
  number = null,
  chart = null,
  quote = null,
  heat = false,
  backdrop = null,
}) {
  const accents = new Set(accent.split(/\s+/).map(bare).filter(Boolean));
  const size = fit(headline, W - 120, 132);
  const split = panels.length === 2 && panels.every((p) => p.clip !== "full");
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, overflow: "hidden" }}>
      <InkFilter />
      {/* ground "night": near black, for a big number over a lifted-out subject. */}
      {ground && <AbsoluteFill style={{ background: ground === "night" ? `radial-gradient(ellipse at 50% 42%, #1A202C 0%, ${NIGHT} 62%, #04060A 100%)` : `radial-gradient(ellipse at 50% 55%, ${colors.panel} 0%, ${colors.background} 62%, ${NIGHT} 100%)` }} />}
      {backdrop && <Backdrop {...backdrop} />}
      {panels.map((p, i) => (
        <Panel key={i} {...p} />
      ))}
      {split && (
        <svg width={W} height={H} style={{ position: "absolute" }}>
          <line x1={W / 2 + LEAN / 2} y1={-10} x2={W / 2 - LEAN / 2} y2={H + 10} stroke={colors.text} strokeWidth={10} />
        </svg>
      )}
      {heat && <Heat corners={heat === "corners"} />}
      {/* Darker behind the words only; the rest of the picture stays bright. */}
      {headline && style === "top" && (
        <AbsoluteFill style={{ background: "linear-gradient(to bottom, rgba(8, 11, 18, 0.78) 0%, rgba(8, 11, 18, 0.45) 22%, rgba(8, 11, 18, 0) 40%)" }} />
      )}
      {((headline && style === "block") || quote) && (
        <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 11, 18, 0.82) 0%, rgba(8, 11, 18, 0.4) 26%, rgba(8, 11, 18, 0) 46%)" }} />
      )}
      {chart && <TrendChart {...chart} />}
      {cards.map((c, i) => (
        <Card key={i} {...c} />
      ))}
      {versus && <Versus {...versus} />}
      {strike && <Strike {...strike} />}
      {stamp && <Stamp {...stamp} />}
      {panels.map((p, i) => p.label && <Label key={i} {...p.label} />)}
      {receipt && <Receipt {...receipt} />}
      {number && <BigNumber {...number} />}
      {arrow && <Arrow {...arrow} />}
      {quote && <Quote {...quote} />}
      {headline && style === "top" && (
        <div style={{ position: "absolute", top: 22, left: 0, width: W, textAlign: "center", color: colors.text, textShadow: shadow }}>
          {kicker && <div style={{ fontFamily: fonts.display, fontWeight: 600, fontSize: 46, letterSpacing: 8, lineHeight: 1.05 }}>{kicker.toUpperCase()}</div>}
          <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: size, lineHeight: 0.98, letterSpacing: 1 }}>
            {headline
              .toUpperCase()
              .split(" ")
              .map((word, j) => (
                <span key={j} style={{ color: accents.has(bare(word)) ? colors.accent : undefined }}>
                  {j ? " " : ""}
                  {word}
                </span>
              ))}
          </div>
        </div>
      )}
      {headline && style === "block" && <Block headline={headline} accents={accents} />}
    </AbsoluteFill>
  );
}

// The hook in two or three short lines at the bottom left, its key words on an
// amber block, the way news-explainer channels set theirs.
export const blockLines = (headline, most = 12) => {
  const lines = [];
  for (const word of headline.toUpperCase().split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last && `${last} ${word}`.length <= most) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.slice(0, 3);
};
function Block({ headline, accents }) {
  const lines = blockLines(headline);
  const size = Math.min(124, ...lines.map((l) => fit(l, 700, 124, 0.5)));
  return (
    <div style={{ position: "absolute", left: 34, bottom: 34, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
      {lines.map((line, i) => (
        <div key={i} style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: size, lineHeight: 0.98, letterSpacing: 1, whiteSpace: "nowrap" }}>
          {line.split(" ").map((word, j) =>
            accents.has(bare(word)) ? (
              <span key={j} style={{ background: colors.accent, color: colors.ink, padding: "2px 14px 0", marginLeft: j ? 12 : 0, boxShadow: "0 8px 22px rgba(0, 0, 0, 0.55)" }}>
                {word}
              </span>
            ) : (
              <span key={j} style={{ color: colors.text, textShadow: shadow, marginLeft: j ? 12 : 0 }}>
                {word}
              </span>
            ),
          )}
        </div>
      ))}
    </div>
  );
}

// Rubber-stamp ink: speckled, the way a real stamp doesn't print solid.
function InkFilter() {
  return (
    <svg width={0} height={0} style={{ position: "absolute" }}>
      <filter id="ink">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.9 1.38" />
        <feComposite in="SourceGraphic" operator="in" />
      </filter>
    </svg>
  );
}

// One word stamped in red across what it's about: SUED, BANNED, CLOSED.
function Stamp({ word, at, width = 420, tilt = -10 }) {
  const size = fit(word, width - 76, 168, 0.52);
  const border = Math.max(9, Math.round(size / 12));
  return (
    <div style={{ position: "absolute", left: at[0], top: at[1], transform: `translate(-50%, -50%) rotate(${tilt}deg)`, filter: "url(#ink) drop-shadow(0 6px 14px rgba(0, 0, 0, 0.35))" }}>
      <div style={{ border: `${border}px solid ${RED}`, borderRadius: border * 1.3, padding: `2px ${Math.round(size / 5)}px 0`, background: "rgba(255, 255, 255, 0.88)" }}>
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: size, lineHeight: 0.92, letterSpacing: Math.round(size / 22), color: RED, whiteSpace: "nowrap" }}>{word.toUpperCase()}</div>
      </div>
    </div>
  );
}

// A red ban circle, or a big X, over what was barred, closed or lost.
function Strike({ shape = "ban", at, r }) {
  const sw = Math.max(26, r * 0.19);
  const d = r * 0.68;
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, filter: "drop-shadow(0 8px 18px rgba(0, 0, 0, 0.55))" }}>
      {shape === "ban" ? (
        <>
          <circle cx={at[0]} cy={at[1]} r={r - sw / 2} fill="none" stroke={RED} strokeWidth={sw} />
          <line x1={at[0] - d} y1={at[1] - d} x2={at[0] + d} y2={at[1] + d} stroke={RED} strokeWidth={sw} />
        </>
      ) : (
        [
          [-1, -1, 1, 1],
          [1, -1, -1, 1],
        ].map(([a, b, c, e], i) => <line key={i} x1={at[0] + a * d} y1={at[1] + b * d} x2={at[0] + c * d} y2={at[1] + e * d} stroke={RED} strokeWidth={sw * 1.15} strokeLinecap="round" />)
      )}
    </svg>
  );
}

// A logo or mascot, or a second picture: cut out with a white sticker edge when
// it has no background of its own, otherwise on a tilted white card.
function Card({ image, at, w, h, tilt = 0, look = "card", fill = false, light = false, glow = false }) {
  const src = staticFile(image.src);
  const box = { position: "absolute", left: at[0] - w / 2, top: at[1] - h / 2, width: w, height: h, transform: `rotate(${tilt}deg)` };
  if (look === "sticker") {
    const edge = 7;
    const outline = [`${edge}px 0`, `-${edge}px 0`, `0 ${edge}px`, `0 -${edge}px`].map((o) => `drop-shadow(${o} 0 #FFFFFF)`).join(" ");
    const r = Math.max(w, h) * 0.85;
    return (
      <>
        {/* On the plain ground, an amber light behind the mark. */}
        {glow && <div style={{ position: "absolute", left: at[0] - r, top: at[1] - r, width: r * 2, height: r * 2, borderRadius: "50%", background: `radial-gradient(circle, ${colors.accent}73 0%, ${colors.accent}2E 42%, ${colors.accent}00 70%)` }} />}
        <Img src={src} style={{ ...box, objectFit: "contain", filter: `${outline} drop-shadow(0 16px 26px rgba(0, 0, 0, 0.6))` }} />
      </>
    );
  }
  const pad = fill ? 12 : 26;
  return (
    <div
      style={{
        ...box,
        background: light ? colors.ink : "#FFFFFF",
        borderRadius: 10,
        padding: pad,
        boxSizing: "border-box",
        boxShadow: "0 18px 48px rgba(0, 0, 0, 0.6), 0 4px 10px rgba(0, 0, 0, 0.4)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <Img src={src} style={{ width: "100%", height: "100%", objectFit: fill ? "cover" : "contain", objectPosition: image.position ?? "50% 50%" }} />
    </div>
  );
}

function Versus({ at }) {
  return (
    <div style={{ position: "absolute", left: at[0], top: at[1], transform: "translate(-50%, -50%) rotate(-6deg)" }}>
      <div style={{ position: "relative", fontFamily: fonts.display, fontWeight: 800, fontSize: 132, lineHeight: 1, letterSpacing: 2 }}>
        <span style={{ position: "absolute", left: 0, top: 0, color: NIGHT, WebkitTextStroke: `14px ${NIGHT}` }}>VS</span>
        <span style={{ position: "relative", color: colors.accent, textShadow: "0 10px 26px rgba(0, 0, 0, 0.7)" }}>VS</span>
      </div>
    </div>
  );
}

// A thick hand-drawn arrow, curving from `from` to the thing at `to`, with a few
// words at its tail.
function Arrow({ from, to, words = "", color = RED }) {
  const [x0, y0] = from;
  const [x1, y1] = to;
  const [dx, dy] = [x1 - x0, y1 - y0];
  const len = Math.hypot(dx, dy) || 1;
  // Bow it upward, whichever way it points.
  let [nx, ny] = [-dy / len, dx / len];
  if (ny > 0) [nx, ny] = [-nx, -ny];
  const [cx, cy] = [(x0 + x1) / 2 + nx * len * 0.3, (y0 + y1) / 2 + ny * len * 0.3];
  const [tx, ty] = [x1 - cx, y1 - cy];
  const tl = Math.hypot(tx, ty) || 1;
  const [ux, uy] = [tx / tl, ty / tl];
  const head = Math.min(70, len * 0.35);
  const base = [x1 - ux * head, y1 - uy * head];
  const wing = head * 0.62;
  const points = [`${x1},${y1}`, `${base[0] - uy * wing},${base[1] + ux * wing}`, `${base[0] + uy * wing},${base[1] - ux * wing}`].join(" ");
  const shaft = `M ${x0} ${y0} Q ${cx} ${cy} ${base[0] + ux * 6} ${base[1] + uy * 6}`;
  const size = words ? fit(words, 360, 54, 0.5) : 0;
  return (
    <>
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, filter: "drop-shadow(0 6px 14px rgba(0, 0, 0, 0.55))" }}>
        <path d={shaft} fill="none" stroke={NIGHT} strokeWidth={30} strokeLinecap="round" />
        <polygon points={points} fill={NIGHT} stroke={NIGHT} strokeWidth={12} strokeLinejoin="round" />
        <path d={shaft} fill="none" stroke={color} strokeWidth={18} strokeLinecap="round" />
        <polygon points={points} fill={color} />
      </svg>
      {words && (
        <div
          style={{
            position: "absolute",
            left: x0,
            top: y0 + (y1 < y0 ? 18 : -18),
            transform: `translate(-50%, ${y1 < y0 ? "0" : "-100%"}) rotate(-3deg)`,
            background: color,
            color: "#FFFFFF",
            fontFamily: fonts.display,
            fontWeight: 800,
            fontSize: size,
            lineHeight: 1,
            padding: "8px 18px 4px",
            letterSpacing: 1,
            whiteSpace: "nowrap",
            boxShadow: "0 8px 20px rgba(0, 0, 0, 0.5)",
          }}
        >
          {words.toUpperCase()}
        </div>
      )}
    </>
  );
}

// One number as the whole callout, huge: red for a loss or a fall, green for a
// gain or a rise, with an arrow for its direction.
function BigNumber({ text, small = "", tone = "amber", trend = "none", at, width, smallSize = 44 }) {
  const color = TONE[tone] ?? TONE.amber;
  const shown = dashed(text);
  const arrowRoom = trend === "none" ? 0 : 0.5;
  const size = Math.min(250, Math.floor(width / (shown.length * 0.5 + arrowRoom)));
  const stroke = Math.round(size / 14);
  return (
    <div style={{ position: "absolute", left: at[0], top: at[1], transform: "translate(-50%, -50%)", display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: size * 0.08 }}>
        <div style={{ position: "relative", fontFamily: fonts.figure, fontWeight: 800, fontSize: size, lineHeight: 0.92, letterSpacing: 1, whiteSpace: "nowrap" }}>
          <span style={{ position: "absolute", left: 0, top: 0, color: NIGHT, WebkitTextStroke: `${stroke * 2}px ${NIGHT}` }}>{shown}</span>
          <span style={{ position: "relative", color, textShadow: `0 0 ${Math.round(size / 4)}px ${color}88, 0 10px 30px rgba(0, 0, 0, 0.7)` }}>{shown}</span>
        </div>
        {trend !== "none" && <TrendMark up={trend === "up"} color={color} size={size * 0.6} />}
      </div>
      {small && (
        <div style={{ marginTop: 10, background: NIGHT, color: colors.text, fontFamily: fonts.display, fontWeight: 800, fontSize: fit(small, width - 40, smallSize), lineHeight: 1, padding: "8px 16px 6px", letterSpacing: 1.5, whiteSpace: "nowrap" }}>
          {small.toUpperCase()}
        </div>
      )}
    </div>
  );
}
function TrendMark({ up, color, size }) {
  // A fat arrow after the number, pointing straight down for a fall and up for a rise.
  const pts = "10,30 58,30 58,8 92,50 58,92 58,70 10,70";
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ transform: `rotate(${up ? -90 : 90}deg)`, filter: `drop-shadow(0 6px 14px rgba(0, 0, 0, 0.6))`, overflow: "visible" }}>
      <polygon points={pts} fill={color} stroke={NIGHT} strokeWidth={6} strokeLinejoin="round" />
    </svg>
  );
}

// The video's own chart, drawn big: a line that falls or climbs, or bars with the
// one that matters coloured, its value tagged.
function TrendChart({ kind, points, highlight, tone = "red", box, first, last }) {
  const [bx, by, bw, bh] = box;
  const color = TONE[tone] ?? RED;
  const values = points.map((p) => p.value);
  const top = Math.max(...values, 0);
  const bottom = kind === "line" ? Math.min(...values) - (top - Math.min(...values)) * 0.15 : Math.min(0, ...values);
  const inner = [bx + 30, by + 70, bw - 60, bh - 130];
  const y = (v) => inner[1] + inner[3] - ((v - bottom) / (top - bottom || 1)) * inner[3];
  const hi = points[highlight] ?? points.at(-1);
  const tagText = hi.display ?? String(hi.value);
  const tagSize = fit(tagText, 300, 76, 0.5);
  let mark;
  let tagAt;
  if (kind === "line") {
    const x = (i) => inner[0] + (i / Math.max(1, points.length - 1)) * inner[2];
    const path = points.map((p, i) => `${i ? "L" : "M"} ${x(i)} ${y(p.value)}`).join(" ");
    const area = `${path} L ${x(points.length - 1)} ${inner[1] + inner[3]} L ${x(0)} ${inner[1] + inner[3]} Z`;
    const hx = x(points.indexOf(hi));
    tagAt = [Math.min(bx + bw - 30, Math.max(bx + 30, hx)), y(hi.value)];
    mark = (
      <>
        <defs>
          <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.45" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#trendFill)" />
        <path d={path} fill="none" stroke={color} strokeWidth={14} strokeLinejoin="round" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 12px ${color})` }} />
        <circle cx={hx} cy={y(hi.value)} r={16} fill={color} stroke="#FFFFFF" strokeWidth={6} />
      </>
    );
  } else {
    const slot = inner[2] / points.length;
    const barW = slot * 0.66;
    const zero = y(Math.max(bottom, 0));
    mark = points.map((p, i) => {
      const bx0 = inner[0] + slot * i + (slot - barW) / 2;
      const yv = y(p.value);
      if (p === hi) tagAt = [bx0 + barW / 2, Math.min(yv, zero)];
      return <rect key={i} x={bx0} y={Math.min(yv, zero)} width={barW} height={Math.max(6, Math.abs(zero - yv))} fill={p === hi ? color : "#5E6678"} rx={6} style={p === hi ? { filter: `drop-shadow(0 0 14px ${color})` } : undefined} />;
    });
  }
  return (
    <>
      <div style={{ position: "absolute", left: bx, top: by, width: bw, height: bh, background: "rgba(8, 11, 18, 0.78)", borderRadius: 14, boxShadow: "0 18px 40px rgba(0, 0, 0, 0.5)" }} />
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
        {[0, 1, 2, 3].map((i) => (
          <line key={i} x1={inner[0]} x2={inner[0] + inner[2]} y1={inner[1] + (inner[3] * i) / 3} y2={inner[1] + (inner[3] * i) / 3} stroke="rgba(255, 255, 255, 0.12)" strokeWidth={2} />
        ))}
        {mark}
      </svg>
      {kind === "line" && (
        <>
          <div style={{ position: "absolute", left: inner[0], top: inner[1] + inner[3] + 14, fontFamily: fonts.display, fontWeight: 600, fontSize: 30, color: colors.muted }}>{first}</div>
          <div style={{ position: "absolute", left: inner[0] + inner[2], top: inner[1] + inner[3] + 14, transform: "translateX(-100%)", fontFamily: fonts.display, fontWeight: 600, fontSize: 30, color: colors.muted }}>{last}</div>
        </>
      )}
      <div
        style={{
          position: "absolute",
          left: tagAt[0],
          top: tagAt[1] - 22,
          transform: `translate(${tagAt[0] > bx + bw - 160 ? "-90%" : "-50%"}, -100%)`,
          background: color,
          color: tone === "amber" ? colors.ink : "#FFFFFF",
          fontFamily: fonts.figure,
          fontWeight: 800,
          fontSize: tagSize,
          lineHeight: 1,
          padding: "8px 16px 4px",
          whiteSpace: "nowrap",
          boxShadow: "0 8px 20px rgba(0, 0, 0, 0.5)",
        }}
      >
        {dashed(tagText).toUpperCase()}
      </div>
    </>
  );
}

// A real person's words, as the narration quotes them, the second half on an
// amber block, with who said it.
export const quoteLines = (words) => {
  const all = words.split(/\s+/).filter(Boolean);
  if (all.length < 3) return [words];
  let best = 1;
  for (let i = 1; i < all.length; i++) {
    const a = all.slice(0, i).join(" ").length;
    const b = all.slice(i).join(" ").length;
    if (Math.abs(a - b) < Math.abs(all.slice(0, best).join(" ").length - all.slice(best).join(" ").length)) best = i;
  }
  return [all.slice(0, best).join(" "), all.slice(best).join(" ")];
};
function Quote({ words, who = "" }) {
  const lines = quoteLines(`\u201C${words.toUpperCase()}\u201D`);
  const size = Math.min(108, ...lines.map((l) => fit(l, 800, 108, 0.47)));
  return (
    <div style={{ position: "absolute", left: 34, bottom: 34, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
      {who && (
        <div style={{ background: NIGHT, color: colors.text, fontFamily: fonts.display, fontWeight: 600, fontSize: 34, letterSpacing: 2, padding: "6px 14px 4px", marginBottom: 6 }}>{who.toUpperCase()}</div>
      )}
      {lines.map((line, i) => (
        <div
          key={i}
          style={{
            fontFamily: fonts.display,
            fontWeight: 800,
            fontSize: size,
            lineHeight: 1,
            whiteSpace: "nowrap",
            padding: i ? "4px 14px 0" : 0,
            color: i ? colors.ink : colors.text,
            background: i ? colors.accent : "none",
            textShadow: i ? "none" : shadow,
            boxShadow: i ? "0 8px 22px rgba(0, 0, 0, 0.55)" : "none",
          }}
        >
          {line}
        </div>
      ))}
    </div>
  );
}

// A red-orange glow rising from the bottom, for a collapse, a loss, a danger.
// Behind a big number on the night ground: a faint grid and a chart line rising or
// falling across the frame, the way a market chart looks.
const JAG = [0, 40, -25, 30, -35, 20, -15, 35, -30, 25, -20, 30, -10, 15, 0];
function Backdrop({ trend = "down", tone = "red" }) {
  const color = TONE[tone] ?? RED;
  const n = JAG.length - 1;
  const points = JAG.map((j, i) => {
    const level = trend === "up" ? 1 - i / n : i / n;
    return `${Math.round((i / n) * W)},${Math.round(150 + level * (H - 300) + j)}`;
  }).join(" ");
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }}>
      {Array.from({ length: 7 }, (_, i) => (
        <line key={`h${i}`} x1={0} x2={W} y1={((i + 1) * H) / 8} y2={((i + 1) * H) / 8} stroke="#FFFFFF" strokeOpacity={0.05} strokeWidth={2} />
      ))}
      {Array.from({ length: 11 }, (_, i) => (
        <line key={`v${i}`} y1={0} y2={H} x1={((i + 1) * W) / 12} x2={((i + 1) * W) / 12} stroke="#FFFFFF" strokeOpacity={0.04} strokeWidth={2} />
      ))}
      <polyline points={points} fill="none" stroke={color} strokeOpacity={0.4} strokeWidth={10} strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 14px ${color})` }} />
    </svg>
  );
}

// The glow and flames across the bottom, or (corners) only in its two corners.
function Heat({ corners = false }) {
  const corner = (x) => `radial-gradient(ellipse 34% 60% at ${x}% 100%, rgba(255, 52, 0, 0.85) 0%, rgba(255, 98, 0, 0.35) 45%, rgba(255, 120, 0, 0) 100%)`;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ background: corners ? `${corner(0)}, ${corner(100)}` : "linear-gradient(to top, rgba(255, 52, 0, 0.82) 0%, rgba(255, 98, 0, 0.5) 16%, rgba(255, 120, 0, 0.18) 34%, rgba(255, 120, 0, 0) 50%)", mixBlendMode: "screen" }} />
      <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, mixBlendMode: "screen" }}>
        <defs>
          <filter id="flames" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.008 0.03" numOctaves="3" seed="11" />
            <feColorMatrix values="0 0 0 0 1  0 0 0 0 0.42  0 0 0 0 0.05  0 0 0 2.6 -1.1" />
          </filter>
          <linearGradient id="flameFade" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="0.5" stopColor="#000000" />
          </linearGradient>
          {[0, W].map((cx) => (
            <radialGradient key={cx} id={`flameCorner${cx}`} gradientUnits="userSpaceOnUse" cx={cx} cy={H} r={470}>
              <stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </radialGradient>
          ))}
          <mask id="flameMask">
            {corners ? [0, W].map((cx) => <rect key={cx} width={W} height={H} fill={`url(#flameCorner${cx})`} />) : <rect width={W} height={H} fill="url(#flameFade)" />}
          </mask>
        </defs>
        <rect width={W} height={H} filter="url(#flames)" mask="url(#flameMask)" />
      </svg>
    </AbsoluteFill>
  );
}

function Panel({ image, clip }) {
  const { src, width, height, focus, at, scale, circle } = image;
  const left = at[0] - focus[0] * scale;
  const top = at[1] - focus[1] * scale;
  const shape = {
    left: `polygon(0 0, ${W / 2 + LEAN / 2}px 0, ${W / 2 - LEAN / 2}px 100%, 0 100%)`,
    right: `polygon(${W / 2 + LEAN / 2}px 0, 100% 0, 100% 100%, ${W / 2 - LEAN / 2}px 100%)`,
  }[clip];
  return (
    <AbsoluteFill style={{ clipPath: shape }}>
      <Img src={staticFile(src)} style={{ position: "absolute", left, top, width: width * scale, height: height * scale, filter: "contrast(1.1) saturate(1.3) brightness(1.04)" }} />
      {circle && (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute" }}>
          <Mark d={loopPath(at[0], at[1], circle[0] * scale, circle[1] * scale, seedOf(src))} progress={1} color={colors.accent} width={12} />
        </svg>
      )}
    </AbsoluteFill>
  );
}

// A tag on the picture: a big number or word on a solid block, with a short line
// under it saying what it is.
const TONES = {
  amber: { background: colors.accent, color: colors.ink },
  red: { background: colors.danger, color: "#FFFFFF" },
  light: { background: colors.paper, color: colors.ink },
};
function Label({ big, small, tone = "amber", at, width }) {
  const look = TONES[tone] ?? TONES.amber;
  const bigSize = fit(big, width - 48, 116, 0.5);
  const smallSize = fit(small, width - 32, 40);
  return (
    <div style={{ position: "absolute", left: at[0] - width / 2, top: at[1], width, display: "flex", flexDirection: "column", alignItems: "center", filter: "drop-shadow(0 8px 18px rgba(0, 0, 0, 0.55))" }}>
      <div style={{ ...look, fontFamily: fonts.display, fontWeight: 800, fontSize: bigSize, lineHeight: 1, padding: "8px 22px 4px", letterSpacing: 1, whiteSpace: "nowrap" }}>{dashed(big).toUpperCase()}</div>
      {small && (
        <div style={{ background: colors.ink, color: colors.text, fontFamily: fonts.display, fontWeight: 800, fontSize: smallSize, lineHeight: 1, padding: "8px 14px 6px", letterSpacing: 1.5, marginTop: -2, whiteSpace: "nowrap" }}>
          {small.toUpperCase()}
        </div>
      )}
    </div>
  );
}

// A paper receipt, tilted, with one line that matters circled in pen and the rest
// left as blurred placeholder lines, so it reads at a glance as "this line is the
// big one".
function Receipt({ title, item, value, stamp, at }) {
  const [w, h] = [480, 490];
  const pad = 34;
  const teeth = 11;
  const edge = Array.from({ length: teeth * 2 + 1 }, (_, i) => `${100 - (i * 100) / (teeth * 2)}% ${i % 2 ? "100%" : "calc(100% - 20px)"}`).join(", ");
  const bar = (bw, bh = 15) => <div style={{ width: bw, height: bh, borderRadius: bh / 2, background: colors.inkMuted, opacity: 0.5 }} />;
  // The item and its value share one row; the value, the one that matters, gets
  // the room.
  const itemSize = fit(item, 160, 50);
  const itemWidth = item.length * itemSize * 0.48;
  const shown = dashed(value);
  const valueSize = fit(shown, w - pad * 2 - itemWidth - 40, 84, 0.56);
  return (
    <div style={{ position: "absolute", left: at[0] - w / 2, top: at[1] - h / 2, width: w, height: h, transform: "rotate(-5deg)", filter: "drop-shadow(0 18px 28px rgba(0, 0, 0, 0.6))" }}>
      <div style={{ position: "absolute", inset: 0, background: colors.paper, clipPath: `polygon(0 0, 100% 0, ${edge}, 0 calc(100% - 20px))`, padding: `30px ${pad}px` }}>
        <div style={{ fontFamily: fonts.mono, fontWeight: 500, fontSize: 32, color: colors.ink, textAlign: "center", letterSpacing: 2 }}>{title.toUpperCase()}</div>
        <div style={{ borderTop: `4px dashed ${colors.inkMuted}`, opacity: 0.5, margin: "16px 0 24px" }} />
        {[170, 130].map((bw, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", marginBottom: 24 }}>
            {bar(bw)}
            {bar(70)}
          </div>
        ))}
        <div style={{ borderTop: `4px solid ${colors.inkMuted}`, opacity: 0.45, margin: "4px 0 22px" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: fonts.display, fontWeight: 800, color: colors.ink, whiteSpace: "nowrap" }}>
          <span style={{ fontSize: itemSize }}>{item.toUpperCase()}</span>
          <span style={{ fontSize: valueSize, lineHeight: 1, position: "relative", display: "inline-block" }}>
            {shown}
            {/* The loop stretches to the value's own box, whatever its width. */}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", left: "-9%", top: "-32%", width: "118%", height: "164%", overflow: "visible" }}>
              <path d={loopPath(50, 50, 46, 42, seedOf(value))} fill="none" stroke={colors.accent} strokeWidth={11} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
          </span>
        </div>
      </div>
      {stamp && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: 52,
            transform: "translateX(-50%) rotate(-9deg)",
            border: `7px solid ${colors.danger}`,
            borderRadius: 10,
            color: colors.danger,
            fontFamily: fonts.display,
            fontWeight: 800,
            fontSize: 60,
            lineHeight: 1,
            padding: "8px 22px 2px",
            letterSpacing: 5,
            opacity: 0.92,
            whiteSpace: "nowrap",
          }}
        >
          {stamp.toUpperCase()}
        </div>
      )}
    </div>
  );
}
