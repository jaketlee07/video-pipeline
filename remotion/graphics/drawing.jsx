// Drawn scenes: people doing what the narration says, for what no photo shows.
// Each act is a small set the figures move through, and every step of it comes on
// its own words (`steps`: [{ do, item, on }], `on` in seconds from the graphic's
// start; src/beats.mjs finds it from the step's cue). `before` lists the steps an
// earlier shot already played, so the act carries on across a cut. Always plain
// figures, never a likeness of anyone.
import { Easing, interpolate, spring } from "remotion";
import { colors } from "../theme.js";
import { MORE } from "./drawing-acts.jsx";
import { DEALS } from "./drawing-deals.jsx";
import { GRID } from "./drawing-grid.jsx";
import { OPENING } from "./drawing-opening.jsx";
import { Camera, HAIR, Item, Person, SHELF, SKIN, Shelves, Slip, VH, VW, Words, clamp, mix, ramp, slotOf } from "./figures.jsx";

// A shopper in a store where the cameras do the ringing up. Steps: scan (in at the
// gate and over to the shelf), take and back (an item), decide (the cameras work
// out who took what), cart (an item lands in the virtual cart), leave, receipt.
function Shop({ g, t, steps }) {
  const step = (name, item) => steps.find((s) => s.do === name && (!item || s.item === item))?.on;
  const [scan, decide, leave, receipt] = ["scan", "decide", "leave", "receipt"].map((n) => step(n));
  const takes = steps.filter((s) => s.do === "take");
  const backs = steps.filter((s) => s.do === "back");
  const carts = steps.filter((s) => s.do === "cart");

  const GATE = 215;
  const AT_SHELF = 690;
  // The walk: up to the gate as the act opens, in after the scan, out at the end.
  const enter = scan != null && scan < 0 ? 1 : ramp(t, 0, Math.min(2.4, Math.max(1.2, (scan ?? 3) - 0.3)), Easing.out(Easing.quad));
  const inside = scan == null ? 0 : ramp(t, scan + 0.8, 1.9);
  const out = leave == null ? 0 : ramp(t, leave, 1.7);
  const x = mix(mix(mix(-70, GATE - 105, enter), AT_SHELF, inside), 60, out);
  const moving = Math.max(...[[enter, 1], [inside, 1], [out, 1]].map(([p]) => (p > 0.02 && p < 0.98 ? 1 : 0)));
  const open = Math.max(scan == null ? 0 : ramp(t, scan + 0.35, 0.35) * (1 - ramp(t, scan + 2.6, 0.4)), leave == null ? 0 : ramp(t, leave + 0.35, 0.35));

  // The near hand: the phone to the gate, then to each item and back.
  let reach = null;
  if (scan != null) {
    const p = ramp(t, scan - 0.25, 0.4) * (1 - ramp(t, scan + 0.6, 0.35));
    if (p > 0) reach = [GATE - 24, 520, p];
  }
  for (const s of [...takes, ...backs]) {
    const p = ramp(t, s.on - 0.3, 0.35) * (1 - ramp(t, s.on + 0.15, 0.4));
    if (p > 0) reach = [...slotOf(s.item), p];
  }
  const has = (item) => {
    const took = takes.find((s) => s.item === item)?.on;
    const put = backs.find((s) => s.item === item)?.on;
    return took != null && t >= took + 0.05 && !(put != null && t >= put + 0.05);
  };
  const names = [...new Set(takes.map((s) => s.item))];
  const holding = names.filter(has);
  const gone = Object.fromEntries(names.map((n) => [n, has(n) ? 1 : 0]));
  const phone = scan != null && t > scan - 0.3 && t < scan + 0.95;

  const seen = [
    ...takes.map((s) => ({ ...s, text: `Took ${s.item}` })),
    ...backs.map((s) => ({ ...s, text: `Put back ${s.item}` })),
  ].sort((a, b) => a.on - b.on);
  const lit = Math.max(decide == null ? 0 : ramp(t, decide, 0.3) * (1 - ramp(t, (carts[0]?.on ?? decide + 2) + 0.8, 0.5)), ...seen.map((s) => ramp(t, s.on - 0.1, 0.2) * (1 - ramp(t, s.on + 0.8, 0.4))), 0);
  const cartIn = carts.length ? ramp(t, carts[0].on - 0.35, 0.4) : 0;
  const seenIn = seen.length ? ramp(t, seen[0].on - 0.2, 0.35) : 0;
  const paid = receipt == null ? 0 : ramp(t, receipt - 0.2, 0.45);
  const lineOf = (s) => ({ item: s.item, text: s.text ?? s.item, shown: ramp(t, s.on + 0.1, 0.3) });
  const [cardX, cardW] = [1215, 390];

  return (
    <g>
      <path d="M20 60H1170" stroke={colors.text} strokeWidth={7} strokeLinecap="round" />
      <path d="M20 690H1170" stroke={colors.text} strokeWidth={7} strokeLinecap="round" />
      {[380, 690, 965].map((cx, i) => (
        <Camera key={cx} x={cx} y={78} drop={612} lit={i === 0 ? lit * 0.3 : lit} />
      ))}
      <Shelves gone={gone} />
      {decide != null && t > decide && cartIn < 1 && names.map((n, i) => {
        const [ix, iy] = slotOf(n);
        const d = ramp(t, decide + i * 0.15, 0.4) * (1 - cartIn);
        return <rect key={n} x={ix - 44} y={iy - 78} width={88} height={92} fill="none" stroke={colors.accent} strokeWidth={5} strokeDasharray="14 10" opacity={d} />;
      })}
      <Words x={SHELF.x + SHELF.w / 2} y={742} size={38} color={colors.muted} anchor="middle">Sensors in the shelves</Words>
      <Words x={GATE} y={742} size={38} color={colors.muted} anchor="middle">{g.gate ?? "Scan in"}</Words>
      <Person x={x} y={686} scale={1.08} face={out > 0.01 ? -1 : 1} stride={x / 22} walking={moving} reach={reach} held={holding.slice(-1).filter(() => out < 0.01 || holding.length)} />
      {phone && reach && <rect x={mix(x + 30, reach[0], reach[2]) - 11} y={mix(560, reach[1], reach[2]) - 24} width={24} height={42} rx={5} fill={colors.background} stroke={colors.accent} strokeWidth={5} />}
      {/* The gate stands in front of the shopper, its two arms swinging down as it opens. */}
      {[-48, 48].map((dx) => (
        <g key={dx}>
          <rect x={GATE + dx - 22} y={530} width={44} height={157} rx={9} fill={colors.panel} stroke={open > 0.4 ? colors.accent : colors.accent2} strokeWidth={6} />
          <path d={`M${GATE + dx - Math.sign(dx) * 22} 580 l${-Math.sign(dx) * 24 * (1 - open)} ${open * 60}`} stroke={colors.accent} strokeWidth={9} strokeLinecap="round" />
        </g>
      ))}
      {!seen.length && scan != null && t > scan + 0.4 && <Slip x={cardX} y={150} w={cardW} title="Your account" shown={ramp(t, scan + 0.5, 0.4)} lines={[{ text: g.account ?? "Scanned in", shown: ramp(t, scan + 0.9, 0.3) }]} />}
      {seen.length > 0 && cartIn < 1 && <g opacity={1 - cartIn}><Slip x={cardX} y={150} w={cardW} title="What the store sees" shown={steps.some((s) => s.do === "scan" && s.on < 0) ? 1 : seenIn} lines={seen.map(lineOf)} /></g>}
      {cartIn > 0 && <Slip x={cardX} y={mix(150, 40, paid)} w={cardW} title="Your virtual cart" shown={cartIn} lines={carts.map(lineOf)} />}
      {paid > 0 && <Slip x={cardX} y={390} w={cardW} title="Your receipt" shown={paid} torn lines={carts.map((s) => ({ item: s.item, text: s.item, shown: ramp(t, receipt + 0.15, 0.3) }))} />}
    </g>
  );
}

// One moment of a recorded clip: a shopper's hand goes to an item and comes back.
// `k` is where the clip has got to, 0 to 1.
function ClipFrame({ k, item, doubt, settled }) {
  const p = interpolate(k, [0.1, 0.35, 0.62, 0.85], [0, 1, 1, 0], clamp);
  const [ix, iy] = slotOf(item);
  const away = k > 0.35 && k < 0.62;
  return (
    <g>
      <path d="M430 690H1190" stroke={colors.accent2} strokeWidth={6} />
      <Shelves gone={{ [item]: away ? 1 : 0 }} />
      <Person x={690} y={686} scale={1.08} reach={[ix - (away ? 46 : 0), iy, p]} held={away ? [item] : []} color={colors.accent2} />
      <rect x={ix - 82} y={iy - 96} width={126} height={116} fill="none" stroke={colors.accent} strokeWidth={7} strokeDasharray="16 11" opacity={doubt} />
      <g opacity={doubt * (1 - settled)}>
        <circle cx={ix + 44} cy={iy - 96} r={40} fill={colors.accent} />
        <Words x={ix + 44} y={iy - 75} size={62} color={colors.ink} anchor="middle">?</Words>
      </g>
    </g>
  );
}

// The visit the machine can't call. Steps: unsure (the question mark comes up on the
// clip), person (someone sits down at the screen), play (the recording runs), settle
// (the receipt's open line is decided), few (`few`, how often it happens, lands).
// g: item (the one in doubt), sure (the ones that aren't), few, by.
function Review({ g, t, steps, fps }) {
  const on = (name) => steps.find((s) => s.do === name)?.on;
  const item = g.item ?? "drink";
  const unsure = ramp(t, on("unsure"), 0.35);
  const sit = ramp(t, on("person"), 0.7, Easing.out(Easing.cubic));
  const play = on("play");
  const settle = on("settle");
  const settled = ramp(t, settle, 0.3);
  // Before anyone plays it, the clip is stopped at the moment in doubt.
  const k = play == null || t < play ? 0.5 : interpolate(t, [play, play + 0.4, (settle ?? play + 3)], [0.5, 0, 0.95], clamp);
  const few = on("few") == null ? 0 : spring({ frame: Math.max(0, (t - on("few")) * fps), fps, config: { damping: 14, mass: 0.6 } });
  const breathe = Math.sin(t * 1.6) * 2;
  const [mx, my, mw, mh] = [230, 20, 860, 500];
  return (
    <g>
      <defs>
        <clipPath id="clip-screen"><rect x={mx + 20} y={my + 20} width={mw - 40} height={mh - 90} rx={8} /></clipPath>
      </defs>
      <path d={`M${mx + mw / 2} ${my + mh}V620M${mx + mw / 2 - 120} 624H${mx + mw / 2 + 120}`} stroke={colors.text} strokeWidth={10} strokeLinecap="round" />
      <rect x={mx} y={my} width={mw} height={mh} rx={22} fill={colors.panel} stroke={colors.text} strokeWidth={8} />
      <g clipPath="url(#clip-screen)">
        <rect x={mx + 20} y={my + 20} width={mw - 40} height={mh - 90} fill={colors.land} />
        <g transform="translate(-60 -106) scale(0.9)"><ClipFrame k={k} item={item} doubt={unsure} settled={settled} /></g>
      </g>
      <rect x={mx + 38} y={my + 38} width={236} height={46} rx={6} fill={colors.accent} />
      <Words x={mx + 156} y={my + 73} size={34} color={colors.ink} anchor="middle">Recorded clip</Words>
      {play == null || t < play
        ? <path d={`M${mx + 44} ${my + mh - 50}v34l28 -17Z`} fill={colors.text} />
        : <path d={`M${mx + 48} ${my + mh - 50}v34M${mx + 64} ${my + mh - 50}v34`} stroke={colors.text} strokeWidth={8} />}
      <path d={`M${mx + 100} ${my + mh - 33}H${mx + mw - 44}`} stroke={colors.line} strokeWidth={9} strokeLinecap="round" />
      <path d={`M${mx + 100} ${my + mh - 33}h${(mw - 144) * k}`} stroke={colors.accent} strokeWidth={9} strokeLinecap="round" />
      <circle cx={mx + 100 + (mw - 144) * k} cy={my + mh - 33} r={13} fill={colors.accent} />
      <path d="M60 690H1130" stroke={colors.text} strokeWidth={9} strokeLinecap="round" />
      {/* The reviewer, from behind: nobody in particular. */}
      <g transform={`translate(${mix(-260, 0, sit)} ${breathe})`} opacity={Math.min(1, sit * 2)} stroke={colors.text} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" fill={colors.landHighlight}>
        <path d="M300 800V706Q300 610 420 596Q540 610 540 706V800Z" />
        <path d="M396 570V600H444V570Z" fill={SKIN} />
        <circle cx={420} cy={528} r={62} fill={HAIR} />
        <path d="M534 690Q580 706 640 676" fill="none" />
        <rect x={640} y={662} width={52} height={24} rx={12} />
      </g>
      <Slip x={1190} y={60} w={410} title={g.label ?? "What the store sees"} lines={[
        ...(g.sure ?? ["sandwich"]).map((n) => ({ item: n, text: n, shown: 1 })),
        { item, text: settled > 0.5 ? item : `${item} ?`, shown: Math.max(0.001, unsure), struck: settled, color: settled > 0.5 ? colors.inkMuted : colors.accentOnPaper },
      ]} />
      <g opacity={settled}><Words x={1395} y={396} size={50} color={colors.accent} anchor="middle">{g.verdict ?? "Put back"}</Words></g>
      <Words x={1600} y={742} size={32} color={colors.muted} anchor="end">An example</Words>
      {few > 0 && g.few && (
        <g opacity={Math.min(1, few * 1.6)} transform={`translate(1395 ${500 + (1 - few) * 30})`}>
          <rect x={-205} y={-46} width={410} height={68} rx={8} fill={colors.accent} />
          <Words x={0} y={4} size={Math.min(46, 380 / (g.few.length * 0.47))} color={colors.ink} anchor="middle">{g.few}</Words>
          {g.by && <Words x={0} y={70} size={40} color={colors.text} anchor="middle">{g.by}</Words>}
        </g>
      )}
    </g>
  );
}

const ACTS = { shop: Shop, review: Review, ...MORE, ...OPENING, ...DEALS, ...GRID };

export function Drawing({ g, move, box }) {
  const Act = ACTS[g.act];
  if (!Act) return null;
  // The clock starts with the graphic itself (Graphic.jsx starts `move` 6 frames in).
  const t = (move.frame + 6) / move.fps;
  const steps = [...(g.before ?? []).map((s) => ({ ...s, on: -60 })), ...(g.steps ?? []).filter((s) => s.on != null)];
  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} width={box.w} height={box.h} style={{ overflow: "visible" }}>
      <Act g={g} t={t} steps={steps} fps={move.fps} />
    </svg>
  );
}
