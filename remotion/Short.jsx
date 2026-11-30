import { Video } from "@remotion/media";
import { AbsoluteFill, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts } from "./theme.js";

// A YouTube Short cut from a finished video (props from src/shorts.mjs): the
// stretch of the video itself, whole, in the middle of a 1080×1920 frame (so
// on-screen credits like Google Earth's stay visible), a hook headline above it and
// the narration's words below, a few at a time, the spoken word lit.
//
// Shorts cover the top ~220 px with search and the bottom ~380 px and right ~140 px
// with the title and buttons, so everything sits clear of those.
const W = 1080;
const VIDEO_TOP = 660;
const VIDEO_H = Math.round((W * 9) / 16);
const CAPTION_TOP = VIDEO_TOP + VIDEO_H + 70;
const FADE = 0.25;

const bare = (word) => word.replace(/[^\p{L}\p{N}$%]/gu, "").toUpperCase();

export function Short({ src, from, duration, headline = "", accent = "", chunks = [] }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const accents = new Set(accent.split(/\s+/).map(bare).filter(Boolean));
  // The words on screen: the latest chunk to have started, until the next one does.
  const index = chunks.findLastIndex((c) => c.start <= t + 0.02);
  const chunk = index >= 0 && t < (chunks[index + 1]?.start ?? chunks[index].end + 0.6) ? chunks[index] : null;
  // The word being said: the latest to have started.
  const lit = chunk ? chunk.words.findLastIndex((w) => w.start <= t + 0.02) : -1;
  const pop = chunk ? interpolate(t - chunk.start, [0, 0.12], [0.9, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
  const volume = (f) => Math.min(1, f / fps / FADE, (duration - f / fps) / FADE);

  return (
    <AbsoluteFill style={{ background: `radial-gradient(120% 70% at 50% 45%, ${colors.panel} 0%, ${colors.background} 70%)` }}>
      <div
        style={{
          position: "absolute",
          top: 250,
          left: 60,
          width: W - 120,
          height: VIDEO_TOP - 290,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          fontFamily: fonts.display,
          fontWeight: 800,
          fontSize: headline.length > 16 ? 112 : 132,
          lineHeight: 0.98,
          letterSpacing: 1,
          color: colors.text,
          textShadow: "0 6px 24px rgba(0,0,0,0.5)",
        }}
      >
        <div>
          {headline
            .toUpperCase()
            .split(/\s+/)
            .map((word, i) => (
              <span key={i} style={{ color: accents.has(bare(word)) ? colors.accent : undefined }}>
                {i ? " " : ""}
                {word}
              </span>
            ))}
        </div>
      </div>
      <div style={{ position: "absolute", top: VIDEO_TOP, left: 0, width: W, height: VIDEO_H, overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,0.55)" }}>
        <Video src={staticFile(src)} trimBefore={Math.round(from * fps)} volume={volume} objectFit="contain" style={{ width: "100%", height: "100%" }} />
      </div>
      {chunk && (
        <div
          style={{
            position: "absolute",
            top: CAPTION_TOP,
            left: 70,
            width: W - 70 - 150,
            textAlign: "center",
            fontFamily: fonts.display,
            fontWeight: 800,
            fontSize: 96,
            lineHeight: 1.05,
            color: colors.text,
            textShadow: "0 4px 0 rgba(0,0,0,0.85), 0 0 18px rgba(0,0,0,0.6)",
            transform: `scale(${pop})`,
          }}
        >
          {chunk.words.map((w, i) => {
            const spoken = i === lit;
            return (
              <span key={i} style={{ color: spoken ? colors.accent : colors.text }}>
                {i ? " " : ""}
                {w.text.toUpperCase()}
              </span>
            );
          })}
        </div>
      )}
    </AbsoluteFill>
  );
}
