import { Video } from "@remotion/media";
import { geoPath } from "d3-geo";
import { feature, merge, mesh } from "topojson-client";
import us from "us-atlas/counties-albers-10m.json";
import { AbsoluteFill, Easing, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { BOTTOM_SPACE, colors, fonts, lookStyle } from "../theme.js";
import { Aerial } from "./Aerial.jsx";
import { BarMap } from "./BarMap.jsx";
import { ClosingMap } from "./ClosingMap.jsx";
import { Relief } from "./Relief.jsx";
import { Sanborn } from "./Sanborn.jsx";
import { ThenNow } from "./ThenNow.jsx";
import { Mark, loopPath, seedOf } from "./Scribble.jsx";

// The US map, already projected to a 975×610 plane by us-atlas. Points from
// src/graphics.mjs use the same projection.
const path = geoPath();
const NATION = path(feature(us, us.objects.nation));
// Without Alaska and Hawaii, for a chain with no stores there (their corner takes the title).
const LOWER_48 = path(merge(us, us.objects.states.geometries.filter((s) => !["02", "15"].includes(s.id) && Number(s.id) < 57)));
const STATE_LINES = path(mesh(us, us.objects.states, (a, b) => a !== b));
const COUNTY_LINES = path(mesh(us, us.objects.counties, (a, b) => a !== b && a.id.slice(0, 2) === b.id.slice(0, 2)));
const SHAPES = new Map(
  [...feature(us, us.objects.states).features, ...feature(us, us.objects.counties).features].map((f) => [f.id, path(f)]),
);
const US_BOX = [0, 0, 975, 610];

const VIEW_W = 1920;
const VIEW_H = 1080 - BOTTOM_SPACE + 40;

function fit([x0, y0, x1, y1]) {
  return { scale: Math.min(VIEW_W / (x1 - x0), VIEW_H / (y1 - y0)), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

// The state in a corner, with the spot marked, for a satellite map.
function Inset({ inset }) {
  const frame = useCurrentFrame();
  const [[x0, y0], [x1, y1]] = inset.box;
  const size = 230;
  const k = size / Math.max(x1 - x0, y1 - y0);
  const [w, h] = [(x1 - x0) * k, (y1 - y0) * k];
  const enter = interpolate(frame, [6, 20], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", [inset.side ?? "right"]: 56, top: 50, width: size + 40, padding: "20px 20px 14px", borderRadius: 14, background: "rgba(14, 20, 32, 0.78)", opacity: enter, textAlign: "center" }}>
      <svg width={size} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: "block", margin: "0 auto" }}>
        <g transform={`scale(${k}) translate(${-x0} ${-y0})`}>
          <path d={SHAPES.get(inset.state)} fill={colors.landHighlight} stroke={colors.muted} strokeWidth={1.5 / k} />
        </g>
        <circle cx={(inset.x - x0) * k} cy={(inset.y - y0) * k} r={9} fill={colors.accent} stroke={colors.text} strokeWidth={3} />
      </svg>
      <div style={{ marginTop: 10, fontFamily: fonts.body, fontWeight: 700, fontSize: 22, letterSpacing: 3, textTransform: lookStyle.caps, color: colors.muted }}>{inset.name}</div>
    </div>
  );
}

// A satellite view of the places' region, with the state in a corner.
function SatelliteMap({ map }) {
  return (
    <AbsoluteFill>
      <Aerial media={map.sat} />
      {map.sat.inset && <Inset inset={map.sat.inset} />}
    </AbsoluteFill>
  );
}

// The colour of each result on a tally map.
const RESULT = { against: colors.danger, for: colors.accent2, pending: colors.muted };
// And of each credit rating group on a ratings map: the safest in teal, through
// amber, to red for the group just above junk.
const RATING = { AAA: colors.accent2, AA: "#5B9FD6", A: colors.accent, BBB: colors.danger, BB: colors.danger, B: colors.danger };

// A dot for every place in a set (every local vote on one question), lighting up
// west to east as the narrator gives the total (`countAt`, in frames), counted at
// the top left. At `oneAt` the odd one out (the only "for") grows, rings and is
// named, and the rest dim. `replay`: everything is there from the start, and at
// `restAt` the others pulse instead ("what was everyone else voting on?").
// `zoomOut` frames before the end, the camera closes in on the odd one out,
// leading into the next shot of it.
// A ratings map (`kind` "ratings") has every dot there from the first frame,
// coloured by rating group, and singles out the place marked `odd` with its rating.
function TallyMap({ map }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
  const ratings = map.kind === "ratings";
  const odd = ratings ? map.dots.find((d) => d.odd) : map.dots.find((d) => d.result === "for");
  const order = [...map.dots].sort((a, b) => a.x - b.x);
  // Already there on the first frame, the muted preview in the feed.
  const countAt = ratings ? -30 : map.replay ? 0 : (map.countAt ?? 8);
  const spread = map.replay || ratings ? 0 : Math.min(2.2 * fps, Math.max(fps, (map.oneAt ?? durationInFrames * 0.6) - countAt - 8));
  const shownAt = (d) => countAt + (order.indexOf(d) / Math.max(1, order.length - 1)) * spread;
  const oneAt = map.oneAt ?? (map.replay ? 0 : countAt + spread + 10);
  const one = map.replay ? 1 : interpolate(frame, [oneAt, oneAt + 12], [0, 1], clamp);
  const restAt = map.restAt ?? null;

  // The whole country, drifting in a little; at the end, down toward the odd one out.
  const from = fit(US_BOX);
  const z = map.zoomOut ? interpolate(frame, [durationInFrames - map.zoomOut, durationInFrames], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) }) : 0;
  const drift = interpolate(frame, [0, durationInFrames], [1, 1.06], clamp);
  const base = from.scale * drift;
  const scale = base * (1 + z * 5);
  // The odd one moves from where it sits on the whole map to the middle of the frame.
  const start = odd ? [VIEW_W / 2 + (odd.x - from.cx) * base, VIEW_H / 2 + (odd.y - from.cy) * base] : null;
  const tx = odd && z > 0 ? start[0] + (VIEW_W / 2 - start[0]) * z - odd.x * scale : VIEW_W / 2 - from.cx * scale;
  const ty = odd && z > 0 ? start[1] + (VIEW_H / 2 - start[1]) * z - odd.y * scale : VIEW_H / 2 - from.cy * scale;
  const screen = (d) => [tx + d.x * scale, ty + d.y * scale];
  const thin = { fill: "none", vectorEffect: "non-scaling-stroke" };

  const shown = map.dots.filter((d) => frame >= shownAt(d)).length;
  // The total as the narration rounds it ("more than 40" shows as 40+), when it does.
  const countTo = map.countAs ? Number.parseInt(map.countAs, 10) || map.total : map.total;
  const counted = map.countAs && shown >= map.dots.length ? map.countAs : Math.round(interpolate(shown, [0, map.dots.length], [0, countTo], clamp));
  const against = map.counts.against ?? 0;

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background }}>
      <svg width={1920} height={1080}>
        <g transform={`translate(${tx} ${ty}) scale(${scale})`}>
          <path d={NATION} fill={colors.land} />
          <path d={STATE_LINES} stroke={colors.mapState} strokeWidth={2} {...thin} />
          <path d={NATION} stroke={colors.mapNation} strokeWidth={2.5} {...thin} />
        </g>
        {order.map((d, i) => {
          const s = spring({ frame: frame - shownAt(d), fps, config: { damping: 12, mass: 0.5 } });
          if (s <= 0.01) return null;
          const [x, y] = screen(d);
          const isOdd = d === odd;
          const pulse = restAt != null && !isOdd ? 1 + 0.35 * Math.max(0, Math.sin(((frame - restAt - i * 1.5) / fps) * Math.PI * 2)) * interpolate(frame, [restAt, restAt + 6], [0, 1], clamp) : 1;
          // Until the reveal, the odd one out looks like the rest.
          const fill = ratings ? (RATING[d.group] ?? colors.muted) : isOdd ? (one > 0.5 ? RESULT.for : RESULT.against) : RESULT[d.result] ?? colors.muted;
          // A ratings map has few dots (the biggest cities), so they can be bigger.
          const size = ratings ? 15 : 11;
          const r = (isOdd ? size + (ratings ? 11 : 9) * one : size) * s * pulse;
          const dim = isOdd ? 1 : 1 - (ratings ? 0.3 : 0.45) * one * (restAt != null && frame >= restAt ? 0 : 1);
          return (
            <g key={i} opacity={dim}>
              <circle cx={x} cy={y} r={r * 2.1} fill={fill} opacity={0.22} />
              <circle cx={x} cy={y} r={r} fill={fill} stroke={colors.background} strokeWidth={3} />
            </g>
          );
        })}
        {odd && one > 0 && (() => {
          const [x, y] = screen(odd);
          const ring = interpolate((frame - oneAt) % 30, [0, 30], [0, 1], clamp);
          return (
            <g opacity={1 - z}>
              <circle cx={x} cy={y} r={20 + 50 * ring} fill="none" stroke={ratings ? (RATING[odd.group] ?? colors.text) : RESULT.for} strokeWidth={4} opacity={(1 - ring) * one} />
              {/* A ratings map names it on the left, clear of the East Coast's dots. */}
              <text x={ratings ? x - 38 : x + 38} y={y + 16} textAnchor={ratings ? "end" : "start"} fontFamily={fonts.display} fontWeight={800} fontSize={58} letterSpacing={1} fill={colors.text} stroke={colors.background} strokeWidth={9} paintOrder="stroke" opacity={one} style={{ textTransform: lookStyle.caps }}>
                {ratings ? odd.label : `${odd.label}, ${STATE_ABBR[odd.state] ?? odd.state}`}
                {ratings && <tspan fill={RATING[odd.group] ?? colors.text}>{` · ${odd.rating}`}</tspan>}
              </text>
            </g>
          );
        })()}
      </svg>
      {/* The count, top left. */}
      <div style={{ position: "absolute", left: 70, top: 56, opacity: interpolate(frame, [countAt, countAt + 6], [0, 1], clamp) * (1 - z) }}>
        <div style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 96, lineHeight: 1, color: colors.text }}>
          {counted}
          <span style={{ fontSize: 44, marginLeft: 16, letterSpacing: 2, color: colors.muted, textTransform: lookStyle.caps }}>{map.title ?? "local votes"}</span>
        </div>
        {ratings ? (
          <>
            <div style={{ marginTop: 14, display: "flex", gap: 30, fontFamily: fonts.display, fontWeight: 800, fontSize: 52 }}>
              {Object.entries(map.counts).map(([group, n]) => (
                <span key={group} style={{ color: RATING[group] ?? colors.muted }}>{`${n} ${group}`}</span>
              ))}
            </div>
            {map.source && <div style={{ marginTop: 10, fontFamily: fonts.body, fontWeight: 600, fontSize: 26, color: colors.muted }}>{map.source}</div>}
          </>
        ) : (
        <div style={{ marginTop: 14, display: "flex", gap: 30, fontFamily: fonts.display, fontWeight: 800, fontSize: 52, opacity: one }}>
          {map.countAs ? (
            <span style={{ color: RESULT.for }}>ONLY {map.counts.for ?? 0} YES</span>
          ) : map.legend ? (
            // A tally that isn't a vote names its own groups ({ against: "SOLD", for: "CLOSING" }).
            Object.entries(map.legend)
              .filter(([group]) => map.counts[group] > 0)
              .map(([group, word]) => (
                <span key={group} style={{ color: RESULT[group] ?? colors.muted }}>{`${map.counts[group]} ${word}`}</span>
              ))
          ) : (
            <>
              <span style={{ color: RESULT.against }}>{against} NO</span>
              <span style={{ color: RESULT.for }}>{map.counts.for ?? 0} YES</span>
              {map.counts.pending > 0 && <span style={{ color: RESULT.pending }}>{map.counts.pending} TOO CLOSE</span>}
            </>
          )}
        </div>
        )}
      </div>
    </AbsoluteFill>
  );
}

const STATE_ABBR = { Alabama: "Ala.", Arizona: "Ariz.", Arkansas: "Ark.", California: "Calif.", Colorado: "Colo.", Connecticut: "Conn.", Delaware: "Del.", Florida: "Fla.", Georgia: "Ga.", Illinois: "Ill.", Indiana: "Ind.", Kansas: "Kan.", Kentucky: "Ky.", Louisiana: "La.", Maryland: "Md.", Massachusetts: "Mass.", Michigan: "Mich.", Minnesota: "Minn.", Mississippi: "Miss.", Missouri: "Mo.", Montana: "Mont.", Nebraska: "Neb.", Nevada: "Nev.", "New Hampshire": "N.H.", "New Jersey": "N.J.", "New Mexico": "N.M.", "New York": "N.Y.", "North Carolina": "N.C.", "North Dakota": "N.D.", Oklahoma: "Okla.", Oregon: "Ore.", Pennsylvania: "Pa.", "Rhode Island": "R.I.", "South Carolina": "S.C.", "South Dakota": "S.D.", Tennessee: "Tenn.", Vermont: "Vt.", Virginia: "Va.", Washington: "Wash.", "West Virginia": "W.Va.", Wisconsin: "Wis.", Wyoming: "Wyo." };

// The ring around a highlighted place too small to see, in pixels.
const RING = 30;

// Starts on the whole country and zooms to the places, which then get pins and labels.
// A `near` map (set by hand) opens already on the region, its first pin in from the
// first frame, for the hook or a map right after another one.
export function MapScene({ map }) {
  // A map rendered once ahead (src/prerender.mjs), played as a clip.
  if (map.prerendered) return <Video src={staticFile(map.prerendered)} muted objectFit="cover" style={{ width: "100%", height: "100%" }} />;
  if (map.style === "tally") return <TallyMap map={map} />;
  if (map.style === "closing") return <ClosingMap map={map} nation={LOWER_48} states={STATE_LINES} />;
  if (map.style === "bars") return <BarMap map={map} />;
  if (map.style === "relief") return <Relief map={map} />;
  if (map.style === "then") return <ThenNow map={map} />;
  if (map.style === "sanborn") return <Sanborn map={map} />;
  if (map.sat) return <SatelliteMap map={map} />;
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const to = fit(map.box);
  const from = map.near ? { ...to, scale: to.scale * 0.72 } : fit(US_BOX);
  const settled = map.near ? 1.2 * fps : 8 + 1.8 * fps;
  const p = interpolate(frame, [map.near ? 0 : 8, settled], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  const scale = Math.exp(Math.log(from.scale) + (Math.log(to.scale) - Math.log(from.scale)) * p);
  const cx = from.cx + (to.cx - from.cx) * p;
  const cy = from.cy + (to.cy - from.cy) * p;
  const tx = VIEW_W / 2 - cx * scale;
  const ty = VIEW_H / 2 - cy * scale;
  const screen = (pt) => [tx + pt.x * scale, ty + pt.y * scale];
  const pinIn = (i) => spring({ frame: map.near && i === 0 ? frame + 10 : frame - settled + 6 - i * 6, fps, config: { damping: 14 } });
  const routeDrawn = interpolate(frame, [settled + 10, settled + 10 + fps], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
  const countyOpacity = interpolate(scale, [3, 8], [0, 1], clamp);
  // A pin's state is tinted on the national view and fades as the camera closes in.
  const stateTint = interpolate(scale, [3, 12], [1, 0], clamp);
  const region = map.style === "region";
  // One or two pinned places also get circled by hand once the pins land.
  const circled = map.style === "pins" && map.points.length <= 2 ? interpolate(frame, [settled + 22, settled + 42], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
  const thin = { fill: "none", vectorEffect: "non-scaling-stroke" };
  // Region labels placed where the camera settles, so small neighbouring states
  // (Delaware beside Maryland) never print on top of each other: one that would
  // overlap a label already placed moves up or down a little, then gets smaller,
  // and is left out only if it still can't fit.
  const settledAt = (pt) => [VIEW_W / 2 + (pt.x - to.cx) * to.scale, VIEW_H / 2 + (pt.y - to.cy) * to.scale];
  const labelSpots = [];
  // A ringed place keeps its ring clear, and its name goes just below or above it.
  const blocked = map.labels.filter((l) => l.ring).map((l) => settledAt(l)).map(([x, y]) => ({ box: [x - RING - 6, y - RING - 6, x + RING + 6, y + RING + 6] }));
  for (const l of [...map.labels].sort((a, b) => (b.ring ? 1 : 0) - (a.ring ? 1 : 0) || b.label.length - a.label.length)) {
    const [x, y] = settledAt(l);
    let spot = null;
    for (const size of [64, 46]) {
      const [w, h] = [l.label.length * size * 0.46, size * 0.9];
      for (const dy of l.ring ? [RING + size * 0.95, -RING - 14, RING + size * 1.9] : [0, -52, 52, -96, 96]) {
        const box = [x - w / 2 - 8, y + dy - h, x + w / 2 + 8, y + dy + h * 0.2];
        if ([...labelSpots, ...blocked].every(({ box: b }) => box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3])) {
          spot = { label: l, dy, size, box };
          break;
        }
      }
      if (spot) break;
    }
    if (spot) labelSpots.push(spot);
  }

  return (
    <AbsoluteFill style={{ backgroundColor: colors.background }}>
      <svg width={1920} height={1080}>
        <g transform={`translate(${tx} ${ty}) scale(${scale})`}>
          <path d={NATION} fill={colors.land} />
          {map.states.map((id) => (
            <path
              key={id}
              d={SHAPES.get(id)}
              fill={region ? colors.accent : colors.landHighlight}
              fillOpacity={region ? 0.85 : stateTint}
              stroke={region ? colors.accent : "none"}
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {map.counties.map((id) => (
            <path
              key={id}
              d={SHAPES.get(id)}
              fill={region ? colors.accent : colors.landHighlight}
              fillOpacity={region ? 0.85 : 1}
              stroke={colors.accent}
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={COUNTY_LINES} stroke={colors.mapCounty} strokeWidth={1.2} opacity={countyOpacity} {...thin} />
          <path d={STATE_LINES} stroke={colors.mapState} strokeWidth={2.2} {...thin} />
          <path d={NATION} stroke={colors.mapNation} strokeWidth={2.5} {...thin} />
          {/* Named around the highlighted place: outlined above the state lines, never filled. */}
          {(map.outlined ?? []).map((id) => (
            <path key={`o${id}`} d={SHAPES.get(id)} stroke={colors.accent} strokeWidth={3} strokeDasharray="12 9" {...thin} />
          ))}
        </g>
        {/* A ring around a highlighted place too small to see at this zoom. */}
        {map.labels
          .filter((l) => l.ring)
          .map((l, i) => {
            const [x, y] = screen(l);
            return <circle key={`ring${i}`} cx={x} cy={y} r={RING} fill="none" stroke={colors.accent} strokeWidth={6} opacity={interpolate(frame, [settled - 4, settled + 8], [0, 1], clamp)} />;
          })}
        {map.style === "route" && map.points.length >= 2 && (
          <line
            x1={screen(map.points[0])[0]}
            y1={screen(map.points[0])[1]}
            x2={screen(map.points[0])[0] + (screen(map.points[1])[0] - screen(map.points[0])[0]) * routeDrawn}
            y2={screen(map.points[0])[1] + (screen(map.points[1])[1] - screen(map.points[0])[1]) * routeDrawn}
            stroke={colors.accent}
            strokeWidth={6}
            strokeDasharray="18 14"
            strokeLinecap="round"
          />
        )}
        {map.points.map((pt, i) => {
          const [x, y] = screen(pt);
          // Around the pin and its label together; labels are 40px bold, about 23px a character.
          const labelW = pt.label.length * 23 + 32;
          const cx = x + ((pt.labelLeft ? -1 : 1) * labelW) / 2;
          return <Mark key={`loop${i}`} d={loopPath(cx, y, labelW / 2 + 52, 54, seedOf(pt.label))} progress={circled} color={colors.text} width={5} opacity={0.85} />;
        })}
        {map.points.map((pt, i) => {
          const [x, y] = screen(pt);
          const s = pinIn(i);
          return (
            <g key={i} transform={`translate(${x} ${y})`} opacity={Math.min(1, s)}>
              <circle r={30 * s} fill={colors.accent} opacity={0.25} />
              <circle r={14 * s} fill={colors.accent} stroke={colors.text} strokeWidth={4} />
              <text
                x={pt.labelLeft ? -32 : 32}
                y={13}
                textAnchor={pt.labelLeft ? "end" : "start"}
                fontFamily={fonts.body}
                fontWeight={700}
                fontSize={40}
                fill={colors.text}
                stroke={colors.background}
                strokeWidth={8}
                paintOrder="stroke"
              >
                {pt.label}
              </text>
            </g>
          );
        })}
        {labelSpots.map(({ label: l, dy, size }, i) => {
          const [x, y] = screen(l);
          return (
            <text
              key={i}
              x={x}
              y={y + dy}
              textAnchor="middle"
              fontFamily={fonts.display}
              fontWeight={800}
              fontSize={size}
              fill={colors.text}
              stroke={colors.background}
              strokeWidth={10}
              paintOrder="stroke"
              opacity={pinIn(0)}
            >
              {l.label}
            </text>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
}
