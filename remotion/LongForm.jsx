import { Audio } from "@remotion/media";
import { AbsoluteFill, Easing, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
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

// A new picture comes in with a quick push and blur, the way an editor cuts on
// a zoom. A flyover only blurs, since scaling it would crop its attribution.
const ENTER_FRAMES = 8;
function Enter({ cut, earth, children }) {
  const frame = useCurrentFrame();
  if (!cut || frame >= ENTER_FRAMES) return children;
  const p = interpolate(frame, [0, ENTER_FRAMES], [0, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  return <AbsoluteFill style={{ transform: earth ? undefined : `scale(${1.1 - 0.1 * p})`, filter: `blur(${(1 - p) * 14}px)` }}>{children}</AbsoluteFill>;
}

// No burned-in captions: YouTube shows the .srt that src/render.mjs writes. The
// music (src/music.mjs) is already at its level, ducked under the narration. The
// sound effects (src/sfx.mjs) sit under both, on the cuts and as things come up.
export const LongForm = ({ scenes, music, sfx = [], clips = [] }) => (
  <AbsoluteFill style={{ backgroundColor: colors.background }}>
    {scenes.map((scene) => (
      <Sequence key={scene.id} from={scene.from} durationInFrames={scene.frames} premountFor={30} name={`${scene.id} ${scene.kind}`}>
        {scene.lead ? (
          // A map first, then the scene's own shot coming in on a cut (render.mjs, `lead`).
          <>
            <Sequence durationInFrames={scene.lead.frames} name="lead map">
              <MapScene map={scene.lead.map} />
            </Sequence>
            <Sequence from={scene.lead.frames} durationInFrames={scene.frames - scene.lead.frames} name={scene.kind}>
              <Enter cut earth={Boolean(scene.media?.earth)}>
                <Scene scene={scene} />
              </Enter>
            </Sequence>
          </>
        ) : (
          <Enter cut={scene.cut} earth={Boolean(scene.media?.earth)}>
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
    <Audio src={staticFile("narration.wav")} />
    {music && <Audio src={staticFile("music.wav")} />}
    {sfx.map((e, i) => (
      <Sequence key={`sfx-${i}`} from={e.from} durationInFrames={e.frames} name={`sfx ${e.sound}`}>
        <Audio src={staticFile(`sfx/${e.sound}.mp3`)} volume={e.volume} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
