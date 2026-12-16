import { AbsoluteFill, Composition, Still } from "remotion";
import { LongForm, Scene } from "./LongForm.jsx";
import { colors } from "./theme.js";
import { VerticalShort } from "./VerticalShort.jsx";
import { Banner, ProfilePicture } from "./stills/ChannelArt.jsx";
import { Thumbnail } from "./stills/Thumbnail.jsx";
import { GraphicPreview } from "./graphics/Preview.jsx";

// Props come from src/render.mjs (the video), src/short.mjs (Shorts), src/package.mjs (thumbnails) and
// src/channel-art.mjs (profile picture and banner).
export const Root = () => (
  <>
    <Composition
      id="LongForm"
      component={LongForm}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={30}
      defaultProps={{ fps: 30, duration: 1, scenes: [], music: false }}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.ceil(props.duration * props.fps)) })}
    />
    {/* One scene alone, for scenes slow to draw that src/prerender.mjs renders once
        and the video then plays as a clip (the 3D relief map). */}
    <Composition
      id="Scene"
      component={({ scene }) => (
        <AbsoluteFill style={{ backgroundColor: colors.background, fontSynthesis: "none" }}>
          <Scene scene={scene} />
        </AbsoluteFill>
      )}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={30}
      defaultProps={{ scene: null, frames: 1 }}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, props.frames) })}
    />
    {/* A Short (src/short.mjs). */}
    <Composition
      id="VerticalShort"
      component={VerticalShort}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={30}
      defaultProps={{ duration: 1, shots: [], captions: [], sfx: [], music: false }}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.round(props.duration * 30)) })}
    />
    {/* One graphic from the library over a photo, for its preview sheet (src/graphics-library.mjs). */}
    <Composition
      id="Graphic"
      component={GraphicPreview}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={120}
      defaultProps={{ g: null, photo: null, frames: 120 }}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, props.frames ?? 120) })}
    />
    <Still id="Thumbnail" component={Thumbnail} width={1280} height={720} defaultProps={{ kicker: "", headline: "", accent: "", style: "top", panels: [], receipt: null }} />
    <Still id="ProfilePicture" component={ProfilePicture} width={800} height={800} defaultProps={{ variant: "receipt" }} />
    <Still id="Banner" component={Banner} width={2048} height={1152} defaultProps={{}} />
  </>
);
