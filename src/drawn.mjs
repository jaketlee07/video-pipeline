// How much of a video is drawn scenes (plain figures acting out what's said, the
// "drawing" graphic), and which pictures keep coming back. The owner leans toward drawn
// scenes, though not every video needs them (2026-12-28), after one with 54 pictures in 93 places felt like the same
// photo over and over. The storyboard prints this before the render and the review after.
// It's a guide: it says what looks thin, and stops nothing.

export const FEW_PER_MINUTE = 0.6;
export const LONG_WITHOUT = 120;
export const OPENING = 120;
export const MOST_SHOWINGS = 2;

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** From the render's scenes (frames from the start, beats in seconds or frames as the render has them). */
export function drawnReport(scenes, { fps = 30, seconds } = {}) {
  const shown = scenes.filter((s) => s.kind !== "end" && s.frames > 0);
  const end = seconds ?? Math.max(0, ...shown.map((s) => (s.from + s.frames) / fps));
  const spans = [];
  const pictures = new Map();
  for (const s of shown) {
    for (const b of (s.beats ?? []).filter((x) => x.kind === "graphic" && (x.g?.kind ?? x.graphic) === "drawing")) {
      const from = (s.from + b.at) / fps;
      spans.push({ from, to: Math.min((s.from + (b.until ?? s.frames)) / fps, (s.from + s.frames) / fps) });
    }
    // A picture a drawing covers from its first moment never shows.
    const covered = (s.beats ?? []).some((b) => b.kind === "graphic" && (b.g?.kind ?? b.graphic) === "drawing" && b.at / fps < 0.5 && (b.until ?? s.frames) >= s.frames - fps / 2);
    if (covered || s.held) continue;
    for (const src of new Set([s.media?.src, ...(s.photos?.shots ?? []).map((p) => p.src)].filter(Boolean))) pictures.set(src, [...(pictures.get(src) ?? []), s.from / fps]);
  }
  spans.sort((a, b) => a.from - b.from);
  let at = 0;
  let longest = { from: 0, to: 0 };
  for (const x of [...spans, { from: end, to: end }]) {
    if (x.from - at > longest.to - longest.from) longest = { from: at, to: x.from };
    at = Math.max(at, x.to);
  }
  return {
    count: spans.length,
    share: Math.round((spans.reduce((n, x) => n + x.to - x.from, 0) / Math.max(1, end)) * 100),
    perMinute: Math.round((spans.length / Math.max(1, end / 60)) * 10) / 10,
    inOpening: spans.filter((x) => x.from < OPENING).length,
    longest: { seconds: Math.round(longest.to - longest.from), at: `${clock(longest.from)}–${clock(longest.to)}` },
    repeats: [...pictures].filter(([, t]) => t.length > MOST_SHOWINGS).map(([src, t]) => ({ src, at: t.map(clock) })),
  };
}

/** The same in lines to read, each thin spot saying what to do about it. */
export function drawnLines(r) {
  const thin = [
    r.perMinute < FEW_PER_MINUTE && "few for a video: look for actions and processes the figures could act out",
    r.inOpening === 0 && "none in the first two minutes, where they matter most",
    r.longest.seconds > LONG_WITHOUT && `none from ${r.longest.at}`,
  ].filter(Boolean);
  return [
    `Drawn scenes: ${r.count} (${r.share}% of the video, ${r.inOpening} in the first two minutes)${thin.length ? `. To look at: ${thin.join("; ")}` : ""}`,
    ...r.repeats.map((p) => `Shown ${p.at.length} times: ${p.src} (${p.at.join(", ")}). A drawn scene could take one of these.`),
  ];
}
