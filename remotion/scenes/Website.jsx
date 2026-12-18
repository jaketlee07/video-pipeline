import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { BOTTOM_SPACE, colors, fonts, lookStyle } from "../theme.js";
import { Desk, Trail } from "./Document.jsx";
import { Mark, loopPath, seedOf, strokePath } from "./Scribble.jsx";

// How long marked words stay up, fully marked, before the shot cuts, in seconds.
const MARK_HOLD = 1.3;
const WINDOW = { width: 1560, top: 64 };
const BAR = 62;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const ease = Easing.inOut(Easing.cubic);
// Where the marked words end up once the camera has pushed in on them.
const FOCUS_AT = [960, 470];
// A highlighter on white paper: laid over the page with multiply, so the text stays black.
const HIGHLIGHTER = "rgba(255, 190, 50, 0.75)";
// A printed article: the page as a sheet on the desk, tilted, marked with a
// yellow highlighter.
const PAPER = { width: 1400, top: 70, tilt: 13, turn: 2.2 };
const PAPER_HIGHLIGHTER = "rgba(255, 222, 40, 0.78)";

// "amazon.com" or "sec.gov/cgi-bin/…", for the address bar.
function shortURL(url) {
  try {
    const u = new URL(url);
    const path = u.pathname === "/" ? "" : u.pathname;
    const text = `${u.hostname.replace(/^www\./, "")}${path}`;
    return text.length > 72 ? `${text.slice(0, 71)}…` : text;
  } catch {
    return url;
  }
}

const monthYear = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function Lock() {
  return (
    <svg width={18} height={22} viewBox="0 0 18 22">
      <rect x={1} y={9} width={16} height={12} rx={3} fill={colors.inkMuted} />
      <path d="M4.5 9V6.5a4.5 4.5 0 0 1 9 0V9" fill="none" stroke={colors.inkMuted} strokeWidth={2.4} />
    </svg>
  );
}

// When a copy of the page is from, on its picture.
function DateTag({ iso, top }) {
  return (
    <div
      style={{
        position: "absolute",
        left: 32,
        top,
        padding: "8px 22px 4px",
        borderRadius: 8,
        background: "rgba(14, 20, 32, 0.86)",
        fontFamily: fonts.display,
        fontWeight: 800,
        fontSize: 64,
        lineHeight: 1,
        letterSpacing: 1,
        textTransform: lookStyle.caps,
        color: colors.text,
        boxShadow: "0 6px 18px rgba(0, 0, 0, 0.35)",
      }}
    >
      {monthYear(iso)}
    </div>
  );
}

// A page over time: the copy from each date in turn, a line sweeping across the
// window to reveal the next, each tagged with its month.
// The pictures are taller than the window, so the tags sit at the bottom of what shows.
function Versions({ versions, width, height, view, durationInFrames, fps, frame }) {
  const n = versions.length;
  return versions.map((v, i) => {
    const start = Math.max(1.2 * fps, durationInFrames * 0.85 * (i / n));
    const wipe = i === 0 ? 1 : interpolate(frame, [start, start + 1.2 * fps], [0, 1], { ...clamp, easing: ease });
    if (wipe <= 0) return null;
    const line = wipe * width;
    return (
      <div key={v.src}>
        <div style={{ position: "absolute", inset: 0, clipPath: wipe < 1 ? `inset(0 ${width - line}px 0 0)` : "none" }}>
          <Img src={staticFile(v.src)} style={{ display: "block", width, height }} />
          <DateTag iso={v.archived} top={view - 110} />
        </div>
        {wipe < 1 && <div style={{ position: "absolute", top: 0, bottom: 0, left: line - 3, width: 6, background: colors.accent, boxShadow: `0 0 24px ${colors.accent}` }} />}
      </div>
    );
  });
}

// The marks on the page, in its pixels: a highlighter over each line of a quote,
// a pen underline under each line of a headline, or a pen circle around a few
// words. The lines are marked one after another as `progress` goes from 0 to the
// number of lines.
function Marks({ website: w, scale, progress, seed, highlighter = HIGHLIGHTER }) {
  const lines = w.marks;
  if (w.mark === "circle") {
    const f = w.focus;
    const d = loopPath((f.x + f.width / 2) * scale, (f.y + f.height / 2) * scale, (f.width * scale) / 2 + 28, (f.height * scale) / 2 + 20, seed);
    return <Mark d={d} progress={progress} color={colors.accent} width={7} />;
  }
  return lines.map((r, i) => {
    const [x0, x1] = [r.x * scale - 4, (r.x + r.width) * scale + 4];
    const p = Math.min(1, Math.max(0, progress - i));
    if (w.mark === "underline") return <Mark key={i} d={strokePath(x0, x1, (r.y + r.height) * scale + 4, seed + i)} progress={p} color={colors.accent} width={6} />;
    return <Mark key={i} d={strokePath(x0, x1, (r.y + r.height * 0.5) * scale, seed + i)} progress={p} color={highlighter} width={r.height * scale * 0.95} cap="butt" />;
  });
}

// A sheet of paper's grain and the light falling across it.
function PaperGrain() {
  return (
    <>
      <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, mixBlendMode: "multiply", opacity: 0.14 }}>
        <filter id="paper-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="7" />
          <feColorMatrix values="0 0 0 0 0.55  0 0 0 0 0.52  0 0 0 0 0.48  0 0 0 1 0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#paper-grain)" />
      </svg>
      <div style={{ position: "absolute", inset: 0, mixBlendMode: "multiply", background: "linear-gradient(160deg, rgba(255, 252, 240, 0) 0%, rgba(236, 228, 210, 0.35) 55%, rgba(200, 190, 170, 0.45) 100%)" }} />
    </>
  );
}

// A real web page (or PDF, on a PDF viewer's gray) in a browser window on the
// desk, or, for a source a document scene cites (`paper`), the article printed
// out and lying on the desk, tilted, with its words highlighted in yellow. It scrolls down to the words that matter, the camera pushes in on them so
// they can be read, and they get marked. Without marks, it scrolls gently down the
// page. A page over time stays at its top and wipes from one date's copy to the
// next. The caption says where the page is from and, for an archived copy, when.
// With `trail` (a paper trail: the records shown before it), those float in the
// dark behind the printed page.
export function Website({ website }) {
  // Words on a page sit among other lines, which a circle around them would cut
  // through, so they're highlighted instead.
  const w = website.mark === "circle" ? { ...website, mark: "highlight" } : website;
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const seed = seedOf(`${w.url}${w.archived ?? ""}`);
  const paper = Boolean(w.paper);
  // A paper trail shows on its own a moment before the page lands on it.
  const trail = paper && w.trail?.length ? w.trail : null;
  const delay = trail ? Math.max(0.6 * fps, Math.min(1.5 * fps, durationInFrames * 0.2)) : 0;
  const enter = spring({ frame: frame - delay, fps, config: { damping: 18, mass: 0.8 } });
  const top = paper ? PAPER.top : WINDOW.top;
  const width = paper ? PAPER.width : WINDOW.width;
  const bar = paper ? 0 : BAR;
  const bottom = 1080 - BOTTOM_SPACE - 56;
  const windowHeight = bottom - top;
  const viewHeight = windowHeight - bar;
  const scale = width / w.width;
  const pageHeight = w.height * scale;
  const maxScroll = Math.max(0, pageHeight - viewHeight);
  const focus = w.focus ?? null;
  const lines = w.marks ?? [];
  const versions = w.versions?.length > 1 ? w.versions : null;

  // Down to the marked words, or a gentle way down the page.
  const target = versions ? 0 : focus ? Math.min(maxScroll, Math.max(0, (focus.y + focus.height / 2) * scale - viewHeight * 0.45)) : Math.min(maxScroll, viewHeight * 0.5);
  // Marked words far down (a long report's later page) open about a screen above
  // them, never on the cover: the move still reads as a scroll, without seconds of
  // title page or blank paper first.
  const from = focus ? Math.max(0, target - viewHeight * 1.1) : 0;
  const scrollStart = 0.9 * fps + delay;
  const scrollEnd = focus
    ? scrollStart + Math.min(durationInFrames * 0.4, Math.max(0.6 * fps, ((target - from) / 900) * fps))
    : Math.max(1.2 * fps, durationInFrames * 0.6);
  const scroll = interpolate(frame, [scrollStart, scrollEnd], [from, target], { ...clamp, easing: ease });

  // The push in: enough to make body text readable, less for a headline.
  // `zoom` on the pick (set by hand) goes closer, for small type on a wide page.
  const zoomTo = w.zoom ? w.zoom : focus ? Math.min(w.mark === "underline" ? 1.2 : 1.45, Math.max(1, 1150 / (focus.width * scale))) : 1;
  const zoom = interpolate(frame, [scrollEnd, scrollEnd + 1.1 * fps], [0, 1], { ...clamp, easing: ease });
  const fx = (1920 - width) / 2 + (focus ? (focus.x + focus.width / 2) * scale : width / 2);
  const fy = top + bar + (focus ? (focus.y + focus.height / 2) * scale - target : viewHeight / 2);
  const k = 1 + (zoomTo - 1) * zoom;
  // Lines read from the left, so the push in keeps the page's left edge on screen
  // (sliding right), as far as the marked words still fit: a cut falls at the ends
  // of lines, never their starts.
  const tx0 = (FOCUS_AT[0] - fx) * (k > 1 ? zoom : 0);
  const onScreen = (x) => fx + (x - fx) * k + tx0;
  const markEnd = (1920 - width) / 2 + (focus ? (focus.x + focus.width) * scale : width);
  const tx = tx0 + Math.max(0, Math.min(24 - onScreen((1920 - width) / 2), 1880 - onScreen(markEnd)));
  const camera = `translate(${tx}px, ${(FOCUS_AT[1] - fy) * (k > 1 ? zoom : 0)}px) scale(${k})`;

  // The marks go on a beat after the scroll, or sooner and quicker in a short shot, so
  // the marked words stay up MARK_HOLD before the cut: the Ticketmaster hook's pages
  // cut about half a second after their highlight (2026-12-15).
  const spare = durationInFrames - MARK_HOLD * fps - scrollEnd;
  const drawFor = Math.max(0.4 * fps, Math.min(Math.min(1.6, 0.55 * Math.max(1, lines.length)) * fps, spare));
  const markStart = scrollEnd + Math.max(0, Math.min(0.5 * fps, spare - drawFor));
  const marked = interpolate(frame, [markStart, markStart + drawFor], [0, w.mark === "circle" ? 1 : lines.length], clamp);
  const push = interpolate(frame, [0, durationInFrames], [1, 1.03]);
  const site = shortURL(w.url).split("/")[0];
  const when = versions ? null : (w.date ?? (w.archived ? monthYear(w.archived) : null));
  const caption = [site, when, w.archived ? "via the Wayback Machine" : null].filter(Boolean).join(" · ");
  // On paper, a headline is highlighted too, not underlined.
  const marks = paper && w.mark === "underline" ? { ...w, mark: "highlight" } : w;
  // The sheet flattens a little as the camera pushes in, so the marked words read.
  const side = seed % 2 ? 1 : -1;
  const sheetTilt = `rotateX(${PAPER.tilt - 8 * zoom}deg) rotateZ(${side * (PAPER.turn - 1.2 * zoom)}deg)`;

  return (
    <Desk>
      {trail && <Trail trail={trail} land={enter} dolly={interpolate(frame, [0, durationInFrames], [0, 160], clamp)} />}
      <AbsoluteFill style={{ transform: camera, transformOrigin: `${fx}px ${fy}px` }}>
        {paper ? (
          <AbsoluteFill style={{ alignItems: "center", perspective: 2600, perspectiveOrigin: `50% ${fy}px` }}>
            <div
              style={{
                position: "absolute",
                top,
                width,
                height: pageHeight,
                background: w.canvas ?? "#FFFFFF",
                boxShadow: "0 40px 90px rgba(0, 0, 0, 0.6), 0 3px 8px rgba(0, 0, 0, 0.35)",
                opacity: Math.min(1, enter),
                transformOrigin: `50% ${target + viewHeight * 0.45}px`,
                transform: `translateY(${interpolate(enter, [0, 1], [90, 0]) - scroll}px) ${sheetTilt} scale(${push})`,
              }}
            >
              <Img src={staticFile(w.src)} style={{ display: "block", width, height: pageHeight }} />
              <PaperGrain />
              {focus && (
                <svg width={width} height={pageHeight} style={{ position: "absolute", inset: 0, overflow: "visible", mixBlendMode: marks.mark === "highlight" ? "multiply" : "normal" }}>
                  <Marks website={marks} scale={scale} progress={marked} seed={seed} highlighter={PAPER_HIGHLIGHTER} />
                </svg>
              )}
            </div>
          </AbsoluteFill>
        ) : (
        <AbsoluteFill style={{ alignItems: "center" }}>
          <div
            style={{
              position: "absolute",
              top: WINDOW.top,
              width: WINDOW.width,
              height: windowHeight,
              borderRadius: 14,
              overflow: "hidden",
              background: w.canvas ?? "#FFFFFF",
              boxShadow: "0 30px 80px rgba(0, 0, 0, 0.55)",
              opacity: Math.min(1, enter),
              transform: `translateY(${interpolate(enter, [0, 1], [80, 0])}px) scale(${push})`,
            }}
          >
            <div style={{ height: BAR, boxSizing: "border-box", background: "#E9E6DF", display: "flex", alignItems: "center", gap: 24, padding: "0 24px", borderBottom: "1px solid rgba(0, 0, 0, 0.12)" }}>
              <div style={{ display: "flex", gap: 10 }}>
                {[colors.danger, colors.accent, colors.accent2].map((c) => (
                  <div key={c} style={{ width: 16, height: 16, borderRadius: 8, background: c }} />
                ))}
              </div>
              <div
                style={{
                  flex: 1,
                  height: 40,
                  borderRadius: 20,
                  background: "#FFFFFF",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "0 20px",
                  fontFamily: fonts.body,
                  fontWeight: 500,
                  fontSize: 22,
                  color: colors.ink,
                }}
              >
                <Lock />
                {shortURL(w.url)}
              </div>
            </div>
            <div style={{ position: "relative", height: viewHeight, overflow: "hidden" }}>
              <div style={{ position: "absolute", left: 0, top: -scroll, width: WINDOW.width, height: pageHeight }}>
                {versions ? (
                  <Versions versions={versions} width={WINDOW.width} height={pageHeight} view={viewHeight} durationInFrames={durationInFrames} fps={fps} frame={frame} />
                ) : (
                  <Img src={staticFile(w.src)} style={{ display: "block", width: WINDOW.width, height: pageHeight }} />
                )}
                {focus && (
                  <svg width={WINDOW.width} height={pageHeight} style={{ position: "absolute", inset: 0, overflow: "visible", mixBlendMode: w.mark === "highlight" ? "multiply" : "normal" }}>
                    <Marks website={w} scale={scale} progress={marked} seed={seed} />
                  </svg>
                )}
              </div>
            </div>
          </div>
        </AbsoluteFill>
        )}
      </AbsoluteFill>
      {/* Outside the camera move, so it stays put while the page is pushed in on.
          Pushed in, the page or sheet fills the frame, so the tag sits in the
          bottom corner over a dark edge, like a photo credit, never over the words
          being read. */}
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.85) 0%, rgba(8, 12, 20, 0) 9%)" }} />
      <AbsoluteFill style={{ alignItems: "flex-end" }}>
        <div
          style={{
            position: "absolute",
            borderRadius: 8,
            background: "rgba(14, 20, 32, 0.94)",
            fontFamily: fonts.mono,
            fontWeight: 500,
            color: colors.muted,
            opacity: Math.min(1, enter),
            bottom: 16,
            right: 24,
            fontSize: 20,
            padding: "4px 12px",
          }}
        >
          {caption}
        </div>
      </AbsoluteFill>
    </Desk>
  );
}
