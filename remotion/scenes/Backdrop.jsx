import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { colors, lookStyle } from "../theme.js";
import { Label } from "./Beats.jsx";
import { Footage } from "./Footage.jsx";

// The background behind every graphic: a soft glow and, drifting slowly over it,
// the look's texture (lookStyle.ground): a dot grid, graph paper, ledger lines,
// paper grain or nothing. Given a shot (`media`), the graphic goes over that shot,
// darkened, instead (`dim` "light" darkens it less).
const GRAIN = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 0.95  0 0 0 0 0.85  0 0 0 0.55 0'/></filter><rect width='240' height='240' filter='url(%23n)'/></svg>",
)}")`;
function texture(ground, drift) {
  const at = `${drift}px ${drift / 2}px`;
  if (ground === "plain") return null;
  if (ground === "grid")
    return {
      backgroundImage: `linear-gradient(${colors.line} 2px, transparent 2px), linear-gradient(90deg, ${colors.line} 2px, transparent 2px), linear-gradient(${colors.line} 1px, transparent 1px), linear-gradient(90deg, ${colors.line} 1px, transparent 1px)`,
      backgroundSize: "240px 240px, 240px 240px, 48px 48px, 48px 48px",
      backgroundPosition: at,
      opacity: 0.4,
    };
  if (ground === "ruled")
    return {
      backgroundImage: `linear-gradient(90deg, transparent 150px, ${colors.accent2} 150px, ${colors.accent2} 152px, transparent 152px, transparent 158px, ${colors.accent2} 158px, ${colors.accent2} 160px, transparent 160px), repeating-linear-gradient(180deg, transparent 0 55px, ${colors.line} 55px 57px)`,
      backgroundPosition: `0 0, 0 ${drift / 2}px`,
      opacity: 0.4,
    };
  if (ground === "grain") return { backgroundImage: GRAIN, backgroundSize: "240px 240px", backgroundPosition: at, opacity: 0.16, mixBlendMode: "screen" };
  return { backgroundImage: `radial-gradient(${colors.line} 1.5px, transparent 1.5px)`, backgroundSize: "36px 36px", backgroundPosition: at, opacity: 0.45 };
}

// Where a stand-in photo really is (`named`, set by hand on its pick), under a title or
// a number too: 13 went unnamed in the Rite Aid video's first render (2026-12-27).
function Named({ media }) {
  const { fps, durationInFrames } = useVideoConfig();
  const cut = media.then?.at ?? durationInFrames;
  const shots = [{ named: media.named, from: 0, until: cut }, { named: media.then?.media?.named, from: cut, until: durationInFrames }];
  return shots.map(({ named, from, until }, i) => named?.text && until - from > fps && <Label key={i} text={named.text.toUpperCase()} note={named.note} low={named.low} at={from + Math.round(0.35 * fps)} until={until} />);
}

export function Backdrop({ children, media, seed = 0, dim = true }) {
  const drift = useCurrentFrame() * 0.15;
  if (media) {
    return (
      <AbsoluteFill>
        <Footage media={media} seed={seed} dim={dim} />
        {children}
        <Named media={media} />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 40%, ${colors.panel} 0%, ${colors.background} 70%)` }}>
      {texture(lookStyle.ground, drift) && <AbsoluteFill style={texture(lookStyle.ground, drift)} />}
      {children}
    </AbsoluteFill>
  );
}
