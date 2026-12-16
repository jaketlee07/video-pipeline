import { Audio, Video } from "@remotion/media";
import { AbsoluteFill, Easing, Img, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts } from "./theme.js";

// A Short made as a Short (props from src/short.mjs): full-screen vertical pictures on
// straight cuts, what they show popping in on the word that names it, and the
// narration a few words at a time just below the middle.
//
// Where things go, so nothing sits under YouTube's own buttons and text: pictures and
// labels from 220 to 1030, captions around 1130, a second label down to 1480, and
// nothing that matters below 1540 or in the last 140 px on the right from there down.
const W = 1080;
const H = 1920;
const CAPTION_Y = 1130;
const MOVING = /\.(mp4|mov|webm)$/i;
const OUT = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const OUTLINE = { WebkitTextStroke: "14px rgba(8,12,20,0.92)", paintOrder: "stroke fill" };
const headline = { fontFamily: fonts.display, fontWeight: 800, textTransform: "uppercase", lineHeight: 0.96, letterSpacing: 0.5, color: colors.overlay };

// A picture filling the frame. `view` is [centre x, centre y, width], as shares of the
// picture, so a move is from one view to another; it never shows past the picture's edge.
// A video plays from `start` seconds in, without its sound.
function Full({ file, w, h, from, to, t, length, blur = 0, dim = 0, start: begins = 0 }) {
  const { fps } = useVideoConfig();
  const p = interpolate(t, [0, length], [0, 1], { ...OUT, easing: Easing.out(Easing.quad) });
  const start = from ?? [0.5, 0.5, 1];
  const [cx, cy, share] = start.map((v, i) => interpolate(p, [0, 1], [v, (to ?? start)[i]]));
  const scale = Math.max(W / (share * w), H / h);
  const left = Math.min(0, Math.max(W - w * scale, W / 2 - cx * w * scale));
  const top = Math.min(0, Math.max(H - h * scale, H / 2 - cy * h * scale));
  const style = { position: "absolute", left, top, width: w * scale, height: h * scale, maxWidth: "none", filter: blur ? `blur(${blur}px) saturate(1.5)` : undefined };
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {MOVING.test(file) ? <Video src={staticFile(file)} muted trimBefore={Math.round(begins * fps)} style={style} /> : <Img src={staticFile(file)} style={style} />}
      {dim > 0 && <AbsoluteFill style={{ background: colors.shade, opacity: dim }} />}
    </AbsoluteFill>
  );
}

// Part of a picture on a card, popped or slid in: `crop` is [left, top, right, bottom]
// as shares of it, `box` [centre x, centre y, width] in the frame. `pad` leaves white
// round the crop (half as much above and below).
function Piece({ part, p, t }) {
  const pad = part.pad ?? 0;
  const [x0, y0, x1, y1] = part.crop ?? [0, 0, 1, 1];
  const [cx, cy, width] = part.box;
  const scale = (width - pad * 2) / ((x1 - x0) * part.w);
  const height = part.circle ? width : (y1 - y0) * part.h * scale + pad;
  const slide = { left: [-W, 0], right: [W, 0], top: [0, -H / 2], bottom: [0, H / 2] }[part.enter];
  const [dx, dy] = slide ? slide.map((d) => d * (1 - p)) : [0, 0];
  const out = part.outAt != null ? interpolate(t, [part.outAt, part.outAt + 0.35], [0, 1], OUT) : 0;
  const drift = 1 + Math.max(0, t - part.at) * 0.012;
  return (
    <div
      style={{
        position: "absolute",
        left: cx - width / 2 + dx,
        top: cy - height / 2 + dy,
        width,
        height,
        overflow: "hidden",
        borderRadius: part.circle ? "50%" : part.card === false ? 0 : 28,
        background: part.card === false ? undefined : "#fff",
        boxShadow: part.card === false ? undefined : "0 24px 70px rgba(0,0,0,0.5)",
        border: part.circle ? "8px solid #fff" : undefined,
        boxSizing: "border-box",
        filter: out ? `grayscale(${out}) brightness(${1 - out * 0.45})` : undefined,
        transform: `rotate(${(part.rotate ?? 0) + out * (part.fall ?? 0)}deg) scale(${(slide ? 1 : p) * drift})`,
      }}
    >
      <div style={{ position: "absolute", left: pad, right: pad, top: pad / 2, bottom: pad / 2, overflow: "hidden" }}>
        <Img src={staticFile(part.file)} style={{ position: "absolute", left: -x0 * part.w * scale - (part.circle ? 8 : 0), top: -y0 * part.h * scale - (part.circle ? 8 : 0), width: part.w * scale, height: part.h * scale, maxWidth: "none" }} />
      </div>
    </div>
  );
}

function Words({ part, p }) {
  const accents = new Set((part.accent ?? "").toUpperCase().split(/\s+/).filter(Boolean));
  const block = part.style === "block";
  return (
    <div style={{ position: "absolute", left: 50, width: W - 100, top: part.y, textAlign: "center", transform: `translateY(-50%) rotate(${part.rotate ?? 0}deg) scale(${0.7 + 0.3 * p})`, opacity: Math.min(1, p * 2) }}>
      <span style={{ ...headline, display: "inline-block", whiteSpace: "pre-line", fontSize: part.size ?? 130, ...(block ? { background: colors.accent, color: colors.shade, padding: "12px 34px 16px", borderRadius: 12 } : OUTLINE) }}>
        {part.text.split(/( |\n)/).map((w, i) => (
          <span key={i} style={{ color: !block && accents.has(w.toUpperCase()) ? colors.accent : undefined }}>
            {w}
          </span>
        ))}
      </span>
    </div>
  );
}

function Stamp({ part, t, still }) {
  const p = still && part.at <= 0.001 ? 1 : interpolate(t - part.at, [0, 0.14], [0, 1], { ...OUT, easing: Easing.in(Easing.quad) });
  return (
    <div style={{ position: "absolute", left: part.box[0], top: part.box[1], transform: `translate(-50%, -50%) rotate(${part.rotate ?? -10}deg) scale(${2.4 - 1.4 * p})`, opacity: p }}>
      <div style={{ ...headline, whiteSpace: "nowrap", fontSize: part.size ?? 170, color: "#fff", background: colors.danger, border: "10px solid #fff", borderRadius: 18, padding: "8px 40px 16px", boxShadow: "0 18px 50px rgba(0,0,0,0.5)" }}>{part.text}</div>
    </div>
  );
}

// A pen ring drawn round something: `box` is [centre x, centre y, half width, half height].
function Ring({ part, t }) {
  const [cx, cy, rx, ry] = part.box;
  const p = interpolate(t - part.at, [0, 0.35], [0, 1], { ...OUT, easing: Easing.inOut(Easing.quad) });
  // Started at the upper left and run a little past where it began, as a hand would.
  const points = Array.from({ length: 73 }, (_, i) => {
    const angle = ((-130 + i * 5.2) * Math.PI) / 180;
    const grow = 1 + (i / 72) * 0.04;
    return `${(cx + rx * grow * Math.cos(angle)).toFixed(1)},${(cy + ry * grow * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");
  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
      {["rgba(8,12,20,0.75)", colors.accent].map((stroke, i) => (
        <polyline key={i} points={points} fill="none" stroke={stroke} strokeWidth={i ? 14 : 24} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={`${p} 2`} opacity={p > 0 ? 1 : 0} />
      ))}
    </svg>
  );
}

// A highlighter drawn across a line of a document: `box` is [left, top, width, height].
function Marker({ part, t }) {
  const [x, y, w, h] = part.box;
  const p = interpolate(t - part.at, [0, 0.5], [0, 1], { ...OUT, easing: Easing.inOut(Easing.quad) });
  return <div style={{ position: "absolute", left: x, top: y, width: w * p, height: h, background: colors.marker, mixBlendMode: "multiply" }} />;
}

// A figure counting up: `value`, with a `prefix` ($ unless it says otherwise) and `suffix`.
function Count({ part, t }) {
  const p = interpolate(t - part.at, [0, part.seconds ?? 1.1], [0, 1], { ...OUT, easing: Easing.out(Easing.cubic) });
  // Counted in steps that suit its size, so the last figures don't flicker; exact at the end.
  // A figure with decimals keeps as many of them all the way up.
  const places = (String(part.value).split(".")[1] ?? "").length;
  const step = places ? 10 ** -places : 10 ** Math.max(0, Math.floor(Math.log10(Math.abs(part.value) || 1)) - 2);
  const value = p >= 1 ? part.value : Math.round((part.value * p) / step) * step;
  return (
    <div style={{ position: "absolute", left: 0, width: W, top: part.y, textAlign: "center", transform: `translateY(-50%) scale(${1 + 0.06 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - part.at - (part.seconds ?? 1.1)) / 0.25)))})` }}>
      <span style={{ ...headline, ...OUTLINE, fontFamily: fonts.figure ?? fonts.display, fontSize: part.size ?? 270, color: colors.accent, fontVariantNumeric: "tabular-nums" }}>{`${part.prefix ?? "$"}${value.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places })}${part.suffix ?? ""}`}</span>
    </div>
  );
}

// A hundred coins, `lit` of them lighting one after another from `litAt`: a percentage
// as something to see.
function Grid({ part, p, t }) {
  const cell = part.size / 10;
  const since = t - (part.litAt ?? part.at);
  return (
    <div style={{ position: "absolute", left: (W - part.size) / 2, top: part.y - part.size / 2, width: part.size, height: part.size, opacity: Math.min(1, p * 2) }}>
      {Array.from({ length: 100 }, (_, i) => {
        const on = i < part.lit ? interpolate(since - (i / part.lit) * Math.min(0.9, part.lit * 0.12), [0, 0.18], [0, 1], { ...OUT, easing: Easing.out(Easing.back(2)) }) : 0;
        return (
          <div key={i} style={{ position: "absolute", left: (i % 10) * cell + cell * 0.1, top: Math.floor(i / 10) * cell + cell * 0.1, width: cell * 0.8, height: cell * 0.8, borderRadius: "50%", background: "rgba(255,255,255,0.2)", transform: `scale(${1 + on * 0.12})` }}>
            <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: colors.accent, opacity: Math.min(1, on), boxShadow: "0 4px 14px rgba(0,0,0,0.45)" }} />
          </div>
        );
      })}
    </div>
  );
}

// An empty place in a row, waiting for what goes there.
const Slot = ({ part, p, t }) => {
  const [cx, cy, width] = part.box;
  return (
    <div style={{ position: "absolute", left: cx - width / 2, top: cy - width / 2, width, height: width, borderRadius: "50%", border: `8px dashed ${colors.overlay}`, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(8,12,20,0.55)", transform: `scale(${p * (part.pulse ? 1 + 0.06 * Math.sin(t * 9) : 1)})` }}>
      <span style={{ ...headline, fontSize: width * 0.6, color: colors.accent }}>?</span>
    </div>
  );
};

const KINDS = { image: Piece, text: Words, stamp: Stamp, ring: Ring, marker: Marker, count: Count, grid: Grid, slot: Slot };

function Shot({ shot }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps; // from the shot's start
  // Each cut lands with a small punch.
  const punch = shot.still ? 1 : interpolate(t, [0, 0.2], [1.07, 1], { ...OUT, easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: `scale(${punch})` }}>
        {shot.file && <Full {...shot} t={t} length={shot.end - shot.at} />}
        {shot.parts.map((raw, i) => {
          const part = { ...raw, at: raw.at - shot.at, outAt: raw.outAt == null ? null : raw.outAt - shot.at, litAt: raw.litAt == null ? null : raw.litAt - shot.at };
          if (t < part.at || (raw.untilAt != null && t >= raw.untilAt - shot.at)) return null;
          const Kind = KINDS[part.type];
          // What's there as the shot starts is already in place, so the cut lands on it.
          // On the Short's first shot nothing slides in either: its first frame has to
          // hold the whole picture.
          const p = part.at <= 0.001 && (!part.enter || shot.still) ? 1 : spring({ frame: frame - part.at * fps, fps, config: { damping: 14, stiffness: 210, mass: 0.7 } });
          return <Kind key={i} part={part} p={p} t={t} still={shot.still} />;
        })}
      </AbsoluteFill>
      {shot.credit && <div style={{ position: "absolute", left: 40, top: 1500, maxWidth: 860, fontFamily: fonts.body, fontWeight: 600, fontSize: 23, color: colors.overlay, background: "rgba(8,12,20,0.62)", padding: "5px 12px", borderRadius: 8 }}>{shot.credit}</div>}
    </AbsoluteFill>
  );
}

const shown = (word) => word.replace(/^["“‘(]+|["”’),.;:]+$/g, "");

function Captions({ lines }) {
  const { fps } = useVideoConfig();
  const t = useCurrentFrame() / fps;
  const line = lines.findLast((l) => l.start <= t + 0.03);
  if (!line || t > line.end) return null;
  const lit = line.words.findLastIndex((w) => w.start <= t + 0.03);
  const pop = interpolate(t - line.start, [0, 0.1], [0.86, 1], OUT);
  return (
    <div style={{ position: "absolute", left: 60, width: W - 120, top: CAPTION_Y, textAlign: "center", transform: `translateY(-50%) scale(${pop})` }}>
      <span style={{ ...headline, ...OUTLINE, fontSize: 112 }}>
        {line.words.map((w, i) => (
          <span key={i} style={{ color: i === lit ? colors.accent : undefined }}>
            {i ? " " : ""}
            {shown(w.text)}
          </span>
        ))}
      </span>
    </div>
  );
}

export function VerticalShort({ shots = [], captions = [], sfx = [], music = false }) {
  const { fps } = useVideoConfig();
  const f = (s) => Math.round(s * fps);
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, fontSynthesis: "none" }}>
      {shots.map((shot, i) => (
        <Sequence key={i} from={f(shot.at)} durationInFrames={Math.max(1, f(shot.end) - f(shot.at))} premountFor={15} name={`shot ${i + 1}`}>
          <Shot shot={shot} />
        </Sequence>
      ))}
      <Captions lines={captions} />
      {shots.length > 0 && <Audio src={staticFile("narration.wav")} />}
      {music && <Audio src={staticFile("music.wav")} />}
      {sfx.map((e, i) => (
        <Sequence key={`sfx-${i}`} from={f(e.at)} name={`sfx ${e.sound}`}>
          <Audio src={staticFile(`sfx/${e.sound}.mp3`)} volume={e.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
