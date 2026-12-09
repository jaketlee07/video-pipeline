import { Audio } from "@remotion/media";
import { AbsoluteFill, Easing, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { NameTab } from "./NameTab.jsx";
import { Beats } from "./scenes/Beats.jsx";
import { Backdrop } from "./scenes/Backdrop.jsx";
import { BigNumber } from "./scenes/BigNumber.jsx";
import { Chart } from "./scenes/Chart.jsx";
import { Clip } from "./scenes/Clip.jsx";
import { Compare } from "./scenes/Compare.jsx";
import { Document } from "./scenes/Document.jsx";
import { Flow } from "./scenes/Flow.jsx";
import { Footage } from "./scenes/Footage.jsx";
import { KeyLine } from "./scenes/KeyLine.jsx";
import { MapScene } from "./scenes/MapScene.jsx";
import { Photos } from "./scenes/Photos.jsx";
import { TitleCard } from "./scenes/TitleCard.jsx";
import { Website } from "./scenes/Website.jsx";
import { colors } from "./theme.js";

function Scene({ scene }) {
  switch (scene.kind) {
    case "footage":
      return <Footage media={scene.media} seed={scene.id} />;
    case "flow":
      return <Flow flow={scene.flow} />;
    case "document":
      return <Document document={scene.document} />;
    case "website":
      return <Website website={scene.website} />;
    case "chart":
      return <Chart chart={scene.chart} />;
    case "number":
      return <BigNumber number={scene.number} backdrop={scene.backdrop} seed={scene.id} />;
    case "map":
      return <MapScene map={scene.map} />;
    case "photos":
      return <Photos photos={scene.photos} seed={scene.id} />;
    case "compare":
      return <Compare panels={scene.panels} seed={scene.id} />;
    // Left empty for YouTube's end screen elements.
    case "end":
      return <Backdrop />;
    default:
      return <TitleCard title={scene.title} backdrop={scene.backdrop} light={scene.light} seed={scene.id} />;
  }
}

// How a new picture comes in. src/render.mjs picks one for each cut from the
// video's look, by the cut's reason (src/looks.mjs): "zoom", a quick push and
// blur the way an editor cuts on a zoom (a flyover only blurs, since scaling it
// would crop its attribution); "cut", straight in; "dissolve"; "slide", the new
// picture sliding over the old; "wipe", left to right behind an accent line; and
// "iris", opening from the middle. A plan saved before cuts had kinds (only
// `cut`, true or false) zooms on every cut.
const LENGTH = { zoom: 8, cut: 0, dissolve: 12, slide: 14, wipe: 14, iris: 16 };
// These show the picture before underneath, so that scene runs on for their length.
const OVER = new Set(["dissolve", "slide", "wipe", "iris"]);
const kindOf = (scene) => (scene?.cut ? scene.transition ?? "zoom" : null);
const overlapOf = (scene) => (OVER.has(kindOf(scene)) ? LENGTH[kindOf(scene)] : 0);

function Enter({ kind, earth, children }) {
  const frame = useCurrentFrame();
  const length = LENGTH[kind] ?? 0;
  if (!length || frame >= length) return children;
  if (kind === "zoom") {
    const p = interpolate(frame, [0, length], [0, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
    return <AbsoluteFill style={{ transform: earth ? undefined : `scale(${1.1 - 0.1 * p})`, filter: `blur(${(1 - p) * 14}px)` }}>{children}</AbsoluteFill>;
  }
  const p = interpolate(frame, [0, length], [0, 1], { extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  if (kind === "dissolve") return <AbsoluteFill style={{ opacity: p }}>{children}</AbsoluteFill>;
  if (kind === "slide") return <AbsoluteFill style={{ transform: `translateX(${(1 - p) * 100}%)`, boxShadow: "-40px 0 80px rgba(0, 0, 0, 0.45)" }}>{children}</AbsoluteFill>;
  if (kind === "iris") return <AbsoluteFill style={{ clipPath: `circle(${p * 75}% at 50% 50%)` }}>{children}</AbsoluteFill>;
  // wipe
  return (
    <AbsoluteFill style={{ clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}>
      {children}
      <div style={{ position: "absolute", top: 0, bottom: 0, left: `calc(${p * 100}% - 8px)`, width: 8, background: colors.accent }} />
    </AbsoluteFill>
  );
}

// No burned-in captions: YouTube shows the .srt that src/render.mjs writes. The
// music (src/music.mjs) is already at its level, ducked under the narration. The
// sound effects (src/sfx.mjs) sit under both, on the cuts and as things come up.
export const LongForm = ({ scenes, music, sfx = [], clips = [], nameTab = null }) => (
  // fontSynthesis: a look's font with one weight is used as it is, never thickened by the browser.
  <AbsoluteFill style={{ backgroundColor: colors.background, fontSynthesis: "none" }}>
    {scenes.map((scene, i) => (
      <Sequence key={scene.id} from={scene.from} durationInFrames={scene.frames + overlapOf(scenes[i + 1])} premountFor={30} name={`${scene.id} ${scene.kind}`}>
        {scene.lead ? (
          // A map first, then the scene's own shot coming in on a cut (render.mjs, `lead`).
          <>
            <Sequence durationInFrames={scene.lead.frames} name="lead map">
              <MapScene map={scene.lead.map} />
            </Sequence>
            <Sequence from={scene.lead.frames} durationInFrames={scene.frames - scene.lead.frames} name={scene.kind}>
              <Enter kind={scene.lead.transition ?? "zoom"} earth={Boolean(scene.media?.earth)}>
                <Scene scene={scene} />
              </Enter>
            </Sequence>
          </>
        ) : (
          <Enter kind={kindOf(scene)} earth={Boolean(scene.media?.earth)}>
            <Scene scene={scene} />
          </Enter>
        )}
        {/* A key line over a scene that isn't a photo: a web page, or an aerial partway through. */}
        {scene.line && <KeyLine text={scene.line.text} at={scene.line.at} low={scene.line.low} dim />}
        {scene.beats && <Beats beats={scene.beats} high={Boolean(scene.media?.earth)} />}
      </Sequence>
    ))}
    {/* Clips from meeting recordings play over whatever is underneath; their sound is in the narration track. */}
    {clips.map((clip) => (
      <Sequence key={`clip-${clip.id}`} from={clip.from} durationInFrames={clip.frames} premountFor={30} name={`clip ${clip.id}`}>
        <Clip clip={clip} />
      </Sequence>
    ))}
    {/* The channel's name on a tab at the top of the opening (src/looks.mjs), over everything. */}
    {nameTab && <NameTab tab={nameTab} />}
    <Audio src={staticFile("narration.wav")} />
    {music && <Audio src={staticFile("music.wav")} />}
    {sfx.map((e, i) => (
      <Sequence key={`sfx-${i}`} from={e.from} durationInFrames={e.frames} name={`sfx ${e.sound}`}>
        <Audio src={staticFile(`sfx/${e.sound}.mp3`)} volume={e.volume} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
