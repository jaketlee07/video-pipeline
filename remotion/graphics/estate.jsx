// Graphics for what's left behind and who gets it: an inventory sheet whose
// "went to" column fills in as the story settles each line, and a line of who's
// served first, with the one that matters circled.
import { interpolate, spring } from "remotion";
import { colors, fonts, lookStyle } from "../theme.js";
import { ICONS } from "../scenes/Flow.jsx";
import { Mark, loopPath, seedOf } from "../scenes/Scribble.jsx";
import { Caption, Note, landsAt, progress, random, scaleOf, stacked } from "./parts.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

// The condensed capitals run a little under half an em a letter.
const fits = (text, width, max) => Math.max(10, Math.min(max, width / (Math.max(1, String(text ?? "").length) * 0.47)));

// How long the moves take: long enough for each step to land on its own.
const paced = (g, move, steps) => (g.seconds ? move.seconds : Math.min(2.8, Math.max(move.seconds, 0.35 + steps * 0.45)));

// An inventory sheet: what was left behind, line by line, and where each thing
// went. A line with no `to` is still blank; one that's `open` has an amber open
// circle and a dashed tag, since it isn't settled. When some lines are marked
// `now`, only those land (in amber) and the rest are already filled in, so the
// same sheet can come back through a video with a little more of it done.
// g: { label, left, went, items: [{ name, to, how, open, now }], note }.
export function Manifest({ g, move, box, size }) {
  const k = scaleOf(size);
  const items = (g.items ?? []).slice(0, 7);
  const narrow = stacked(size);
  const full = size === "full";
  const width = full ? Math.min(box.w, 830 * k) : box.w;
  const pad = (full ? 40 : 24) * k;
  const inner = width - 2 * pad;
  // In the narrow panel each line is two: the thing, then where it went under it.
  const rowH = Math.min((narrow ? 112 : 78) * k, (box.h - (g.note ? 44 * k : 0) - 2 * pad - 72 * k) / Math.max(1, items.length));
  const lineH = narrow ? rowH / 2 : rowH;
  const tick = lineH * 0.56;
  const lead = tick + 16 * k;
  const nameW = narrow ? inner - lead : inner * 0.46 - lead;
  const tagW = narrow ? inner - lead : inner * 0.54 - 12 * k;
  const nameSize = Math.min(...items.map((it) => fits(it.name, nameW, lineH * (narrow ? 0.76 : 0.6))));
  // `how` sits beside the tag, at 0.62 of its size (so about 0.68 of a letter's width).
  const wide = (it) => String(it.to ?? (it.open ? "NOT SETTLED" : "")) + "x".repeat(Math.ceil(String((!narrow && it.how) || "").length * 0.68));
  const tagSize = Math.min(...items.map((it) => fits(wide(it), tagW - 44 * k, lineH * (narrow ? 0.62 : 0.52))));

  const settled = (it) => Boolean(it.to || it.open);
  const some = items.some((it) => it.now);
  const landing = items.filter((it) => settled(it) && (!some || it.now));
  const seconds = paced(g, move, landing.length);
  const each = (seconds - 0.35) / Math.max(1, landing.length);
  const paperIn = progress(move, { seconds: 0.35 });
  const head = { fontFamily: fonts.mono, fontWeight: 700, fontSize: Math.min(20 * k, lineH * 0.34), letterSpacing: 1.5, color: colors.inkMuted, textTransform: "uppercase", whiteSpace: "nowrap" };

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: full ? "center" : "flex-start", gap: 16 * k }}>
      <div style={{ width, boxSizing: "border-box", padding: pad, background: colors.paper, borderRadius: 8 * k, boxShadow: "0 16px 40px rgba(0, 0, 0, 0.45)", opacity: Math.min(1, paperIn * 2), transform: `translateY(${(1 - paperIn) * 30 * k}px)` }}>
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: fits(g.label, inner, 40 * k), lineHeight: 1, color: colors.ink, textTransform: lookStyle.caps }}>{g.label}</div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10 * k, paddingBottom: 6 * k, borderBottom: `${3 * k}px solid ${colors.ink}` }}>
          <div style={head}>{g.left ?? "Left behind"}</div>
          <div style={{ ...head, width: narrow ? undefined : tagW }}>{g.went ?? "Went to"}</div>
        </div>
        {items.map((it, i) => {
          const turn = landing.indexOf(it);
          const fresh = turn >= 0;
          const at = landsAt(it, 0.35 + turn * each);
          const p = !settled(it) ? 0 : fresh ? progress(move, { delay: at, seconds: 0.3 }) : 1;
          const slap = fresh ? spring({ frame: Math.max(0, move.frame - at * move.fps), fps: move.fps, config: { damping: 12, mass: 0.5, stiffness: 190 } }) : 1;
          const rnd = random(`${it.name}-${i}`);
          const tilt = fresh ? -1.6 + rnd() * 1.4 : 0;
          const word = it.to ?? (it.open ? "Not settled" : null);
          // When some lines land now, an open one from before steps back to grey.
          const quiet = it.open && some && !it.now;
          // The names of lines settled before step back with them.
          const past = some && !it.now && (it.to || it.open);
          const look = quiet
            ? { background: "transparent", border: `${3 * k}px dashed ${colors.inkMuted}`, color: colors.inkMuted }
            : it.open
            ? { background: "rgba(255, 255, 255, 0.5)", border: `${3 * k}px dashed ${colors.accentOnPaper}`, color: colors.accentOnPaper }
            : fresh
              ? { background: colors.accent, border: `${3 * k}px solid ${colors.accent}`, color: colors.ink }
              : { background: "transparent", border: `${3 * k}px solid transparent`, color: colors.inkMuted, paddingLeft: 0 };
          const mark = (
            <svg width={tick} height={tick} viewBox="0 0 40 40" style={{ flex: "none", overflow: "visible" }}>
              {it.open && p > 0 ? (
                <circle cx={20} cy={20} r={15} fill="none" stroke={quiet ? colors.inkMuted : colors.accentOnPaper} strokeWidth={5} strokeDasharray={95} strokeDashoffset={95 * (1 - p)} transform="rotate(-90 20 20)" />
              ) : (
                <>
                  <rect x={4} y={4} width={32} height={32} rx={4} fill="none" stroke={colors.inkMuted} strokeWidth={2.5} opacity={0.7} />
                  <Mark d="M10 21 L18 30 L36 4" progress={it.open ? 0 : p} color={colors.ink} width={5.5} />
                </>
              )}
            </svg>
          );
          const name = <div style={{ width: nameW, fontFamily: fonts.display, fontWeight: 800, fontSize: nameSize, lineHeight: 1, color: past ? colors.inkMuted : colors.ink, textTransform: lookStyle.caps, whiteSpace: "nowrap" }}>{it.name}</div>;
          const where = (
            <div style={{ width: tagW, height: lineH, display: "flex", alignItems: "center", gap: 14 * k }}>
              {p > 0 && word ? (
                <div style={{ flex: "none", padding: `${(narrow ? 2 : 4) * k}px ${12 * k}px`, borderRadius: 5 * k, ...look, opacity: Math.min(1, slap * 2.5), transform: `rotate(${tilt}deg) scale(${interpolate(slap, [0, 1], [1.5, 1])})`, transformOrigin: "20% 50%" }}>
                  <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: tagSize, lineHeight: 1, textTransform: lookStyle.caps, whiteSpace: "nowrap" }}>{word}</div>
                </div>
              ) : (
                <div style={{ width: "72%", height: 0, borderBottom: `${3 * k}px dotted ${colors.inkMuted}`, opacity: 0.55, transform: `translateY(${lineH * 0.18}px)` }} />
              )}
              {p > 0 && it.how && !narrow && <div style={{ fontFamily: fonts.body, fontWeight: 600, fontSize: tagSize * 0.62, lineHeight: 1.15, color: colors.inkMuted, whiteSpace: "nowrap", opacity: fresh ? progress(move, { delay: at + 0.2, seconds: 0.3 }) : 1 }}>{it.how}</div>}
            </div>
          );
          return (
            <div key={i} style={{ height: rowH, display: "flex", alignItems: narrow ? "flex-start" : "center", gap: 16 * k, borderBottom: i < items.length - 1 ? `${1.5 * k}px solid rgba(27, 34, 51, 0.16)` : "none", boxSizing: "border-box" }}>
              {narrow ? (
                <>
                  <div style={{ height: lineH, display: "flex", alignItems: "center" }}>{mark}</div>
                  <div>
                    <div style={{ height: lineH * 0.9, display: "flex", alignItems: "center" }}>{name}</div>
                    {where}
                  </div>
                </>
              ) : (
                <>
                  {mark}
                  {name}
                  {where}
                </>
              )}
            </div>
          );
        })}
      </div>
      <Note size={22 * k}>{g.note}</Note>
    </div>
  );
}

// A line of who's served first, front to back, each stepping into place in turn.
// The ones `served` lift with an amber tick, the one that matters (`key`) is
// circled with the pen, and `gets` says what each one gets. `gap` on an item draws
// dots before it: there are others in between that the story doesn't name. In the
// narrow places the front is at the top. g: { label, front, back, items:
// [{ name, icon, gets, served, key, gap }], note }.
export function Queue({ g, move, box, size }) {
  const k = scaleOf(size);
  const items = (g.items ?? []).slice(0, 5);
  const n = items.length;
  const down = size !== "full";
  const seconds = paced(g, move, n);
  const each = (seconds - 0.5) / Math.max(1, n);
  const stepAt = (i) => landsAt(items[i], i * each);
  const enter = (i) => spring({ frame: Math.max(0, move.frame - stepAt(i) * move.fps), fps: move.fps, config: { damping: 15, mass: 0.6 } });
  const then = (i) => progress(move, { delay: stepAt(i) + 0.3, seconds: 0.3 });
  const circle = progress(move, { delay: Math.max(seconds, ...items.map((it, i) => (it.on == null ? 0 : stepAt(i) + 0.5))) - 0.2, seconds: 0.5 });
  const gaps = items.filter((it, i) => it.gap && i).length;
  const head = (g.label ? 56 : 0) * k + (g.note ? 40 * k : 0);
  const end = { fontFamily: fonts.mono, fontWeight: 700, fontSize: 19 * k, letterSpacing: 1.5, color: colors.muted, textTransform: "uppercase", whiteSpace: "nowrap" };
  const dotsW = 74 * k;
  const gapW = 26 * k;

  const cardW = down ? box.w : Math.min(330 * k, (box.w - gapW * (n - 1) - dotsW * gaps) / n);
  const cardH = down ? Math.min(104 * k, (box.h - head - 64 * k - gaps * 46 * k) / n - 14 * k) : Math.min(230 * k, box.h - head - 130 * k);
  const textW = down ? cardW - cardH - 54 * k : cardW - 36 * k;
  const nameSize = Math.min(...items.map((it) => fits(it.name, textW, down ? cardH * 0.38 : 36 * k)));
  const getsSize = Math.min(...items.filter((it) => it.gets).map((it) => Math.min((down ? cardH * 0.24 : 20 * k), textW / (String(it.gets).length * 0.54))), 24 * k);

  const card = (it, i) => {
    const p = enter(i);
    const t = it.served ? then(i) : 0;
    const hot = it.served;
    const icon = (ICONS[it.icon] ?? ICONS.person)();
    const badge = 44 * k;
    const ring = { w: cardW + 26 * k, h: cardH + (down ? 12 : 26) * k };
    const slide = (1 - p) * 120 * k;
    return (
      <div key={i} style={{ position: "relative", width: cardW, height: cardH, flex: "none", opacity: Math.min(1, p * 2), transform: down ? `translateY(${slide * 0.5}px)` : `translate(${slide}px, ${-t * 18 * k}px)` }}>
        <div style={{ width: "100%", height: "100%", boxSizing: "border-box", borderRadius: 14 * k, background: colors.panel, border: `${3 * k}px solid ${hot && t > 0.5 ? colors.accent : colors.line}`, boxShadow: "0 12px 30px rgba(0, 0, 0, 0.35)", display: "flex", flexDirection: down ? "row" : "column", alignItems: "center", justifyContent: down ? "flex-start" : "center", gap: (down ? 16 : 12) * k, padding: down ? `0 ${18 * k}px` : `${14 * k}px ${16 * k}px` }}>
          <svg width={down ? cardH * 0.62 : cardH * 0.36} height={down ? cardH * 0.62 : cardH * 0.36} viewBox="0 0 64 64" fill="none" stroke={it.key || hot ? colors.accent : colors.text} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}>
            {icon}
          </svg>
          <div style={{ textAlign: down ? "left" : "center" }}>
            <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: nameSize, lineHeight: 1.02, color: colors.text, textTransform: lookStyle.caps, whiteSpace: "nowrap" }}>{it.name}</div>
            {it.gets && <div style={{ marginTop: 6 * k, fontFamily: fonts.body, fontWeight: 600, fontSize: getsSize, lineHeight: 1.2, color: hot ? colors.accent : colors.muted, whiteSpace: "nowrap", opacity: then(i) }}>{it.gets}</div>}
          </div>
        </div>
        {it.served && (
          <div style={{ position: "absolute", right: -badge * 0.3, top: -badge * 0.36, width: badge, height: badge, borderRadius: "50%", background: colors.accent, transform: `scale(${t})`, boxShadow: "0 6px 14px rgba(0, 0, 0, 0.4)" }}>
            <svg width={badge} height={badge} viewBox="0 0 40 40">
              <Mark d="M11 21 L18 28 L30 13" progress={t} color={colors.ink} width={5} />
            </svg>
          </div>
        )}
        {it.key && (
          <svg width={ring.w} height={ring.h} style={{ position: "absolute", left: -13 * k, top: (down ? -6 : -13) * k, overflow: "visible" }}>
            <Mark d={loopPath(ring.w / 2, ring.h / 2, ring.w / 2 + 4 * k, ring.h / 2 + 4 * k, seedOf(String(it.name)))} progress={circle} color={colors.accent} width={6 * k} />
          </svg>
        )}
      </div>
    );
  };
  // Others in between, not named.
  const dots = (i) => (
    <div key={`gap-${i}`} style={{ flex: "none", width: down ? cardW : dotsW, height: down ? 46 * k : cardH, display: "flex", alignItems: down ? "flex-start" : "center", paddingTop: down ? 6 * k : 0, boxSizing: "border-box", justifyContent: "center", gap: 9 * k, opacity: interpolate(enter(i), [0, 0.6], [0, 1], clamp) }}>
      {[0, 1, 2].map((d) => (
        <div key={d} style={{ width: 9 * k, height: 9 * k, borderRadius: "50%", background: colors.muted }} />
      ))}
    </div>
  );
  const row = items.flatMap((it, i) => (it.gap && i ? [dots(i), card(it, i)] : [card(it, i)]));
  const front = g.front ?? "Front of the line";
  const back = g.back ?? "Back";

  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: down ? "flex-start" : "center", gap: (down ? 12 : 30) * k }}>
      <Caption size={(down ? 28 : 34) * k}>{g.label}</Caption>
      {down ? (
        <>
          <div style={end}>{front}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 * k }}>{row}</div>
          <div style={{ ...end, opacity: then(n - 1) }}>{back}</div>
        </>
      ) : (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: gapW, paddingTop: 22 * k }}>{row}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 18 * k, marginTop: 30 * k }}>
            <div style={end}>{`◀ ${front}`}</div>
            <div style={{ flex: 1, height: 3 * k, background: colors.line, borderRadius: 2 }} />
            <div style={{ ...end, opacity: then(n - 1) }}>{back}</div>
          </div>
        </div>
      )}
      <Note size={21 * k}>{g.note}</Note>
    </div>
  );
}
