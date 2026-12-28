import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { creditsAt } from "../photoCredits.js";
import { BOTTOM_SPACE, colors, fonts, graded, lookStyle } from "../theme.js";
import { StyledLabel } from "./LookLabel.jsx";
import { YearTag } from "./YearTag.jsx";

// Several real photos edited together in one scene (src/photos.mjs plans them,
// src/footage.mjs finds them), each coming in as the narrator gets to it
// (`at`, in frames from the scene's start):
//   prints    two or three photos landing like prints on a table, over a
//             blurred copy of the first
//   pair      two side by side, the second wiping in on its cue
//   sequence  full-screen photos cutting from one to the next
//   person    a named person's photo as a print, with their name and role
// A shot can be a photo, a still from a meeting recording, or a clipping of a
// news article with its photo (the outlet shows on it).
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const TILT = [-3.5, 2.8, -2, 3.6];
// Where each print's centre sits, by how many there are.
const SPOTS = {
  1: [[960, 500]],
  2: [
    [600, 510],
    [1320, 550],
  ],
  3: [
    [470, 510],
    [960, 580],
    [1450, 500],
  ],
};
const BOX = { 1: [1080, 680], 2: [800, 580], 3: [600, 460] };
const BORDER = 14;

const fit = (shot, [bw, bh]) => {
  const r = (shot.width || 4) / (shot.height || 3);
  return r > bw / bh ? [bw, bw / r] : [bh * r, bh];
};

export function Photos({ photos, seed = 0 }) {
  const { layout, shots } = photos;
  if (!shots?.length) return <AbsoluteFill style={{ backgroundColor: colors.background }} />;
  const body =
    layout === "pair" && shots.length === 2 ? (
      <Pair shots={shots} />
    ) : layout === "sequence" ? (
      <Sequence shots={shots} seed={seed} />
    ) : layout === "person" ? (
      <Person shot={shots[0]} />
    ) : (
      <Prints shots={shots.slice(0, 3)} seed={seed} />
    );
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background }}>
      {body}
      {/* Darkens the bottom edge so photo credits stay readable. */}
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.55) 0%, rgba(8, 12, 20, 0) 14%)" }} />
      <Credits shots={shots} layout={layout} />
      <ShotYear shots={layout === "pair" || layout === "sequence" || layout === "person" ? shots : shots.slice(0, 3)} />
    </AbsoluteFill>
  );
}

// The year of the last old photo in (archive material only), changing as the next comes in.
function ShotYear({ shots }) {
  const frame = useCurrentFrame();
  const shown = shots.filter((s) => s.at <= frame).at(-1);
  if (!shown?.year) return null;
  return <YearTag key={shown.src} year={shown.year} at={shown.at} />;
}

// A photo blurred and darkened to fill the frame behind the prints.
function Blurred({ src }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const scale = interpolate(frame, [0, durationInFrames], [1.18, 1.26], clamp);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale})`, filter: graded("blur(28px) brightness(0.5) saturate(0.85)") }} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(8, 12, 20, 0) 30%, rgba(8, 12, 20, 0.55) 100%)" }} />
    </AbsoluteFill>
  );
}

// How far a print has landed, 0 to 1, with a little settle at the end.
function useLanding(at) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - at, fps, config: { damping: 15, mass: 0.7, stiffness: 140 } });
}

function Print({ shot, size, center, tilt, caption = true }) {
  const land = useLanding(shot.at);
  if (land <= 0.001) return null;
  const [w, h] = size;
  const [cx, cy] = center;
  const scale = interpolate(land, [0, 1], [1.3, 1]);
  const turn = tilt + interpolate(land, [0, 1], [7, 0]);
  return (
    <div
      style={{
        position: "absolute",
        left: cx - w / 2 - BORDER,
        top: cy - h / 2 - BORDER,
        width: w + 2 * BORDER,
        opacity: interpolate(land, [0, 0.35], [0, 1], clamp),
        transform: `scale(${scale}) rotate(${turn}deg)`,
      }}
    >
      <div style={{ padding: BORDER, background: colors.paper, boxShadow: `0 ${18 + 14 * land}px ${50 + 20 * land}px rgba(0, 0, 0, 0.55)` }}>
        <Img src={staticFile(shot.src)} style={{ display: "block", width: w, height: h, objectFit: "cover", filter: graded() }} />
      </div>
      {caption && (shot.person || shot.label) && <Caption shot={shot} />}
    </div>
  );
}

function Caption({ shot }) {
  return (
    <div style={{ display: "flex", justifyContent: "center", marginTop: 16 }}>
      <div style={{ padding: "8px 18px 10px", background: "rgba(14, 20, 32, 0.9)", borderLeft: `6px solid ${colors.accent}`, textAlign: "left" }}>
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 38, lineHeight: 1.05, letterSpacing: 1, color: colors.overlay, textTransform: lookStyle.caps }}>{shot.person ?? shot.label}</div>
        {shot.person && shot.role && <div style={{ marginTop: 4, fontFamily: fonts.body, fontWeight: 600, fontSize: 24, color: colors.overlayMuted }}>{shot.role}</div>}
      </div>
    </div>
  );
}

function Prints({ shots, seed }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const n = shots.length;
  const drift = interpolate(frame, [0, durationInFrames], [1, 1.04], clamp);
  return (
    <>
      <Blurred src={shots[0].src} />
      <AbsoluteFill style={{ transform: `scale(${drift})` }}>
        {shots.map((shot, i) => (
          <Print key={i} shot={shot} size={fit(shot, BOX[n])} center={SPOTS[n][i]} tilt={TILT[(seed + i) % TILT.length]} />
        ))}
      </AbsoluteFill>
    </>
  );
}

const PRINT = (width, height) => [width * 0.8, height * 0.72];

// Whether a photo comes into a panel as a print: a tall portrait, or a small photo
// (a 400-pixel portrait) that would blur if blown up to fill it.
const asPrint = (shot, width, height) => (shot.width || 4) / (shot.height || 3) < (width / height) * 0.75 || (shot.width || width) < width * 0.7;

// A photo filling a panel: covered when it's wide, or fitted as a print over a
// blurred copy of itself when it's a tall portrait that cover would crop to a face.
function Fill({ shot, width, height, zoomIn = true }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const t = interpolate(frame, [shot.at, durationInFrames], [0, 1], clamp);
  const scale = zoomIn ? 1.04 + 0.08 * t : 1.12 - 0.08 * t;
  if (!asPrint(shot, width, height))
    return <Img src={staticFile(shot.src)} style={{ position: "absolute", width, height, objectFit: "cover", transform: `scale(${scale})`, filter: graded() }} />;
  const [w, h] = fit(shot, PRINT(width, height));
  return (
    <div style={{ position: "absolute", width, height, overflow: "hidden" }}>
      <Img src={staticFile(shot.src)} style={{ position: "absolute", width, height, objectFit: "cover", transform: "scale(1.2)", filter: graded("blur(26px) brightness(0.45)") }} />
      <div style={{ position: "absolute", left: (width - w) / 2 - BORDER, top: (height - h) / 2 - BORDER - 30, padding: BORDER, background: colors.paper, boxShadow: "0 24px 60px rgba(0,0,0,0.55)", transform: `scale(${0.98 + 0.03 * t})` }}>
        <Img src={staticFile(shot.src)} style={{ display: "block", width: w, height: h, objectFit: "cover", filter: graded() }} />
      </div>
    </div>
  );
}

// Where a print in a panel ends, for its label.
function printEdges(shot, width, height) {
  const [w, h] = fit(shot, PRINT(width, height));
  return { left: (width - w) / 2 - BORDER, bottom: (height + h) / 2 + BORDER - 30 };
}

// `under` is the print a label belongs to: it sits below its edge, not across it.
function PanelLabel({ shot, opacity = 1, under = null }) {
  if (!shot.person && !shot.label) return null;
  // In a look with boxed labels, the same box at the top left as on any photo: at the
  // bottom, a number tag dimmed it (Rite Aid, 2026-12-27).
  if (lookStyle.label !== "bar") return <StyledLabel text={shot.person ?? shot.label} note={shot.person ? shot.role : null} p={opacity} low={shot.low} />;
  return (
    <>
      <AbsoluteFill style={{ background: `linear-gradient(transparent 55%, ${colors.background}E8 100%)`, opacity }} />
      <div style={{ position: "absolute", left: under?.left ?? 48, right: 48, ...(under ? { top: under.bottom + 18 } : { bottom: BOTTOM_SPACE + 24 }), opacity }}>
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 52, lineHeight: 1.05, letterSpacing: 1.5, color: colors.text, textTransform: lookStyle.caps }}>{shot.person ?? shot.label}</div>
        {shot.person && shot.role && <div style={{ marginTop: 6, fontFamily: fonts.body, fontWeight: 600, fontSize: 30, color: colors.accent }}>{shot.role}</div>}
      </div>
    </>
  );
}

const GAP = 10;
// The first photo fills the frame until the second comes in, then the two
// share it, so there's never an empty half.
function Pair({ shots }) {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const half = (width - GAP) / 2;
  const split = shots[1].at <= 0 ? 1 : spring({ frame: frame - shots[1].at, fps, config: { damping: 200 }, durationInFrames: 14 });
  const firstW = width - (width - half) * split;
  return (
    <>
      <div style={{ position: "absolute", left: 0, top: 0, width: firstW, height, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: (firstW - width) / 2, width, height }}>
          <Fill shot={shots[0]} width={width} height={height} zoomIn />
        </div>
        <PanelLabel shot={shots[0]} opacity={interpolate(frame, [6, 16], [0, 1], clamp)} />
      </div>
      {split > 0.001 && (
        <div style={{ position: "absolute", left: firstW + GAP, top: 0, width: width - firstW - GAP, height, overflow: "hidden" }}>
          <div style={{ position: "absolute", left: (width - firstW - GAP - half) / 2, width: half, height }}>
            <Fill shot={shots[1]} width={half} height={height} zoomIn={false} />
          </div>
          <PanelLabel shot={shots[1]} opacity={interpolate(frame, [shots[1].at + 6, shots[1].at + 16], [0, 1], clamp)} />
        </div>
      )}
    </>
  );
}

const FADE = 6;
function Sequence({ shots, seed }) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  return (
    <>
      {shots.map((shot, i) => {
        const next = shots[i + 1]?.at ?? Infinity;
        if (frame < shot.at || frame >= next + FADE) return null;
        const opacity = i === 0 ? 1 : interpolate(frame, [shot.at, shot.at + FADE], [0, 1], clamp);
        const push = i === 0 ? 1 : interpolate(frame, [shot.at, shot.at + FADE], [1.06, 1], clamp);
        const labelIn = interpolate(frame, [shot.at + 4, shot.at + 14], [0, 1], clamp);
        return (
          <AbsoluteFill key={i} style={{ opacity, transform: `scale(${push})` }}>
            <Fill shot={shot} width={width} height={height} zoomIn={(seed + i) % 2 === 0} />
            <PanelLabel shot={shot} opacity={labelIn} under={asPrint(shot, width, height) ? printEdges(shot, width, height) : null} />
          </AbsoluteFill>
        );
      })}
    </>
  );
}

function Person({ shot }) {
  const frame = useCurrentFrame();
  const size = fit(shot, [720, 640]);
  const nameIn = interpolate(frame, [shot.at + 8, shot.at + 20], [0, 1], clamp);
  return (
    <>
      <Blurred src={shot.src} />
      <Print shot={shot} size={size} center={[620, 500]} tilt={-2.5} caption={false} />
      <div style={{ position: "absolute", left: 1020, right: 120, top: 360, opacity: nameIn, transform: `translateX(${(1 - nameIn) * 30}px)` }}>
        <div style={{ width: 90, height: 8, background: colors.accent, marginBottom: 26 }} />
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 104, lineHeight: 0.98, letterSpacing: 1, color: colors.overlay, textTransform: lookStyle.caps }}>{shot.person ?? shot.label}</div>
        {shot.role && <div style={{ marginTop: 20, fontFamily: fonts.body, fontWeight: 600, fontSize: 42, lineHeight: 1.2, color: colors.overlayMuted }}>{shot.role}</div>}
      </div>
    </>
  );
}

// The credits a free license asks for, for the photos on screen.
function Credits({ shots, layout }) {
  const frame = useCurrentFrame();
  const shown = creditsAt(shots, layout, frame);
  if (!shown.length) return null;
  return (
    <div
      style={{
        position: "absolute",
        right: 28,
        bottom: 22,
        maxWidth: 1500,
        textAlign: "right",
        fontFamily: fonts.body,
        fontWeight: 500,
        fontSize: 19,
        lineHeight: 1.35,
        color: "rgba(243, 239, 230, 0.72)",
        textShadow: "0 1px 3px rgba(0, 0, 0, 0.9)",
      }}
    >
      {shown.join("  ·  ")}
    </div>
  );
}
