import { Video } from "@remotion/media";
import { AbsoluteFill, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, fonts, graded, lookStyle } from "../theme.js";
import { Aerial, PlaceLabel } from "./Aerial.jsx";
import { Backdrop } from "./Backdrop.jsx";
import { Change } from "./Change.jsx";
import { YearTag } from "./YearTag.jsx";

// Directions for the slow drift, picked by scene so consecutive photos move differently.
const DRIFTS = [
  [1, 0],
  [-1, 0.4],
  [0, 1],
  [-0.6, -1],
];

// A stock clip, a photo with a slow pan and zoom, an aerial zoom onto a real
// place, or a site from above before and after, filling the frame. `dim`
// darkens it for big words or a number on top.
export function Footage({ media, seed, dim = false }) {
  const { durationInFrames } = useVideoConfig();
  // A long shot cut in two (src/splits.mjs): its second picture from `then.at`.
  if (media.then) {
    const { then, ...first } = media;
    return (
      <AbsoluteFill>
        <Sequence durationInFrames={then.at} name="first picture">
          <Footage media={first} seed={seed} dim={dim} />
        </Sequence>
        <Sequence from={then.at} durationInFrames={Math.max(1, durationInFrames - then.at)} name="second picture">
          <Footage media={then.media} seed={seed + 1} dim={dim} />
        </Sequence>
      </AbsoluteFill>
    );
  }
  if (media.earth) return <Flyover media={media} />;
  if (media.kind === "aerial") return <Aerial media={media} dim={dim} />;
  if (media.kind === "change") return <Change media={media} dim={dim} />;
  return <Shot media={media} seed={seed} dim={dim} />;
}

// A Google Earth Studio flyover (src/earth.mjs), played as rendered: never scaled,
// cropped or darkened, since its attribution is watermarked onto every frame and
// must stay readable. The place is named at the top left, as on the zooms.
function Flyover({ media }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background }}>
      <Video src={staticFile(media.src)} muted objectFit="cover" playbackRate={media.rate} trimBefore={media.trimBefore} style={{ width: "100%", height: "100%", filter: graded() }} />
      {media.trimBefore === 0 && <PlaceLabel label={media.label} sublabel={media.sublabel} t={frame / Math.max(1, durationInFrames - 1)} />}
    </AbsoluteFill>
  );
}

// A look's "print" layout (lookStyle.layouts.photo): a photo (or a 3D photo's clip)
// as a print with a paper border, taped down a little askew on the look's own
// ground, pushing in slowly. Two photos in three; the third fills the frame, so a
// video isn't all prints. Not for an aerial frame used as a still (`flat`).
// A small photo (`small`: under 1000 px wide, like a press photo as its release page
// shows it) is always a print, as in a photo set (Photos.jsx), instead of blurring
// up to fill the frame (Party City, 2026-12-29).
const asPrint = (media, seed, dim) =>
  !dim && ((media.small && media.kind === "photo" && !media.flat) || (lookStyle.layouts.photo === "print" && ((media.kind === "photo" && !media.flat) || media.parallax) && seed % 3 !== 0));

function Print({ media, seed }) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = frame / durationInFrames;
  const [w, h] = [1240, 698];
  const tilt = seed % 2 === 0 ? -1.6 : 1.3;
  const tape = (style) => <div style={{ position: "absolute", width: 120, height: 34, background: "rgba(239, 230, 207, 0.78)", boxShadow: "0 2px 4px rgba(0, 0, 0, 0.2)", ...style }} />;
  const inner = { width: "100%", height: "100%", objectFit: "cover", filter: graded() };
  return (
    <Backdrop>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingBottom: 40 }}>
        <div style={{ position: "relative", padding: 18, background: colors.paper, boxShadow: "0 30px 70px rgba(0, 0, 0, 0.6)", transform: `rotate(${tilt}deg) scale(${interpolate(progress, [0, 1], [1, 1.05])})` }}>
          <div style={{ width: w, height: h, overflow: "hidden" }}>
            {media.kind === "photo" ? (
              <Img src={staticFile(media.src)} style={{ ...inner, transform: `scale(${interpolate(progress, [0, 1], [1.04, 1.1])})` }} />
            ) : (
              <Video src={staticFile(media.src)} muted loop objectFit="cover" playbackRate={media.rate} trimBefore={media.trimBefore} style={{ width: "100%", height: "100%", filter: graded() }} />
            )}
          </div>
          {tape({ left: -30, top: -12, transform: "rotate(-24deg)" })}
          {tape({ right: -30, top: -12, transform: "rotate(22deg)" })}
        </div>
      </AbsoluteFill>
      {media.credit && <div style={{ position: "absolute", right: 28, bottom: 22, fontFamily: fonts.body, fontWeight: 500, fontSize: 20, color: "rgba(243, 239, 230, 0.7)", textShadow: "0 1px 3px rgba(0, 0, 0, 0.8)" }}>{media.credit}</div>}
      <YearTag year={media.year} />
    </Backdrop>
  );
}

function Shot({ media, seed, dim }) {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const progress = frame / durationInFrames;
  const zoomIn = seed % 2 === 0;
  const isPhoto = media.kind === "photo";
  if (asPrint(media, seed, dim)) return <Print media={media} seed={seed} />;
  const [dx, dy] = DRIFTS[seed % DRIFTS.length];
  // Photos start at 1.08, not 1.05, so the drift never runs past the edge (at 1.05
  // the 36 px drift left a dark strip along the bottom).
  // A 3D photo (src/parallax.mjs) already has its camera move.
  // A long photo with no second picture to cut to pushes in from `pushAt` (src/splits.mjs).
  const push = media.pushAt == null ? 0 : interpolate(frame, [media.pushAt, media.pushAt + 1.5 * fps], [0, 0.12], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  const scale = push + (isPhoto ? interpolate(progress, [0, 1], zoomIn ? [1.08, 1.18] : [1.18, 1.08]) : media.parallax ? 1 : interpolate(progress, [0, 1], [1, 1.05]));
  const shift = interpolate(progress, [0, 1], [-1, 1]) * (isPhoto ? 36 : 0);
  return (
    <AbsoluteFill style={{ backgroundColor: colors.background }}>
      <AbsoluteFill style={{ transform: `scale(${scale}) translate(${dx * shift}px, ${dy * shift}px)`, filter: graded() }}>
        {isPhoto ? (
          <Img src={staticFile(media.src)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <Video
            src={staticFile(media.src)}
            muted
            loop
            objectFit="cover"
            playbackRate={media.rate}
            trimBefore={media.trimBefore}
            style={{ width: "100%", height: "100%" }}
          />
        )}
      </AbsoluteFill>
      {dim && <AbsoluteFill style={{ background: dim === "light" ? "radial-gradient(ellipse at 50% 50%, rgba(8, 12, 20, 0.5) 0%, rgba(8, 12, 20, 0.28) 80%)" : "radial-gradient(ellipse at 50% 45%, rgba(8, 12, 20, 0.62) 0%, rgba(8, 12, 20, 0.84) 75%)" }} />}
      {/* Darkens the bottom edge so photo credits stay readable. */}
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.55) 0%, rgba(8, 12, 20, 0) 16%)" }} />
      {media.credit && (
        <div
          style={{
            position: "absolute",
            right: 28,
            bottom: 22,
            fontFamily: fonts.body,
            fontWeight: 500,
            fontSize: 20,
            color: "rgba(243, 239, 230, 0.7)",
            textShadow: "0 1px 3px rgba(0, 0, 0, 0.8)",
          }}
        >
          {media.credit}
        </div>
      )}
      {!dim && <YearTag year={media.year} />}
    </AbsoluteFill>
  );
}
