// Graphics for words and sums: a quote card, a calculation worked out line by
// line, a receipt of fees printing, a dollar bill sliced into where it goes, and
// a price tag swinging on with its price jumping.
import { Easing, Img, interpolate, spring, staticFile } from "remotion";
import { colors, fonts, lookStyle } from "../theme.js";
import { Caption, Figure, Note, RED, counted, fit, landsAt, numberIn, progress, scaleOf, stacked, toneOf } from "./parts.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

// A quote on a paper card, the words coming in a line at a time and the key words
// (`key`, copied from the quote) swept with the highlighter; full screen, a framed
// photo of who said it, or what it's about, sits beside it. The quote must be word
// for word. g: { quote, who, role, when, key, photo }.
export function Quote({ g, move, box, size }) {
  const k = scaleOf(size === "full" ? "side" : size);
  const words = String(g.quote ?? "").split(/\s+/);
  const p = progress(move, { ease: Easing.linear });
  const shown = Math.ceil(p * words.length * 1.15);
  const key = String(g.key ?? "").toLowerCase();
  const keyStart = key ? words.join(" ").toLowerCase().indexOf(key) : -1;
  const sweep = progress(move, { delay: move.seconds * 0.95, seconds: 0.5 });
  let at = 0;
  const photo = size === "full" && g.photo;
  const photoIn = progress(move, { seconds: 0.6 });
  const fontSize = Math.min(54 * k, ((photo ? box.w * 0.55 : box.w) * 2.9) / Math.max(18, String(g.quote ?? "").length * 0.62));
  return (
    <div style={{ height: "100%", display: "flex", alignItems: "center", gap: 56 * k, justifyContent: "center" }}>
      {photo && (
        <div style={{ flex: "none", width: box.w * 0.34, height: box.w * 0.34 * 1.15, background: "#fff", padding: 14 * k, boxShadow: "0 18px 40px rgba(0,0,0,0.45)", transform: `rotate(${-3 + (1 - photoIn) * -6}deg) translateX(${(1 - photoIn) * -60}px)`, opacity: photoIn }}>
          <Img src={staticFile(g.photo)} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        </div>
      )}
      <div style={{ position: "relative", flex: 1, background: colors.paper, borderRadius: 14 * k, padding: `${44 * k}px ${48 * k}px ${36 * k}px`, boxShadow: "0 18px 44px rgba(0,0,0,0.45)" }}>
        <div style={{ position: "absolute", left: 22 * k, top: -46 * k, fontFamily: fonts.serif, fontWeight: 700, fontSize: 150 * k, lineHeight: 1, color: colors.accentOnPaper }}>{"“"}</div>
        <div style={{ fontFamily: fonts.serif, fontWeight: 600, fontSize, lineHeight: 1.28, color: colors.ink }}>
          {words.map((w, i) => {
            const start = at;
            at += w.length + 1;
            const inKey = keyStart >= 0 && start >= keyStart && start < keyStart + key.length;
            return (
              <span key={i} style={{ opacity: i < shown ? 1 : 0, backgroundImage: inKey ? `linear-gradient(${colors.marker}, ${colors.marker})` : "none", backgroundRepeat: "no-repeat", backgroundSize: `${sweep * 100}% 62%`, backgroundPosition: "0 85%" }}>
                {w}{" "}
              </span>
            );
          })}
        </div>
        <div style={{ marginTop: 22 * k, opacity: progress(move, { delay: move.seconds * 0.8, seconds: 0.4 }) }}>
          <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 30 * k, textTransform: lookStyle.caps, color: colors.ink }}>{g.who}</div>
          <div style={{ fontFamily: fonts.body, fontWeight: 600, fontSize: 21 * k, color: colors.inkMuted, marginTop: 2 }}>{[g.role, g.when].filter(Boolean).join(", ")}</div>
        </div>
      </div>
    </div>
  );
}

// A sum worked out a line at a time, each number with what it is, an operator
// before all but the first; a rule draws under them and the result lands in amber.
// g: { lines: [{ op, value, what }], result: { value, what }, label }.
export function Sum({ g, move, box, size }) {
  const k = scaleOf(size);
  const lines = g.lines ?? [];
  const n = lines.length + 1;
  const rowH = Math.min(92 * k, (box.h - 60 * k) / (n + 0.5));
  const each = move.seconds / n;
  const rule = progress(move, { delay: landsAt(g.result, each * lines.length + 0.15) - 0.25, seconds: 0.35 });
  const res = progress(move, { delay: landsAt(g.result, each * lines.length + 0.15), seconds: 0.7 });
  const opW = 60 * k;
  // As wide as the longest number, so a long one ("200 MILLION") never runs into its words.
  const numW = Math.max(300 * k, ...[...lines, g.result].filter(Boolean).map((l) => String(l.value ?? "").length * rowH * 0.78 * 0.5));
  const row = (op, value, what, i, hot, p) => (
    <div key={i} style={{ display: "flex", alignItems: "baseline", height: rowH, opacity: Math.min(1, p * 2), transform: `translateX(${(1 - p) * -24}px)` }}>
      <div style={{ width: opW, fontFamily: fonts.figure, fontWeight: 800, fontSize: rowH * 0.6, color: colors.muted, textAlign: "center" }}>{op ?? ""}</div>
      <div style={{ width: numW, textAlign: "right" }}>
        <Figure size={rowH * 0.78} color={hot ? colors.accent : colors.text}>
          {hot ? counted(value, p) : value}
        </Figure>
      </div>
      <div style={{ marginLeft: 28 * k, fontFamily: fonts.body, fontWeight: 600, fontSize: rowH * 0.36, color: hot ? colors.text : colors.muted, whiteSpace: "nowrap" }}>{what}</div>
    </div>
  );
  return (
    <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: size === "full" ? "center" : "flex-start" }}>
      <div style={{ minWidth: opW + numW + 260 * k }}>
        <Caption size={30 * k} style={{ marginBottom: 12 * k }}>
          {g.label}
        </Caption>
        {lines.map((l, i) => row(l.op, l.value, l.what, i, false, progress(move, { delay: landsAt(l, each * i), seconds: 0.45 })))}
        <div style={{ width: (numW + 220 * k) * rule, height: 5 * k, background: colors.text, borderRadius: 3, margin: `${6 * k}px 0 ${10 * k}px ${opW}px` }} />
        {g.result && row("=", g.result.value, g.result.what, "r", true, res)}
      </div>
    </div>
  );
}

// A receipt printing charges a line at a time: what each one is, and its amount
// only when the narration gives one. The key line prints on the highlight, and a
// running count ("3 FEES") in the corner jumps as each line prints. Lines marked
// `struck` (the ones that shouldn't be there, for what it should cost) are crossed
// out once the rest have printed, the count dropping with them. A total, when
// given, prints last under a dashed rule.
// g: { label, lines: [{ text, amount, key, struck }], count ("FEES"), total: { text, amount }, note }.
export function Fees({ g, move, box, size }) {
  const k = scaleOf(size);
  const lines = (g.lines ?? []).slice(0, 6);
  const struck = lines.map((l, i) => (l.struck ? i : -1)).filter((i) => i >= 0);
  // The move's time: most of it printing, then the crossing out, then the total.
  const strikeSpan = struck.length ? move.seconds * 0.25 : 0;
  const totalSpan = g.total ? move.seconds * 0.15 : 0;
  const printSpan = move.seconds - strikeSpan - totalSpan;
  const each = printSpan / Math.max(1, lines.length);
  const strikeEach = struck.length ? strikeSpan / struck.length : 0;
  const printAt = (i) => landsAt(lines[i], each * i);
  // Crossed out once the last has printed, whenever that is.
  const strikeFrom = Math.max(printSpan, ...lines.map((l, i) => (l.on == null ? 0 : printAt(i) + 0.5)));
  const printed = (i) => progress(move, { delay: printAt(i), seconds: Math.min(0.35, each * 0.9) });
  const crossed = (i) => (struck.includes(i) ? progress(move, { delay: strikeFrom + strikeEach * struck.indexOf(i), seconds: Math.min(0.35, strikeEach * 0.9) }) : 0);
  const totalP = g.total ? progress(move, { delay: landsAt(g.total, strikeFrom + strikeSpan), seconds: Math.min(0.4, totalSpan) }) : 0;
  // The running count, and the jump it gives when it changes.
  const now = move.frame / move.fps;
  const count = lines.filter((_, i) => printed(i) > 0.5 && crossed(i) < 0.5).length;
  const changes = [...lines.map((_, i) => printAt(i) + Math.min(0.35, each * 0.9) / 2), ...struck.map((_, j) => strikeFrom + strikeEach * j + Math.min(0.35, strikeEach * 0.9) / 2)].filter((t) => t <= now);
  const bump = changes.length ? 1 + 0.22 * Math.max(0, 1 - (now - Math.max(...changes)) / 0.3) : 1;
  const word = g.count ? (count === 1 ? String(g.count).toUpperCase().replace(/S$/, "") : String(g.count).toUpperCase()) : null;

  const width = Math.min(box.w * 0.9, 560 * k);
  const rowH = Math.min(58 * k, (box.h * 0.88) / (lines.length + (g.total ? 1.6 : 0) + (g.note ? 1 : 0) + 2.6));
  // One type size for every line, small enough for the longest to fit beside its amount.
  const room = width - 2 * 30 * k;
  const font = Math.min(rowH * 0.46, ...lines.map((l) => room / ((String(l.text).length + String(l.amount ?? "").length + 3) * 0.62)));
  const paperIn = progress(move, { seconds: 0.3 });
  const teeth = 16;
  const edge = Array.from({ length: teeth * 2 + 1 }, (_, i) => `${(i * 100) / (teeth * 2)}% ${i % 2 ? "100%" : `calc(100% - ${10 * k}px)`}`);
  const highlight = `linear-gradient(transparent 12%, ${colors.marker} 12%, ${colors.marker} 88%, transparent 88%)`;
  const type = { fontFamily: fonts.mono, fontSize: font, color: colors.ink, textTransform: "uppercase", letterSpacing: 1, whiteSpace: "nowrap" };
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: size === "full" ? "center" : "flex-start", gap: 18 * k }}>
      <div style={{ position: "relative", width, transform: `translateY(${(1 - paperIn) * 30 * k}px) rotate(-1.2deg)`, opacity: Math.min(1, paperIn * 2) }}>
        <div style={{ background: colors.paper, padding: `${20 * k}px ${30 * k}px ${30 * k}px`, clipPath: `polygon(0 0, 100% 0, ${[...edge].reverse().join(", ")})`, boxShadow: "0 14px 34px rgba(0, 0, 0, 0.45)" }}>
          {g.label && <div style={{ ...type, fontWeight: 700, fontSize: Math.min(rowH * 0.5, room / (String(g.label).length * 0.62)), textAlign: "center", color: colors.inkMuted }}>{g.label}</div>}
          <div style={{ margin: `${10 * k}px 0 ${8 * k}px`, borderTop: `${3 * k}px dashed ${colors.inkMuted}`, opacity: 0.6 }} />
          {lines.map((l, i) => {
            const p = printed(i);
            const x = crossed(i);
            return (
              <div key={i} style={{ height: rowH * Math.min(1, p * 1.6), overflow: "hidden" }}>
                <div style={{ position: "relative", height: rowH, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 * k, padding: `0 ${6 * k}px`, background: l.key ? highlight : "none", opacity: Math.min(1, p * 2), transform: `translateY(${(1 - p) * -rowH * 0.4}px)` }}>
                  <div style={{ ...type, fontWeight: l.key ? 700 : 500, opacity: 1 - x * 0.55 }}>{l.text}</div>
                  {l.amount && <div style={{ ...type, fontWeight: 700, opacity: 1 - x * 0.55 }}>{l.amount}</div>}
                  {x > 0 && <div style={{ position: "absolute", left: 0, top: rowH / 2 - 2 * k, width: `${x * 100}%`, height: 4 * k, background: RED, borderRadius: 2 * k }} />}
                </div>
              </div>
            );
          })}
          {g.total && (
            <div style={{ opacity: totalP }}>
              <div style={{ margin: `${8 * k}px 0 ${6 * k}px`, borderTop: `${3 * k}px dashed ${colors.inkMuted}`, opacity: 0.6, width: `${totalP * 100}%` }} />
              <div style={{ height: rowH * 1.1, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 * k, padding: `0 ${6 * k}px` }}>
                <div style={{ ...type, fontWeight: 700 }}>{g.total.text ?? "TOTAL"}</div>
                {g.total.amount && <div style={{ fontFamily: fonts.figure, fontWeight: 800, fontSize: rowH * 0.8, lineHeight: 1, color: colors.ink, padding: `0 ${8 * k}px`, background: highlight }}>{g.total.amount}</div>}
              </div>
            </div>
          )}
        </div>
        {word && count > 0 && (
          <div style={{ position: "absolute", top: -rowH * 0.55, right: -16 * k, padding: `${4 * k}px ${14 * k}px`, background: colors.accent, borderRadius: 6 * k, boxShadow: "0 8px 20px rgba(0, 0, 0, 0.4)", transform: `rotate(4deg) scale(${bump})` }}>
            <Figure size={rowH * 0.78} color={colors.ink}>{`${count} ${word}`}</Figure>
          </div>
        )}
      </div>
      {/* With a total timed to its words, the note waits for it: it may say more than the lines have yet. */}
      <Note size={22 * k} style={{ opacity: g.total?.on != null ? totalP : 1 }}>{g.note}</Note>
    </div>
  );
}

// A dollar bill sliced into where each part of it goes: the slices part, and the
// one that matters (`key`, default the last) lifts out in amber with its cents.
// g: { parts: [{ name, share (of 100) }], key, label, note }.
export function Dollar({ g, move, box, size }) {
  const k = scaleOf(size);
  const parts = g.parts ?? [];
  const total = parts.reduce((s, x) => s + Number(x.share), 0) || 100;
  const key = g.key ?? parts.length - 1;
  // The bill's width, so that it, its names, the caption and the note fit the box.
  const billW = Math.min(box.w * 0.92 - (key === parts.length - 1 ? 90 * k : 0), 760 * k, (box.h - 240 * k) / 0.42);
  const billH = billW * 0.42;
  const split = progress(move, { seconds: move.seconds * 0.5, ease: Easing.inOut(Easing.cubic) });
  const lift = progress(move, { delay: landsAt(parts[key], move.seconds * 0.5), seconds: Math.min(0.8, move.seconds * 0.5) });
  // Each part's cents and name come as they're said.
  const named = (part) => (part.on == null ? split : progress(move, { delay: landsAt(part, 0), seconds: 0.35 }));
  const gap = 10 * k * split;
  // Each name's line under the bill: the second when it would run into the one before.
  const lines = [];
  {
    const ends = [-Infinity, -Infinity];
    let at = 0;
    parts.forEach((part, i) => {
      const left = at + i * 10 * k;
      const width = String(part.name).length * (i === key ? 26 : 20) * k * 0.6;
      const line = left >= ends[0] || left < ends[1] ? 0 : 1;
      ends[line] = left + width + 8 * k;
      lines.push(line);
      at += (Number(part.share) / total) * billW;
    });
  }
  let x = 0;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: size === "corner" || size === "lower" ? "flex-start" : "center", gap: 26 * k }}>
      <Caption size={30 * k}>{g.label}</Caption>
      <div style={{ position: "relative", flex: "none", width: billW + gap * (parts.length - 1), height: billH + 110 * k }}>
        {parts.map((part, i) => {
          const w = (Number(part.share) / total) * billW;
          const left = x + i * gap;
          x += w;
          const hot = i === key;
          const up = hot ? lift : 0;
          return (
            <div key={i} style={{ position: "absolute", left, top: 60 * k - up * 50 * k, width: w, height: billH, overflow: "hidden", borderRadius: i === 0 ? `${8 * k}px 0 0 ${8 * k}px` : i === parts.length - 1 ? `0 ${8 * k}px ${8 * k}px 0` : 0, opacity: hot ? 1 : 1 - lift * 0.55, boxShadow: hot && lift > 0 ? `0 ${16 * k}px ${30 * k}px rgba(0,0,0,0.45)` : "none" }}>
              <div style={{ position: "absolute", left: -left + i * gap, top: 0, width: billW, height: billH, background: hot && lift > 0.5 ? `linear-gradient(135deg, ${colors.accent}, #E59A2F)` : "linear-gradient(135deg, #8DBF92 0%, #5E9A68 60%, #4F8659 100%)", border: `${3 * k}px solid #3E6E48` }}>
                <div style={{ position: "absolute", left: billW / 2 - billH * 0.32, top: billH * 0.18, width: billH * 0.64, height: billH * 0.64, borderRadius: "50%", border: `${3 * k}px solid #3E6E48`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: fonts.figure, fontWeight: 800, fontSize: billH * 0.4, color: "#2F5A38" }}>$1</div>
              </div>
              <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 6 * k, fontFamily: fonts.figure, fontWeight: 800, fontSize: Math.min(40 * k, w * 0.42), color: hot && lift > 0.5 ? colors.ink : "#fff", textShadow: hot && lift > 0.5 ? "none" : "0 2px 6px rgba(0,0,0,0.5)", opacity: named(part) }}>
                {Math.round(Number(part.share))}¢
              </div>
            </div>
          );
        })}
        {parts.map((part, i) => {
          const w = (Number(part.share) / total) * billW;
          const left = parts.slice(0, i).reduce((s, q) => s + (Number(q.share) / total) * billW, 0) + i * gap;
          const hot = i === key;
          const low = lines[i] === 1;
          return (
            <div key={`n${i}`} style={{ position: "absolute", left, width: Math.max(w, 90 * k), top: 60 * k + billH + (low ? 40 : 12) * k, fontFamily: fonts.display, fontWeight: 700, fontSize: (hot ? 26 : 20) * k, textTransform: lookStyle.caps, color: hot ? colors.accent : colors.muted, opacity: named(part) * (hot ? 1 : 1 - lift * 0.4), whiteSpace: "nowrap" }}>
              {part.name}
            </div>
          );
        })}
        {/* The part that matters: its cents beside the lifted slice (over it, when others follow). */}
        {parts[key] && (
          <div style={{ position: "absolute", left: parts.slice(0, key + (key === parts.length - 1 ? 1 : 0)).reduce((s, q) => s + (Number(q.share) / total) * billW, 0) + key * gap + (key === parts.length - 1 ? 16 * k : 0), top: key === parts.length - 1 ? 10 * k : -60 * k, opacity: lift, transform: `translateY(${(1 - lift) * 20}px)` }}>
            <Figure size={64 * k}>{Math.round(Number(parts[key].share))}¢</Figure>
          </div>
        )}
      </div>
      <Note size={21 * k}>{g.note}</Note>
    </div>
  );
}

// A price tag swinging in on its string, its price ticking from the old to the
// new; red when it went up, green when down. g: { from: "$3.49", value: "$5.69", label, note }.
export function Price({ g, move, box, size }) {
  const k = scaleOf(size);
  const { frame, fps } = move;
  const swing = spring({ frame, fps, config: { damping: 6, mass: 0.9, stiffness: 60 } });
  const angle = interpolate(swing, [0, 1], [38, 0]);
  const tick = progress(move, { delay: move.seconds * 0.35, seconds: move.seconds * 0.65, ease: Easing.inOut(Easing.cubic) });
  const a = numberIn(g.from) ?? 0;
  const b = numberIn(g.value) ?? 0;
  const color = toneOf(g.tone ?? (b >= a ? "down" : "up"));
  const now = tick < 1 ? counted(g.value, tick, a) : g.value;
  const tall = stacked(size);
  const tagW = tall ? Math.min(box.w * 0.85, 460 * k) : Math.min(box.w * 0.62, 430 * k);
  const tagH = tagW * 0.5;
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: tall ? "column" : "row", alignItems: tall ? "flex-start" : "center", gap: 40 * k, justifyContent: size === "corner" || size === "lower" || tall ? (tall ? "center" : "flex-start") : "center" }}>
      <div style={{ position: "relative", width: tagW, height: tagH + 70 * k, flex: "none" }}>
        <div style={{ position: "absolute", left: tagW * 0.1, top: 0, width: 3 * k, height: 70 * k, background: colors.muted, transformOrigin: "50% 0", transform: `rotate(${angle * 0.4}deg)` }} />
        <div style={{ position: "absolute", left: 0, top: 60 * k, width: tagW, height: tagH, transformOrigin: `${tagW * 0.1}px -50px`, transform: `rotate(${angle}deg)` }}>
          <svg width={tagW} height={tagH} style={{ position: "absolute", left: 0, top: 0, filter: "drop-shadow(0 12px 22px rgba(0,0,0,0.45))" }}>
            <path d={`M${tagH * 0.32},0 H${tagW - 10} Q${tagW},0 ${tagW},10 V${tagH - 10} Q${tagW},${tagH} ${tagW - 10},${tagH} H${tagH * 0.32} L0,${tagH / 2} Z`} fill={colors.paper} />
            <circle cx={tagH * 0.3} cy={tagH / 2} r={9 * k} fill={colors.background} />
          </svg>
          <div style={{ position: "absolute", left: tagH * 0.5, right: 18 * k, top: 0, bottom: 0, display: "flex", flexDirection: "column", justifyContent: "center" }}>
            {tick > 0.02 && (
              <div style={{ fontFamily: fonts.figure, fontWeight: 800, fontSize: tagH * 0.22, color: colors.inkMuted, textDecoration: `line-through ${RED}`, lineHeight: 1 }}>{g.from}</div>
            )}
            {/* A long value ("≈$30 / MONTH") gets smaller, never past the tag's edge. */}
            <Figure size={fit(g.value, tagW - tagH * 0.5 - 26 * k, tagH * 0.46)} color={tick > 0.02 ? color : colors.ink}>
              {tick > 0 ? now : g.from}
            </Figure>
          </div>
        </div>
      </div>
      <div>
        <Caption size={32 * k}>{g.label}</Caption>
        <Note size={21 * k} style={{ marginTop: 4 }}>{g.note}</Note>
      </div>
    </div>
  );
}

// A passage from a document with words blacked out; the bar slides off and the
// hidden words show, swept with the highlighter. The passage is the document's
// own words, with the part to reveal in [[double brackets]].
// g: { text: "... [[about 300 megawatts]] ...", source, label }.
export function Redact({ g, move, box, size }) {
  const k = scaleOf(size === "full" || size === "over" ? "side" : size);
  const text = String(g.text ?? "");
  const m = text.match(/^([\s\S]*?)\[\[([\s\S]+?)\]\]([\s\S]*)$/);
  // Only the first [[...]] is hidden; a second pair showed its brackets on screen
  // (Party City, 2026-12-29), so any after it reads as plain words.
  const plainWords = (s) => s.replace(/\[\[|\]\]/g, "");
  const [before, hidden, after] = m ? [m[1], m[2], plainWords(m[3])] : [plainWords(text), "", ""];
  const plain = before + hidden + after;
  const cardW = Math.min(box.w, size === "corner" ? box.w : 1150 * k);
  // The hidden words stay on one line (the bar covers them whole), so a long
  // phrase sets a smaller type rather than running off the card (2026-12-14).
  const fontSize = Math.min(44 * k, Math.sqrt(((cardW - 90 * k) * (box.h * 0.62)) / Math.max(40, plain.length) / 0.62) * 0.8, hidden ? (cardW - 96 * k) / (hidden.length * 0.58) : Infinity);
  const cardIn = progress(move, { seconds: 0.5 });
  const peel = progress(move, { delay: move.seconds * 0.4, seconds: move.seconds * 0.4, ease: Easing.inOut(Easing.cubic) });
  const mark = progress(move, { delay: move.seconds * 0.85, seconds: 0.45 });
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: size === "corner" || size === "lower" ? "flex-start" : "center", gap: 18 * k }}>
      <Caption size={30 * k} color={size === "over" ? colors.overlay : colors.text} style={{ width: cardW }}>
        {g.label}
      </Caption>
      <div style={{ width: cardW, background: colors.paper, borderRadius: 10 * k, padding: `${30 * k}px ${44 * k}px ${34 * k}px`, boxShadow: "0 18px 44px rgba(0,0,0,0.45)", opacity: cardIn, transform: `translateY(${(1 - cardIn) * 24}px) rotate(${-0.8 * cardIn}deg)` }}>
        {g.source && <div style={{ fontFamily: fonts.display, fontWeight: 700, fontSize: 20 * k, letterSpacing: 1.5, textTransform: "uppercase", color: colors.inkMuted, borderBottom: `${2 * k}px solid ${colors.inkMuted}55`, paddingBottom: 10 * k, marginBottom: 16 * k }}>{g.source}</div>}
        <div style={{ fontFamily: fonts.serif, fontWeight: 500, fontSize, lineHeight: 1.45, color: colors.ink }}>
          {before}
          {hidden && (
            <span style={{ position: "relative", whiteSpace: "nowrap", fontWeight: 700, backgroundImage: `linear-gradient(${colors.marker}, ${colors.marker})`, backgroundRepeat: "no-repeat", backgroundSize: `${mark * 100}% 62%`, backgroundPosition: "0 85%" }}>
              {hidden}
              <span
                style={{
                  position: "absolute",
                  left: -4 * k,
                  right: -4 * k,
                  top: "8%",
                  bottom: "4%",
                  background: "#111318",
                  borderRadius: 2 * k,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transformOrigin: "0% 50%",
                  transform: `translateX(${peel * 115}%) rotate(${peel * 7}deg)`,
                  opacity: 1 - interpolate(peel, [0.55, 1], [0, 1], clamp),
                  boxShadow: peel > 0 ? "0 6px 14px rgba(0,0,0,0.35)" : "none",
                }}
              >
                <span style={{ fontFamily: fonts.display, fontWeight: 700, fontSize: fontSize * 0.42, letterSpacing: 3, color: "#ffffffaa" }}>REDACTED</span>
              </span>
            </span>
          )}
          {after}
        </div>
      </div>
    </div>
  );
}
