import { Video } from "@remotion/media";
import { AbsoluteFill, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts, graded, lookStyle } from "../theme.js";

// A clip from an official meeting recording (src/clips.mjs), over everything
// else while it plays. Its sound is mixed into the narration track
// (src/inserts.mjs), so the video here is muted. Where and when it was
// recorded, and who's speaking, sit at the top left; what they say is
// captioned at the bottom, since meeting audio is often hard to hear, with the
// word being said lit up.
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const EDGE = 7;
const LINE_CHARS = 40;
const CAPTION_BOTTOM = 330;

function linesOf(words) {
  const lines = [];
  let line = null;
  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;
    const length = line ? line.words.reduce((n, x) => n + x.text.length + 1, 0) : 0;
    // A question of one word ("Kolpack?") stays with its answer ("Aye.").
    // "Ms." doesn't end a sentence, and "…" does: it marks where a clip was cut.
    const ended = line && ((/[.!…]$/.test(line.words.at(-1).text) && !/^(Mr|Mrs|Ms|Dr|Sen|Rep|Gov|St)\.$/.test(line.words.at(-1).text)) || (/\?$/.test(line.words.at(-1).text) && line.words.length > 1));
    if (!line || length + text.length > LINE_CHARS || w.at - line.end > 18 || ended) {
      lines.push((line = { start: w.at, end: w.end, words: [] }));
    }
    line.words.push({ ...w, text });
    line.end = w.end;
  }
  return lines.map((l, i) => ({ ...l, until: Math.max(l.end + 12, lines[i + 1]?.start ?? Infinity) }));
}

export function Clip({ clip }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  // In with a fade, out on a cut: fading out let the scene the clip interrupted
  // show through again for its last frames, before the next scene came in.
  const fade = interpolate(frame, [0, EDGE], [0, 1], clamp);
  const labelIn = interpolate(frame, [EDGE, EDGE + 10], [0, 1], clamp);
  const lines = linesOf(clip.words);
  const line = lines.find((l) => frame >= l.start - 2 && frame < Math.min(l.until, l.end + 45));
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, opacity: fade }}>
      <AbsoluteFill style={{ transform: `scale(${interpolate(frame, [0, durationInFrames], [1.02, 1.06])})` }}>
        <Video src={staticFile(clip.src)} muted style={{ width: "100%", height: "100%", objectFit: "cover", filter: graded(undefined, { clip: true }) }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 0% 0%, rgba(8, 12, 20, 0.78) 0%, rgba(8, 12, 20, 0) 45%)" }} />
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.25) 0%, rgba(8, 12, 20, 0) 18%)" }} />
      <div style={{ position: "absolute", left: 70, top: 58, opacity: labelIn, transform: `translateY(${(1 - labelIn) * -12}px)` }}>
        {clip.where && (
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: fonts.body, fontWeight: 700, fontSize: 28, letterSpacing: 1.5, color: colors.overlay, textTransform: lookStyle.caps, textShadow: "0 1px 6px rgba(0,0,0,0.8)" }}>
            <div style={{ width: 16, height: 16, borderRadius: 8, background: colors.danger }} />
            {clip.where}
          </div>
        )}
        {(clip.speaker || clip.role) && (
          <div style={{ marginTop: 16, paddingLeft: 18, borderLeft: `6px solid ${colors.accent}` }}>
            <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 60, lineHeight: 1, letterSpacing: 1, color: colors.overlay, textTransform: lookStyle.caps, textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>
              {clip.speaker ?? clip.role}
            </div>
            {clip.speaker && clip.role && <div style={{ marginTop: 6, fontFamily: fonts.body, fontWeight: 600, fontSize: 30, color: colors.accent, textShadow: "0 1px 6px rgba(0,0,0,0.8)" }}>{clip.role}</div>}
          </div>
        )}
      </div>
      {line && (
        // Above the lower third a city's own video often carries (its name, the date, a note that comments are the speaker's opinions), which stays readable.
        <div style={{ position: "absolute", left: 0, right: 0, bottom: CAPTION_BOTTOM, display: "flex", justifyContent: "center" }}>
          <div style={{ padding: "12px 26px 14px", background: "rgba(8, 12, 20, 0.78)", borderRadius: 8, fontFamily: fonts.body, fontWeight: 700, fontSize: 46, lineHeight: 1.2, color: colors.overlay }}>
            {line.words.map((w, i) => (
              <span key={i} style={{ color: frame >= w.at - 1 && frame < (line.words[i + 1]?.at ?? line.end + 6) ? colors.accent : colors.overlay }}>
                {i ? " " : ""}
                {w.text}
              </span>
            ))}
          </div>
        </div>
      )}
      {clip.source && (
        <div style={{ position: "absolute", right: 28, bottom: 22, fontFamily: fonts.body, fontWeight: 500, fontSize: 20, color: "rgba(243, 239, 230, 0.72)", textShadow: "0 1px 3px rgba(0,0,0,0.9)" }}>
          {clip.soundOnly ? "Audio" : "Video"}: {clip.source}
        </div>
      )}
    </AbsoluteFill>
  );
}
