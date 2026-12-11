// One graphic over a photo, for the library's preview sheet (npm run graphics):
// the photo pushes in slowly, as a shot does in the video, and the graphic plays
// over it in its place.
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, graded } from "../theme.js";
import { Graphic } from "./Graphic.jsx";

export function GraphicPreview({ g, photo }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const push = interpolate(frame, [0, durationInFrames], [1.04, 1.12]);
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, fontSynthesis: "none" }}>
      {photo && <Img src={staticFile(photo)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${push})`, filter: graded(null) ?? undefined }} />}
      {g && <Graphic g={g} />}
    </AbsoluteFill>
  );
}
