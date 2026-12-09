import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { H, PERSPECTIVE, W } from "../screen.js";
import { colors, fonts } from "../theme.js";

// PROTOTYPE (3D, item 6), not used by any render yet. A building rising from its
// real outline: the camera starts straight down on the site in the before year,
// the footprint draws in amber, the camera tilts, and the building rises out of
// the ground with its real roof from the after photo while the ground turns into
// the after year. Plain CSS 3D (Chrome draws it), no three.js. The ground fades
// at its edges into the background, since a tilted photo shows its far edge.
//
// `site` is the before-and-after shot's site box (fractions of the frame), which
// for a warehouse is its roof. `height` is drawn taller than true scale, so the walls read.

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const ease = Easing.inOut(Easing.cubic);

export function Rise({ before, after, site, label, was, sublabel, height = 80 }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const end = durationInFrames - 1;
  // The camera: straight down, then tilting toward the horizon and turning a little.
  const tilt = interpolate(frame, [40, 140], [0, 46], { ...clamp, easing: ease });
  const turn = interpolate(frame, [40, end], [0, -14], { ...clamp, easing: Easing.out(Easing.cubic) });
  const zoom = interpolate(frame, [0, end], [1.1, 1.3], { ...clamp, easing: ease });
  // The footprint drawing, the building rising, the ground turning into the after year.
  const drawn = interpolate(frame, [16, 52], [0, 1], { ...clamp, easing: ease });
  const rise = spring({ frame: frame - 92, fps, config: { damping: 24, stiffness: 55 } });
  const today = interpolate(frame, [104, 150], [0, 1], { ...clamp, easing: ease });
  const [x, y, w, h] = [site.x0 * W, site.y0 * H, (site.x1 - site.x0) * W, (site.y1 - site.y0) * H];
  const z = height * rise;
  const edge = 2 * (w + h);

  const fade = "radial-gradient(ellipse 62% 66% at 50% 50%, black 58%, transparent 100%)";
  const ground = (src, opacity) => (
    <Img src={staticFile(src)} style={{ position: "absolute", left: 0, top: 0, width: W, height: H, objectFit: "cover", opacity, filter: "contrast(1.06) saturate(1.12)", maskImage: fade, WebkitMaskImage: fade }} />
  );
  // Corrugated walls: vertical ribs, a band of loading-dock doors on the long sides.
  const ribs = (base) => `repeating-linear-gradient(90deg, ${base} 0 14px, rgba(0,0,0,0.06) 14px 16px)`;
  const docks = "repeating-linear-gradient(90deg, transparent 0 22px, rgba(40,46,56,0.75) 22px 40px)";
  const docksDown = docks.replace("90deg", "180deg");
  // A wall's local y (or x, on the sides) runs from the ground (0) up to the eaves.
  const wall = { position: "absolute", transformOrigin: "top left" };
  const label2 = today > 0.5 ? label : was;

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background, perspective: PERSPECTIVE, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: W,
          height: H,
          transformStyle: "preserve-3d",
          transform: `rotateX(${tilt}deg) rotateZ(${turn}deg) scale3d(${zoom}, ${zoom}, ${zoom})`,
        }}
      >
        {ground(before.src, 1)}
        {ground(after.src, today)}
        {/* The footprint, drawn in the brand's amber, then fading as the walls rise. */}
        <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
          <rect x={x} y={y} width={w} height={h} fill="none" stroke={colors.accent} strokeWidth={7} strokeLinejoin="round" strokeDasharray={edge} strokeDashoffset={edge * (1 - drawn)} opacity={1 - 0.7 * rise} />
        </svg>
        {/* The building's shadow on the ground, cast to the right. */}
        <div style={{ position: "absolute", left: x + z * 0.5, top: y + z * 0.25, width: w, height: h, background: "rgba(0,0,0,0.45)", filter: "blur(18px)", opacity: Math.min(1, rise * 1.2) }} />
        {rise > 0.004 && (
          <div style={{ position: "absolute", left: x, top: y, width: w, height: h, transformStyle: "preserve-3d" }}>
            {/* North and south walls stand on the top and bottom edges; west and east on the sides. */}
            <div style={{ ...wall, left: 0, top: 0, width: w, height: z, background: ribs("#9aa2ab"), transform: "rotateX(90deg)" }} />
            <div style={{ ...wall, left: 0, top: h, width: w, height: z, background: `${docks} top / 100% 42% no-repeat, ${ribs("#d6dade")}`, transform: "rotateX(90deg)" }} />
            <div style={{ ...wall, left: 0, top: 0, width: z, height: h, background: "linear-gradient(90deg, #aab1b8, #bfc5cb)", transform: "rotateY(-90deg)" }} />
            <div style={{ ...wall, left: w, top: 0, width: z, height: h, background: `${docksDown} left / 42% 100% no-repeat, linear-gradient(90deg, #c9ced3, #b7bdc3)`, transform: "rotateY(-90deg)" }} />
            {/* The roof: the after photo's own roof, lifted. */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                backgroundImage: `url(${staticFile(after.src)})`,
                backgroundSize: `${W}px ${H}px`,
                backgroundPosition: `${-x}px ${-y}px`,
                transform: `translateZ(${z}px)`,
                filter: "brightness(0.97)",
                boxShadow: "inset 0 0 0 3px rgba(255,255,255,0.5)",
              }}
            />
          </div>
        )}
      </div>
      {/* The place's name, as the label bar at the top left; it changes with the ground. */}
      <div style={{ position: "absolute", left: 70, top: 58, display: "flex", gap: 18 }}>
        <div style={{ width: 8, borderRadius: 4, background: colors.accent }} />
        <div>
          <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 58, lineHeight: 1, letterSpacing: 1, color: colors.overlay, textTransform: "uppercase", textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>{label2}</div>
          <div style={{ marginTop: 6, fontFamily: fonts.body, fontWeight: 600, fontSize: 28, color: colors.overlay, opacity: 0.85, textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>{sublabel}</div>
        </div>
      </div>
      <div style={{ position: "absolute", left: 70, bottom: 150, padding: "6px 18px 2px", background: "rgba(14, 20, 32, 0.85)", fontFamily: fonts.figure, fontWeight: 800, fontSize: 64, color: colors.overlay }}>
        {today > 0.5 ? after.year : before.year}
      </div>
    </AbsoluteFill>
  );
}
