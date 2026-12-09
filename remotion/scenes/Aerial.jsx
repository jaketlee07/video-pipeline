import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { groundView, H, markTimes, MAP_TILT, PERSPECTIVE, PINS_AT, project, W } from "../screen.js";
import { colors, fonts, graded, lookStyle } from "../theme.js";
import { StyledLabel } from "./LookLabel.jsx";
import { Mark, loopPath, seedOf } from "./Scribble.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const ease = Easing.inOut(Easing.cubic);
// The colours a lines map's areas and pins come in: the one that matters in the
// accent, one that loses out in red, the rest plain.
const TONES = { accent: colors.accent, danger: colors.danger, green: colors.accent2, plain: colors.overlay };
// Remotion's easing, so the camera moves exactly as it always has.
const remotionEasing = { ease, interpolate: (x, input, output) => interpolate(x, input, output, clamp) };

// A ring of ground points (meters from the center, Mercator y pointing north) as
// an SVG path on the ground plane.
const ringPath = (ring, mpp) => `M${ring.map(([x, y]) => `${(W / 2 + x / mpp).toFixed(1)} ${(H / 2 - y / mpp).toFixed(1)}`).join("L")}Z`;

// The camera flying down onto a real place. `media.levels` are images of the same
// spot at halving scales, each twice the frame: the finest one that still fills
// the frame is shown, faded in over the one before, so the picture stays sharp all
// the way down. The zoom slows as it arrives but never quite stops, and the camera
// tilts toward the horizon as it does. A town gets its city limits drawn on the way
// down (`limits`); a site gets its real footprint outlined (`outline`) or, without
// one, a circle, once the camera is there. On a return visit (`move` "out" or
// "close") the camera starts close, with the marks already drawn, and pulls back
// out or drifts in. `intro` is false when the shot continues under a later scene,
// which then pushes in a little further without the label.
//
// A regional map (`move` "map") drifts over a wide, tilted view with the places
// outlined and pinned (`pins`) and nearby cities named (`context`).
export function Aerial({ media, dim = false }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / Math.max(1, durationInFrames - 1);
  // Where the camera is (../screen.js, which src/beats.mjs reads too).
  const view = groundView(media, t, remotionEasing);
  const { intro, arriving, mpp, scales, finest, tilt, turn } = view;
  const fadeIn = finest === 0 ? 1 : interpolate(media.levels[finest].width * scales[finest], [W, W * 1.24], [0, 1], clamp);
  const ground = `perspective(${PERSPECTIVE}px) rotateX(${tilt}deg) rotateZ(${turn}deg)`;

  const layer = (i, opacity) => {
    const { src, width, height } = media.levels[i];
    const [w, h] = [width * scales[i], height * scales[i]];
    return (
      <Img
        key={src}
        src={staticFile(src)}
        style={{ position: "absolute", left: (W - w) / 2, top: (H - h) / 2, width: w, height: h, opacity, filter: graded("contrast(1.06) saturate(1.12)") }}
      />
    );
  };

  // Marks on the ground: when they draw, as a share of the shot.
  const markAt = markTimes(view);
  const drawn = !intro ? 1 : interpolate(t, markAt, [0, 1], clamp);
  const limitsDrawn = !intro || !arriving ? 1 : interpolate(t, [0.2, 0.55], [0, 1], clamp);
  let circle = null;
  if (media.circle && media.box && !media.outline?.length) {
    const [x0, y0, x1, y1] = media.box;
    const cx = W / 2 + (x0 + x1) / 2 / mpp;
    const cy = H / 2 - (y0 + y1) / 2 / mpp;
    const rx = Math.max(90, ((x1 - x0) / 2 / mpp) * 1.3);
    const ry = Math.max(70, ((y1 - y0) / 2 / mpp) * 1.3);
    circle = <Mark d={loopPath(cx, cy, rx, ry, seedOf(media.label))} progress={drawn} color={colors.accent} width={7} opacity={0.95} />;
  }
  const outlines = media.outline?.map((ring) => ringPath(ring, mpp)) ?? [];
  // Limits that run out over water come as open lines along the land (`limitsOpen`).
  const limits = media.limits?.map((ring) => (media.limitsOpen ? ringPath(ring, mpp).slice(0, -1) : ringPath(ring, mpp))) ?? [];

  // Pins and city names stay upright: their ground points are projected to the screen.
  const onScreen = (pt) => project([pt.x / mpp, -pt.y / mpp], tilt, turn);
  // A name fades out as its point nears the edge of the frame, rather than being cut off.
  const inFrame = ([x, y], width) => Math.max(0, Math.min(1, (x - 30) / 60, (W - 30 - x - width) / 60, (y - 40) / 60, (H - 150 - y) / 60));
  const pinIn = (i) => spring({ frame: frame - Math.round(PINS_AT * durationInFrames) - i * 6, fps, config: { damping: 14 } });
  const namesIn = interpolate(frame, [4, 18], [0, 1], clamp);
  // A pin's note comes in at its cue (`noteAt`, in frames), or after the pins land.
  const noteIn = (i) => {
    const at = media.pins[i].noteAt ?? Math.round(PINS_AT * durationInFrames) + 18 + i * 6;
    return interpolate(frame, [at, at + 8], [0, 1], clamp);
  };

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: ground, transformOrigin: "50% 50%" }}>
        {finest > 0 && layer(finest - 1, 1)}
        {layer(finest, fadeIn)}
        {!dim && (
          <svg width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
            {(media.areas ?? []).map((a, i) => {
              const d = a.rings.map((ring) => ringPath(ring, mpp)).join(" ");
              const tone = TONES[a.tone] ?? TONES.plain;
              return (
                <g key={`a${i}`}>
                  <path d={d} fill={tone} fillOpacity={(a.tone === "plain" ? 0.08 : 0.2) * drawn} fillRule="evenodd" stroke="none" />
                  <path d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - drawn} fill="none" stroke={tone} strokeWidth={a.tone === "plain" ? 4 : 6} strokeLinejoin="round" />
                </g>
              );
            })}
            {limits.map((d, i) => (
              <path key={`l${i}`} d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - limitsDrawn} fill="none" stroke="rgba(243, 239, 230, 0.8)" strokeWidth={3.5} strokeLinejoin="round" />
            ))}
            {outlines.map((d, i) => (
              <g key={`o${i}`}>
                <path d={d} fill={colors.accent} fillOpacity={0.24 * drawn} stroke="none" />
                <path d={d} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - drawn} fill="none" stroke={colors.accent} strokeWidth={6} strokeLinejoin="round" />
              </g>
            ))}
            {circle}
          </svg>
        )}
      </AbsoluteFill>
      {/* Haze toward the horizon, as the camera tilts. */}
      <AbsoluteFill style={{ background: "linear-gradient(to bottom, rgba(14, 20, 32, 0.6) 0%, rgba(14, 20, 32, 0) 38%)", opacity: tilt / MAP_TILT }} />
      {dim && <AbsoluteFill style={{ background: dim === "light" ? "radial-gradient(ellipse at 50% 50%, rgba(8, 12, 20, 0.5) 0%, rgba(8, 12, 20, 0.28) 80%)" : "radial-gradient(ellipse at 50% 45%, rgba(8, 12, 20, 0.62) 0%, rgba(8, 12, 20, 0.84) 75%)" }} />}
      {!dim && (
        <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
          {(media.context ?? []).map((c, i) => {
            const at = onScreen(c);
            if (!at) return null;
            return (
              <g key={`c${i}`} transform={`translate(${at[0]} ${at[1]})`} opacity={namesIn * 0.95 * inFrame(at, 16 + c.label.length * 17)}>
                <circle r={7} fill={colors.overlay} stroke={colors.shade} strokeWidth={3} />
                <text x={16} y={11} fontFamily={fonts.body} fontWeight={600} fontSize={32} fill={colors.overlay} stroke={colors.shade} strokeWidth={6} paintOrder="stroke">
                  {c.label}
                </text>
              </g>
            );
          })}
          {/* The name of each area (a school district, a city), in its colour. */}
          {(media.areas ?? []).map((a, i) => {
            const at = a.labelAt && onScreen(a.labelAt);
            if (!at) return null;
            const width = a.label.length * 25;
            return (
              <text key={`al${i}`} x={at[0]} y={at[1]} textAnchor="middle" opacity={drawn * inFrame([at[0] - width / 2, at[1]], width)} fontFamily={fonts.display} fontWeight={800} fontSize={46} letterSpacing={1.5} fill={a.tone === "plain" ? colors.overlay : TONES[a.tone]} stroke={colors.shade} strokeWidth={8} paintOrder="stroke" style={{ textTransform: lookStyle.caps }}>
                {a.label}
              </text>
            );
          })}
          {(media.pins ?? []).map((pin, i) => {
            const at = onScreen(pin);
            if (!at) return null;
            const s = pinIn(i);
            const tone = TONES[pin.tone] ?? colors.accent;
            const anchor = pin.labelLeft ? "end" : "start";
            return (
              <g key={`p${i}`} transform={`translate(${at[0]} ${at[1]})`} opacity={Math.min(1, s) * inFrame(pin.labelLeft ? [at[0] - 32 - pin.label.length * 30, at[1]] : at, 32 + pin.label.length * 30)}>
                <circle r={30 * s} fill={tone} opacity={0.25} />
                <circle r={14 * s} fill={tone} stroke={colors.overlay} strokeWidth={4} />
                <text x={pin.labelLeft ? -32 : 32} y={14} textAnchor={anchor} fontFamily={fonts.display} fontWeight={800} fontSize={58} letterSpacing={1} fill={colors.overlay} stroke={colors.shade} strokeWidth={9} paintOrder="stroke" style={{ textTransform: lookStyle.caps }}>
                  {pin.label}
                </text>
                {/* A pin's note, such as what it gets: "$0". */}
                {pin.note && (
                  <text x={pin.labelLeft ? -32 : 32} y={14 + 78} textAnchor={anchor} opacity={noteIn(i)} fontFamily={fonts.display} fontWeight={800} fontSize={84} letterSpacing={1} fill={tone} stroke={colors.shade} strokeWidth={10} paintOrder="stroke">
                    {pin.note}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {intro && media.label && !dim && <PlaceLabel label={media.label} sublabel={media.sublabel} t={t} at={media.at} />}
      {/* Darkens the bottom edge so the imagery credit stays readable. */}
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(8, 12, 20, 0.55) 0%, rgba(8, 12, 20, 0) 16%)" }} />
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
        {media.credit ?? "Imagery: USDA NAIP · USGS The National Map"}
      </div>
    </AbsoluteFill>
  );
}

// The place's name at the top left, with a pin, fading in at the start of a shot
// (`t` is how far through it is, 0 to 1). `at` is where it is, [lat, lon], for a
// look that prints coordinates.
export function PlaceLabel({ label, sublabel, t, at = null }) {
  const labelIn = interpolate(t, [0.04, 0.12], [0, 1], clamp);
  if (labelIn <= 0 || !label) return null;
  if (lookStyle.label !== "bar") return <StyledLabel text={label} note={sublabel} p={labelIn} at={at} />;
  return (
    <>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 0% 0%, rgba(8, 12, 20, 0.7) 0%, rgba(8, 12, 20, 0) 42%)", opacity: labelIn }} />
      <div style={{ position: "absolute", left: 70, top: 58, opacity: labelIn, transform: `translateY(${(1 - labelIn) * -12}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <svg width={30} height={40} viewBox="0 0 30 40">
            <path d="M15 1C7.3 1 1.5 6.8 1.5 14.3 1.5 24.5 15 39 15 39S28.5 24.5 28.5 14.3C28.5 6.8 22.7 1 15 1Z" fill={colors.accent} stroke={colors.shade} strokeWidth={2} />
            <circle cx={15} cy={14.5} r={5} fill={colors.shade} />
          </svg>
          <div
            style={{
              fontFamily: fonts.display,
              fontWeight: 800,
              fontSize: 58,
              lineHeight: 1,
              letterSpacing: 1,
              textTransform: lookStyle.caps,
              color: colors.overlay,
              textShadow: "0 2px 8px rgba(0, 0, 0, 0.7)",
            }}
          >
            {label}
          </div>
        </div>
        {sublabel && (
          <div style={{ marginTop: 8, marginLeft: 46, fontFamily: fonts.body, fontWeight: 600, fontSize: 30, color: colors.overlay, textShadow: "0 1px 6px rgba(0, 0, 0, 0.8)" }}>
            {sublabel}
          </div>
        )}
      </div>
    </>
  );
}
