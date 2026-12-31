// Drawn scenes for power, and for any market where one price covers everyone:
// demand forecasts, an auction, spare supply, a place with too few lines in
// (drawing.jsx says how acts work). Each takes its fields (`g`), the seconds since
// it came up (`t`) and its steps, each with when it happens (`on`). None of them
// shows an amount: the real numbers go in the graphics beside them.
import { colors } from "../theme.js";
import { Person, Words, mix, ramp } from "./figures.jsx";

const when = (steps) => (name) => steps.find((s) => s.do === name)?.on;
// `d` seconds after `v`, or never when `v` never happens.
const at = (v, d = 0) => (v == null ? null : v + d);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const fit = (text, w, max) => Math.min(max, w / (String(text).length * 0.5));
const Floor = ({ x0 = 20, x1 = 1600, y = 690 }) => <path d={`M${x0} ${y}H${x1}`} stroke={colors.text} strokeWidth={7} strokeLinecap="round" />;
const Sketch = ({ x = 1600, children = "Illustration, not to scale" }) => <Words x={x} y={776} size={32} color={colors.muted} anchor="end">{children}</Words>;

// A rowhouse, its door on (x, y): about 150 wide and 270 tall.
function House({ x, y, s = 1, lit = 1, opacity = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity} strokeLinejoin="round">
      <rect x={-75} y={-262} width={150} height={262} fill={colors.panel} stroke={colors.text} strokeWidth={7} />
      <path d="M-86 -262H86V-284H-86Z" fill={colors.accent2} stroke={colors.text} strokeWidth={6} />
      {[[-52, -232], [14, -232], [14, -112]].map(([wx, wy], i) => (
        <g key={i}>
          <rect x={wx} y={wy} width={38} height={66} fill={colors.accent} fillOpacity={0.08 + lit * 0.72} stroke={colors.text} strokeWidth={5} />
          <path d={`M${wx} ${wy + 33}h38`} stroke={colors.text} strokeWidth={4} />
        </g>
      ))}
      <path d="M-54 -14V-108H-12V-14Z" fill={colors.landHighlight} stroke={colors.text} strokeWidth={5} />
      <path d="M-64 0V-14H-2V0" fill={colors.text} />
    </g>
  );
}

// A data center: long, low and windowless, cooling units on its roof. Dashed while
// it's only planned. Standing on (x, y), about 380 wide and 170 tall.
function DataCenter({ x, y, s = 1, planned = false, on = 1, opacity = 1 }) {
  const dash = planned ? "16 12" : undefined;
  const c = planned ? colors.accent : colors.text;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity} strokeLinejoin="round" stroke={c} strokeDasharray={dash}>
      {[-140, -60, 20, 100].map((ux) => <rect key={ux} x={ux} y={-168} width={46} height={30} fill={planned ? "none" : colors.landHighlight} strokeWidth={5} />)}
      <rect x={-190} y={-138} width={380} height={138} fill={planned ? "none" : colors.panel} strokeWidth={7} />
      {!planned && [0, 1, 2, 3, 4, 5, 6].map((i) => (
        <g key={i} strokeWidth={4} stroke={colors.line}>
          <rect x={-168 + i * 49} y={-112} width={36} height={86} fill={colors.land} />
          {[0, 1, 2].map((k) => <circle key={k} cx={-150 + i * 49} cy={-94 + k * 26} r={5} stroke="none" fill={colors.accent2} opacity={0.25 + on * 0.75} />)}
        </g>
      ))}
    </g>
  );
}

// A power plant with one chimney. `run` (0 to 1) lights it and lets it smoke;
// `grey` takes its colour away. Standing on (x, y), about 200 wide and 230 tall.
function Plant({ x, y, s = 1, t = 0, run = 0, grey = 0, planned = false, opacity = 1 }) {
  const c = planned ? colors.accent : grey > 0.5 ? colors.muted : colors.text;
  const dash = planned ? "14 11" : undefined;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity} strokeLinejoin="round" stroke={c} strokeDasharray={dash}>
      {run > 0 && [0, 1, 2].map((i) => {
        const p = (t * 0.45 + i / 3) % 1;
        return <circle key={i} cx={58 + p * 46} cy={-236 - p * 78} r={13 + p * 20} fill={colors.muted} stroke="none" opacity={run * (1 - p) * 0.6} />;
      })}
      <path d="M40 -110L46 -222H72L78 -110Z" fill={planned ? "none" : colors.landHighlight} strokeWidth={6} />
      <path d="M-100 0V-116L-54 -146V-116L-8 -146V-110H100V0Z" fill={planned ? "none" : colors.panel} strokeWidth={7} />
      {!planned && [-78, -30, 18, 62].map((wx) => <rect key={wx} x={wx} y={-72} width={26} height={34} fill={colors.accent} fillOpacity={0.08 + run * 0.82 * (1 - grey * 0.6)} strokeWidth={4} />)}
    </g>
  );
}

// A paper price tag on its string, the string's end at (x, y).
function PriceTag({ x, y, text = "", w = 220, p = 1, swing = 0 }) {
  if (!(p > 0)) return null;
  return (
    <g opacity={Math.min(1, p * 2)} transform={`translate(${x} ${y}) rotate(${(1 - p) * 26 + swing})`}>
      <path d="M0 0V26" stroke={colors.text} strokeWidth={4} />
      <path d={`M0 18L30 44H${w / 2}V116H${-w / 2}V44H-30Z`} fill={colors.accent} stroke={colors.ink} strokeWidth={4} strokeLinejoin="round" />
      <circle cx={0} cy={36} r={7} fill={colors.ink} />
      {text && <Words x={0} y={96} size={fit(text, w - 28, 44)} color={colors.ink} anchor="middle">{text}</Words>}
    </g>
  );
}

// One block of demand, `size` across, its top left at (x, y): homes, offices,
// factories or a data center. Dashed while it's only forecast.
function Demand({ x, y, size = 100, kind = "home", planned = false, opacity = 1 }) {
  const c = planned ? colors.accent : kind === "data" ? colors.accent : colors.accent2;
  const icon = {
    home: "M-24 22V-6L0 -28L24 -6V22Z",
    office: "M-20 24V-28H20V24ZM-8 -14V-6M8 -14V-6M-8 4V12M8 4V12",
    factory: "M-28 22V-6L-10 -18V-6L8 -18V-6H12V-28H24V22Z",
    data: "M-26 -24H26V-8H-26ZM-26 -8H26V8H-26ZM-26 8H26V24H-26ZM-16 -16H-10M-16 0H-10M-16 16H-10",
  }[kind];
  return (
    <g transform={`translate(${x} ${y})`} opacity={opacity} stroke={c} strokeLinejoin="round" strokeLinecap="round">
      <rect x={4} y={4} width={size - 8} height={size - 8} rx={8} fill={planned ? "none" : `${c}2E`} strokeWidth={5} strokeDasharray={planned ? "12 10" : undefined} />
      <path d={icon} transform={`translate(${size / 2} ${size / 2}) scale(${size / 105})`} fill="none" strokeWidth={5} opacity={planned ? 0.75 : 1} />
    </g>
  );
}

// Coins flying from one point to another along an arc.
function Coins({ t, from, to, start, count = 4, every = 0.25, lift = 110 }) {
  if (start == null) return null;
  return Array.from({ length: count }, (_, i) => {
    const p = clamp01((t - start - i * every) / 0.8);
    if (p <= 0 || p >= 1) return null;
    return (
      <g key={i} transform={`translate(${mix(from[0], to[0], p)} ${mix(from[1], to[1], p) - Math.sin(p * Math.PI) * lift})`}>
        <circle r={20} fill={colors.accent} stroke={colors.ink} strokeWidth={4} />
        <Words x={0} y={10} size={27} color={colors.ink} anchor="middle">$</Words>
      </g>
    );
  });
}

// What a home isn't paying for: a cord from it to a far-off data center is cut, and
// a blank price tag is left at its door. Steps: cord, cut, tag. g: left, right.
function Cord({ g, t, steps }) {
  const on = when(steps);
  const draw = ramp(t, on("cord"), 0.9);
  const cutOn = on("cut");
  const cut = ramp(t, cutOn, 0.35);
  const fall = ramp(t, at(cutOn, 0.2), 0.6);
  const tag = ramp(t, on("tag") ?? at(cutOn, 0.9), 0.5);
  return (
    <g>
      <Floor />
      <House x={300} y={687} s={1.55} />
      <DataCenter x={1290} y={687} s={1.35} on={1 - fall * 0.8} opacity={1 - fall * 0.35} />
      {fall < 0.02 ? (
        <path d="M416 610C560 610 560 470 740 470S900 610 1034 610" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} fill="none" stroke={colors.accent2} strokeWidth={13} strokeLinecap="round" />
      ) : (
        <g fill="none" stroke={colors.accent2} strokeWidth={13} strokeLinecap="round">
          <path d={`M416 610C520 610 540 ${mix(490, 676, fall)} ${mix(690, 640, fall)} ${mix(472, 676, fall)}`} />
          <path d={`M1034 610C930 610 900 ${mix(490, 676, fall)} ${mix(770, 830, fall)} ${mix(472, 676, fall)}`} />
        </g>
      )}
      {cut > 0 && <path d={`M650 380L${mix(650, 830, cut)} ${mix(380, 560, cut)}M830 380L${mix(830, 650, cut)} ${mix(380, 560, cut)}`} stroke={colors.accent} strokeWidth={20} strokeLinecap="round" />}
      <PriceTag x={490} y={300} w={170} p={tag} swing={Math.sin(t * 2.2) * 3 * tag} />
      {tag > 0 && <path d="M416 300H490" stroke={colors.text} strokeWidth={6} strokeLinecap="round" opacity={tag} />}
      <Words x={300} y={750} size={42} anchor="middle">{g.left ?? "A home"}</Words>
      <Words x={1290} y={750} size={42} anchor="middle">{g.right ?? "A data center"}</Words>
    </g>
  );
}

// An auction worked out again without some of its demand: the data centers lift off
// the stack, the running ones and then the planned ones, and the cost sinks.
// Steps: stack, running, planned, cost. g: label (what's counted by the meter).
function Without({ g, t, steps }) {
  const on = when(steps);
  const size = 124;
  const cols = 7;
  const kinds = ["home", "office", "home", "factory", "home", "office", "home"];
  const sink = ramp(t, on("cost"), 1.1);
  const top = 118;
  return (
    <g>
      <Words x={20} y={48} size={46}>Demand in the auction</Words>
      {[0, 1, 2].map((r) => kinds.map((_, i) => <Demand key={`${r}${i}`} x={40 + i * size} y={687 - (r + 1) * size} size={size} kind={kinds[(i + r * 2) % 7]} />))}
      {Array.from({ length: cols }, (_, i) => {
        const planned = i > 2;
        const lift = ramp(t, at(on(planned ? "planned" : "running"), (planned ? i - 3 : i) * 0.1), 0.7);
        const up = ramp(t, at(on("stack") ?? 0, i * 0.05), 0.35);
        return <Demand key={i} x={40 + i * size} y={687 - 4 * size - lift * 230 - (1 - up) * 40} size={size} kind="data" planned={planned} opacity={up * (1 - lift)} />;
      })}
      <Words x={40 + 1.5 * size} y={top + 58} size={36} color={colors.accent} anchor="middle" opacity={1 - ramp(t, on("running"), 0.4)}>Running</Words>
      <Words x={40 + 5 * size} y={top + 58} size={36} color={colors.accent} anchor="middle" opacity={1 - ramp(t, on("planned"), 0.4)}>Only forecast</Words>
      <Floor x1={960} />
      <Words x={1290} y={48} size={46} anchor="middle">{g.label ?? "What it costs"}</Words>
      <rect x={1190} y={90} width={200} height={597} rx={14} fill={colors.panel} stroke={colors.text} strokeWidth={8} />
      <rect x={1204} y={mix(120, 440, sink)} width={172} height={mix(553, 233, sink)} rx={6} fill={colors.accent} />
      <path d={`M1160 120H1420`} stroke={colors.muted} strokeWidth={6} strokeDasharray="14 10" opacity={sink} />
      <path d={`M1470 ${mix(120, 430, sink)}V130M1470 ${mix(120, 440, sink)}l-20 -26m20 26l20 -26`} stroke={colors.accent} strokeWidth={9} fill="none" strokeLinecap="round" opacity={sink > 0.05 ? 1 : 0} />
      <Sketch />
    </g>
  );
}

// The same price per unit for a big buyer and small ones: many blocks against one,
// each block with the same tag. Steps: big, price, same. g: left, right, label.
function SamePrice({ g, t, steps }) {
  const on = when(steps);
  const big = ramp(t, on("big") ?? 0, 0.5);
  const price = on("price");
  const same = ramp(t, on("same"), 0.35);
  const text = g.label ?? "Per megawatt";
  return (
    <g>
      <Floor />
      <DataCenter x={330} y={687} s={1.25} />
      {[1120, 1286, 1452].map((x, i) => <House key={x} x={x} y={687} s={0.95} lit={i === 1 ? 1 : 0.6} />)}
      {Array.from({ length: 10 }, (_, i) => <Demand key={i} x={80 + (i % 5) * 100} y={330 - Math.floor(i / 5) * 100} size={100} kind="data" opacity={ramp(big, i * 0.07, 0.3, (v) => v)} />)}
      <Demand x={1236} y={280} size={100} kind="home" />
      <PriceTag x={330} y={34} w={290} text={text} p={ramp(t, price, 0.45)} swing={Math.sin(t * 2.2) * 2} />
      <PriceTag x={1286} y={84} w={290} text={text} p={ramp(t, at(on("same") ?? price, on("same") == null ? 0.4 : 0), 0.45)} swing={Math.sin(t * 2.2 + 1) * 2} />
      <g opacity={same} stroke={colors.accent} strokeWidth={24} strokeLinecap="round"><path d={`M${810 - 70 * same} 250H${810 + 70 * same}M${810 - 70 * same} 316H${810 + 70 * same}`} /></g>
      <Words x={810} y={410} size={48} anchor="middle" opacity={same}>Same price</Words>
      <Words x={330} y={750} size={42} anchor="middle">{g.left ?? "Data center"}</Words>
      <Words x={1286} y={750} size={42} anchor="middle">{g.right ?? "Homes"}</Words>
      <Sketch x={985} />
    </g>
  );
}

// What standby capacity is: a plant sits idle, signs a promise, the months pass, and
// it runs when demand peaks. Steps: idle, promise, ahead, peak. g: label (the paper).
function Standby({ g, t, steps }) {
  const on = when(steps);
  const promise = ramp(t, on("promise"), 0.6);
  const sign = ramp(t, at(on("promise"), 0.6), 0.7);
  const aheadOn = on("ahead");
  const peakOn = on("peak");
  const peak = ramp(t, peakOn, 0.9);
  const cal = ramp(t, at(aheadOn, -0.2), 0.35) * (1 - ramp(t, at(peakOn, -0.35), 0.35));
  const flip = aheadOn == null || t < aheadOn ? 0 : ((t - aheadOn) / 0.38) % 1;
  const month = aheadOn == null ? 0 : Math.max(0, Math.floor((t - aheadOn) / 0.38)) % 12;
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const rays = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2 + t * 0.4);
  return (
    <g>
      <Floor />
      <Plant x={330} y={687} s={2.1} t={t} run={peak} />
      <Words x={330} y={750} size={44} anchor="middle" color={peak > 0.5 ? colors.accent : colors.muted}>{peak > 0.5 ? "Running" : "Not running"}</Words>
      {promise > 0 && (
        <g opacity={promise} transform={`translate(${mix(1000, 660, promise)} 250) rotate(${mix(8, -2, promise)})`}>
          <rect width={330} height={400} rx={10} fill={colors.paper} />
          <Words x={165} y={64} size={fit(g.label ?? "A promise", 280, 50)} color={colors.ink} anchor="middle">{g.label ?? "A promise"}</Words>
          <path d="M26 88H304" stroke={colors.ink} strokeWidth={4} />
          <Words x={165} y={158} size={40} color={colors.accentOnPaper} anchor="middle">Ready to run</Words>
          <Words x={165} y={206} size={40} color={colors.accentOnPaper} anchor="middle">at the peak</Words>
          <path d="M40 340H290" stroke={colors.inkMuted} strokeWidth={4} />
          <path d="M60 326C84 270 96 270 98 312S130 288 142 300S166 332 184 300S214 296 262 310" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - sign} fill="none" stroke={colors.ink} strokeWidth={7} strokeLinecap="round" />
        </g>
      )}
      {cal > 0 && (
        <g opacity={cal} transform="translate(1150 230)">
          <rect width={320} height={340} rx={12} fill={colors.paper} />
          <rect width={320} height={76} rx={12} fill={colors.accent} />
          <Words x={160} y={222} size={120} color={colors.ink} anchor="middle">{names[month]}</Words>
          <path d="M80 -18V22M240 -18V22" stroke={colors.text} strokeWidth={11} strokeLinecap="round" />
          {flip > 0 && flip < 0.6 && <rect y={76} width={320} height={264 * (1 - flip / 0.6)} fill={colors.paper} stroke={colors.inkMuted} strokeWidth={3} />}
        </g>
      )}
      {peak > 0 && (
        <g opacity={Math.min(1, peak * 2)}>
          <g transform="translate(1490 100)">
            {rays.map((a, i) => <path key={i} d={`M${Math.cos(a) * 66} ${Math.sin(a) * 66}L${Math.cos(a) * 92} ${Math.sin(a) * 92}`} stroke={colors.accent} strokeWidth={9} strokeLinecap="round" />)}
            <circle r={50} fill={colors.accent} />
          </g>
          <path d="M1060 200V640H1580" fill="none" stroke={colors.muted} strokeWidth={6} strokeLinecap="round" />
          <path d="M1070 580C1160 570 1200 540 1250 520S1320 250 1360 250S1440 500 1570 540" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - peak} fill="none" stroke={colors.accent} strokeWidth={13} strokeLinecap="round" />
          <Words x={1320} y={750} size={44} anchor="middle">Demand peaks</Words>
        </g>
      )}
    </g>
  );
}

// How a forecast becomes one price: demand fills a board, utilities add data centers
// that aren't built, plants bid from the lowest up, the last one needed sets the
// price, and it lands on every block. The board sits in the middle until the plants
// come in. Steps: board, planned, need, bids, price, local, every, collect, unbuilt.
// g: label (over the board), left (who adds the planned ones), note (the place with
// its own price).
const BOARD = { x: 40, y: 82, size: 116, cols: 7 };
const BLOCKS = Array.from({ length: 21 }, (_, i) => ({ planned: i > 16, data: i > 13, kind: i > 13 ? "data" : ["home", "office", "home", "factory", "home"][i % 5] }));
function OnePrice({ g, t, steps }) {
  const on = when(steps);
  const priceOn = on("price");
  const bidsOn = on("bids") ?? at(priceOn ?? on("collect"), -0.7);
  const bids = ramp(t, bidsOn, 0.4);
  // The board steps aside as the plants come in.
  const shift = mix(365, 0, ramp(t, at(bidsOn, -0.7), 0.65));
  const plannedOn = on("planned");
  const planned = ramp(t, plannedOn, 0.4);
  const need = ramp(t, on("need"), 0.7);
  const price = ramp(t, priceOn, 0.5);
  const local = ramp(t, on("local"), 0.5);
  const everyOn = on("every");
  const collect = on("collect");
  const unbuilt = ramp(t, on("unbuilt"), 0.35);
  const { x: bx, y: by, size, cols } = BOARD;
  const [bw, bh] = [cols * size, 3 * size];
  // Each plant's bid, as a height over the floor: lowest first, the last not needed.
  const heights = [150, 190, 240, 300, 390];
  const line = 690 - heights[3];
  const plantX = (i) => 975 + i * 130;
  const spot = (i) => [bx + (i % cols) * size, by + Math.floor(i / cols) * size];
  return (
    <g>
      <g transform={`translate(${shift} 0)`}>
        <Words x={bx} y={52} size={46}>{g.label ?? "The demand forecast"}</Words>
        <rect x={bx - 12} y={by - 12} width={bw + 24} height={bh + 24} rx={14} fill={colors.panel} stroke={need > 0.5 ? colors.accent : colors.text} strokeWidth={need > 0.5 ? 12 : 7} />
        {BLOCKS.map((b, i) => {
          const [x, y] = spot(i);
          const start = b.planned ? at(plannedOn, 0.3 + (i - 17) * 0.16) : at(on("board"), i * 0.045);
          const p = ramp(t, start, b.planned ? 0.6 : 0.3);
          // The planned ones come up from the utility's hand.
          const [fx, fy] = b.planned ? [mix(190, x, p), mix(520, y, p)] : [x, y + (1 - p) * 30];
          const pulse = b.planned ? 1 - unbuilt * 0.45 * (0.5 + Math.sin(t * 6) * 0.5) : 1;
          return <Demand key={i} x={fx} y={fy} size={size} kind={b.kind} planned={b.planned} opacity={Math.min(1, p * 2) * pulse} />;
        })}
        {/* The one price, on every block alike. */}
        {everyOn != null && BLOCKS.map((b, i) => {
          const [x, y] = spot(i);
          const p = ramp(t, everyOn + (i % cols) * 0.06 + Math.floor(i / cols) * 0.08, 0.3);
          return p > 0 ? (
            <g key={i} opacity={p} transform={`translate(${x + size - 26} ${y + 26 - (1 - p) * 70})`}>
              <circle r={21} fill={colors.accent} stroke={colors.ink} strokeWidth={4} />
              <Words x={0} y={10} size={28} color={colors.ink} anchor="middle">$</Words>
            </g>
          ) : null;
        })}
        {need > 0 && <Words x={bx + bw / 2} y={by + bh + 66} size={44} color={colors.accent} anchor="middle" opacity={need * (1 - local)}>All of this has to be covered</Words>}
        {unbuilt > 0 && <Words x={bx + 5 * size} y={by + bh + 66} size={46} color={colors.accent} anchor="middle" opacity={unbuilt * (1 - need)}>Not built yet</Words>}
        {planned > 0 && (
          <g opacity={planned * (1 - ramp(t, at(on("need") ?? on("local"), -0.2), 0.4))}>
            <Person x={130} y={716} scale={0.62} bag={false} vest reach={[200, 560, 1 - ramp(t, at(plannedOn, 1.2), 0.4)]} />
            <Words x={190} y={690} size={38}>{g.left ?? "Utilities"}</Words>
          </g>
        )}
        {local > 0 && (
          <g opacity={local}>
            <rect x={bx} y={500} width={440} height={214} rx={18} fill="none" stroke={colors.danger} strokeWidth={7} strokeDasharray="20 14" />
            {[70, 158, 246].map((x) => <House key={x} x={bx + x} y={700} s={0.56} />)}
            <PriceTag x={bx + 366} y={540} w={116} text="$" p={local} swing={Math.sin(t * 2.2) * 3} />
            <Words x={bx + 464} y={594} size={42} color={colors.danger}>{g.note ?? "Few lines in"}</Words>
            <Words x={bx + 464} y={646} size={42}>Its own price</Words>
          </g>
        )}
      </g>
      {bids > 0 && (
        <g>
          <path d="M905 690H1600" stroke={colors.text} strokeWidth={7} strokeLinecap="round" opacity={bids} />
          <Words x={1240} y={52} size={46} anchor="middle" opacity={bids}>Plants bid in</Words>
          {heights.map((h, i) => {
            const p = ramp(t, at(bidsOn, i * 0.18), 0.4);
            const won = i < 4 ? price : 0;
            return (
              <g key={i} opacity={p * (i === 4 ? 1 - price * 0.55 : 1)}>
                <rect x={plantX(i) - 46} y={690 - h * p} width={92} height={h * p} rx={6} fill={won > 0.5 ? `${colors.accent}40` : colors.landHighlight} stroke={won > 0.5 ? colors.accent : colors.accent2} strokeWidth={5} />
                <Plant x={plantX(i)} y={682} s={0.36} t={t + i} run={won} opacity={p} />
              </g>
            );
          })}
          {price > 0 && <path d={`M905 ${line}H${mix(905, 1600, price)}`} stroke={colors.accent} strokeWidth={13} strokeLinecap="round" />}
          <Words x={910} y={line - 22} size={46} color={colors.accent} opacity={ramp(t, at(priceOn, 0.3), 0.3)}>One price</Words>
        </g>
      )}
      {collect != null && [0, 1, 2, 3].map((i) => <Coins key={i} t={t} from={[300 + i * 150, 420]} to={[plantX(i), 690 - heights[i] + 60]} start={collect + i * 0.12} count={6} />)}
    </g>
  );
}

// A home using the same power as before: two meters with the same reading, the same
// lights and fridge, then a new price on it. Steps: house, same, nothing, price.
// g: left, right (the two years).
function SameHouse({ g, t, steps }) {
  const on = when(steps);
  const come = ramp(t, on("house") ?? 0, 0.5);
  const sameOn = on("same");
  const eq = ramp(t, at(sameOn, 0.7), 0.35);
  const none = on("nothing");
  const price = ramp(t, on("price"), 0.5);
  const tick = (x, y, i) => {
    const p = ramp(t, at(none, i * 0.18), 0.25);
    return p > 0 ? (
      <g opacity={p} transform={`translate(${x} ${y}) scale(${1.5 - p * 0.5})`}>
        <circle r={27} fill={colors.accent2} />
        <path d="M-12 1l8 9l17 -19" stroke={colors.ink} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    ) : null;
  };
  const meter = (x, name, i) => {
    const p = ramp(t, at(sameOn, i * 0.4), 0.35);
    const turn = mix(-110, 28, ramp(t, at(sameOn, 0.1 + i * 0.4), 0.6));
    return (
      <g opacity={p} transform={`translate(${x} 270)`}>
        <Words x={0} y={-168} size={56} anchor="middle">{name}</Words>
        <circle r={138} fill={colors.panel} stroke={colors.text} strokeWidth={9} />
        {Array.from({ length: 9 }, (_, k) => {
          const a = ((-120 + k * 30 - 90) * Math.PI) / 180;
          return <path key={k} d={`M${Math.cos(a) * 104} ${Math.sin(a) * 104}L${Math.cos(a) * 122} ${Math.sin(a) * 122}`} stroke={colors.muted} strokeWidth={6} strokeLinecap="round" />;
        })}
        <path d="M0 14V-96" transform={`rotate(${turn})`} stroke={colors.accent2} strokeWidth={12} strokeLinecap="round" />
        <circle r={14} fill={colors.text} />
        <Words x={0} y={92} size={34} color={colors.muted} anchor="middle">Used</Words>
      </g>
    );
  };
  return (
    <g>
      <Floor />
      {/* The house, cut open: a lamp, a fridge, an air conditioner. */}
      <g opacity={come} transform={`translate(0 ${(1 - come) * 40})`} strokeLinejoin="round" strokeLinecap="round">
        <rect x={110} y={130} width={500} height={557} fill={colors.panel} stroke={colors.text} strokeWidth={9} />
        <path d="M84 130H636V94H84Z" fill={colors.accent2} stroke={colors.text} strokeWidth={8} />
        <path d="M110 408H610" stroke={colors.text} strokeWidth={7} />
        <path d="M210 408V290" stroke={colors.text} strokeWidth={8} />
        <circle cx={210} cy={262} r={96} fill={colors.accent} opacity={0.16} />
        <path d="M166 292L186 226H234L254 292Z" fill={colors.accent} stroke={colors.text} strokeWidth={6} />
        <rect x={400} y={196} width={160} height={74} rx={8} fill={colors.land} stroke={colors.text} strokeWidth={7} />
        <path d="M418 250H542M418 234H542" stroke={colors.accent2} strokeWidth={5} />
        {[0, 1, 2].map((i) => <path key={i} d={`M${436 + i * 44} 288q${10 * Math.sin(t * 3 + i)} 18 0 36`} stroke={colors.accent2} strokeWidth={6} fill="none" />)}
        <rect x={160} y={460} width={122} height={224} rx={8} fill={colors.land} stroke={colors.text} strokeWidth={7} />
        <path d="M160 540H282M178 490V518M178 562V612" stroke={colors.text} strokeWidth={6} />
        <Person x={450} y={684} scale={0.68} bag={false} />
      </g>
      {tick(270, 236, 0)}
      {tick(560, 196, 1)}
      {tick(282, 460, 2)}
      {meter(860, g.left ?? "Last year", 0)}
      {meter(1360, g.right ?? "This year", 1)}
      <path d={`M${1110 - 48 * eq} 250H${1110 + 48 * eq}M${1110 - 48 * eq} 296H${1110 + 48 * eq}`} stroke={colors.accent2} strokeWidth={18} strokeLinecap="round" opacity={eq} />
      <Words x={1110} y={500} size={54} anchor="middle" opacity={eq * (1 - price)}>The same electricity</Words>
      {price > 0 && (
        <g>
          <Demand x={920} y={520} size={150} kind="home" opacity={price} />
          <PriceTag x={1290} y={500} w={330} text="A new price" p={price} swing={Math.sin(t * 2.2) * 2} />
        </g>
      )}
      <Sketch>An example</Sketch>
    </g>
  );
}

// Spare supply running out: some plants drop out, the line of what's required
// rises, what's left counts for less, and the gap closes to a sliver, so a nudge
// swings the price. Steps: retire, margin, less, gone, swing.
function Cushion({ g, t, steps }) {
  const on = when(steps);
  const retireOn = on("retire");
  const retire = ramp(t, retireOn, 1.1);
  const margin = ramp(t, on("margin"), 0.7);
  const less = ramp(t, on("less"), 0.8);
  const gone = ramp(t, on("gone"), 0.4);
  const swing = ramp(t, on("swing"), 0.7);
  const h = mix(92, 84, less);
  const [x0, w, floor] = [60, 78, 690];
  const need = mix(296, 324, margin) + swing * 8;
  const top = retire > 0.7 ? 4 * h : 5 * h;
  const lineY = floor - need;
  const gap = Math.max(0, top - need);
  const needle = mix(-62, 62, swing) + Math.sin(t * 16) * 3 * swing;
  const cx = 1330;
  return (
    <g>
      <Words x={x0} y={64} size={46}>Power plants to count on</Words>
      {Array.from({ length: 50 }, (_, i) => {
        const row = Math.floor(i / 10);
        const out = row === 4 ? clamp01((t - (retireOn ?? 999) - ((i * 7) % 10) * 0.07) / 0.45) : 0;
        const x = x0 + (i % 10) * w;
        return (
          <g key={i} opacity={1 - out} transform={`translate(${x} ${floor - (row + 1) * h - out * 60})`}>
            <rect x={3} y={3} width={w - 6} height={h - 6} rx={6} fill={out > 0.05 ? colors.land : colors.landHighlight} stroke={out > 0.05 ? colors.muted : colors.accent2} strokeWidth={4} />
            <path d="M18 62V36L30 28V36L42 28V38H46L48 18H56L58 62Z" transform={`scale(1 ${h / 92})`} fill="none" stroke={out > 0.05 ? colors.muted : colors.accent2} strokeWidth={4} strokeLinejoin="round" />
          </g>
        );
      })}
      <Floor x0={40} x1={900} />
      <path d={`M40 ${lineY}H900`} stroke={colors.danger} strokeWidth={10} strokeLinecap="round" />
      <Words x={470} y={752} size={42} color={colors.danger} anchor="middle">Red line: what's required</Words>
      {/* The gap between the line and the top of the stack. */}
      <path d={`M916 ${lineY}H946V${lineY - Math.max(gap, 6)}H916`} fill="none" stroke={colors.accent} strokeWidth={9} strokeLinejoin="round" />
      <Words x={966} y={lineY - gap / 2 + 14} size={gone > 0.5 ? 50 : 44} color={colors.accent}>{gone > 0.5 ? "Almost none" : g.label ?? "Cushion"}</Words>
      <g opacity={0.35 + 0.65 * swing} transform={`translate(${cx} 640)`}>
        <path d="M-210 0A210 210 0 0 1 210 0" fill={colors.panel} stroke={colors.text} strokeWidth={9} />
        <path d="M105 -145A180 180 0 0 1 180 0" fill="none" stroke={colors.accent} strokeWidth={26} />
        <path d="M0 0V-164" transform={`rotate(${needle})`} stroke={colors.text} strokeWidth={13} strokeLinecap="round" />
        <circle r={20} fill={colors.text} />
        <path d="M-226 0H226" stroke={colors.text} strokeWidth={9} strokeLinecap="round" />
        <Words x={0} y={62} size={46} anchor="middle">Price</Words>
      </g>
      <Sketch />
    </g>
  );
}

// A place with too few power lines in: the lines fill up, its own plants sit out of
// the auction though they still run, and its price climbs. Steps: limit, full,
// missing, climb. g: label (the place), note (over the plants).
function Zone({ g, t, steps }) {
  const on = when(steps);
  const limit = ramp(t, on("limit") ?? 0, 0.8);
  const fullOn = on("full");
  const full = ramp(t, fullOn, 0.4);
  const missing = ramp(t, on("missing"), 0.6);
  const climb = ramp(t, on("climb"), 1.1);
  const lines = [330, 440, 550];
  return (
    <g>
      <Words x={250} y={52} size={46} anchor="middle">Power from outside</Words>
      {[[130, 340], [370, 340], [130, 610], [370, 610]].map(([x, y], i) => <Plant key={i} x={x} y={y} s={0.8} t={t + i * 0.7} run={1} />)}
      {/* The zone. */}
      <path d="M880 190L1010 110L1250 96L1500 130L1590 300L1570 560L1440 700L1100 706L910 620L860 400Z" fill={colors.panel} stroke={colors.accent2} strokeWidth={8} strokeDasharray="22 14" strokeLinejoin="round" />
      <Words x={1230} y={62} size={fit(g.label ?? "One zone", 640, 50)} anchor="middle">{g.label ?? "One zone"}</Words>
      {lines.map((y, i) => (
        <g key={y} strokeLinecap="round">
          <path d={`M510 ${y}H${mix(510, 910, limit)}`} stroke={full > 0.5 ? colors.danger : colors.text} strokeWidth={9} />
          {limit > 0.95 && [0, 1, 2, 3].map((k) => {
            const p = (t * 0.55 + k / 4 + i * 0.1) % 1;
            return <circle key={k} cx={mix(520, 900, p)} cy={y} r={11} fill={colors.accent} />;
          })}
        </g>
      ))}
      {[590, 790].map((x) => <path key={x} d={`M${x - 34} 640L${x} 270L${x + 34} 640M${x - 46} 330H${x + 46}M${x - 40} 440H${x + 40}M${x - 46} 550H${x + 46}`} fill="none" stroke={colors.muted} strokeWidth={6} strokeLinejoin="round" opacity={limit} />)}
      <Words x={690} y={226} size={44} anchor="middle" color={full > 0.5 ? colors.danger : colors.text} opacity={limit}>{full > 0.5 ? "Lines full" : "Few lines in"}</Words>
      {[1000, 1090, 1180].map((x) => <House key={x} x={x} y={660} s={0.56} />)}
      {[1320, 1470].map((x, i) => <Plant key={x} x={x} y={660 - missing * 20} s={0.66} t={t + i} run={1 - missing * 0.35} grey={missing} />)}
      {missing > 0 && <Words x={1395} y={450} size={fit(g.note ?? "Not in the auction", 330, 42)} color={colors.danger} anchor="middle" opacity={missing}>{g.note ?? "Not in the auction"}</Words>}
      {climb > 0 && <path d={`M1090 440V${mix(440, 300, climb)}`} stroke={colors.accent} strokeWidth={14} strokeDasharray="4 22" strokeLinecap="round" opacity={climb} />}
      <PriceTag x={1090} y={mix(340, 150, climb)} w={mix(170, 240, climb)} text="Local price" swing={Math.sin(t * 2.2) * 2} />
      <Sketch />
    </g>
  );
}

// A high price as a signal to build: the flag goes up, lots wait with plants only
// sketched on them, a question over each, and then a few are built and the rest
// aren't. Steps: flag, lots, ask, short. g: label (on the flag), note (the gap).
function Build({ g, t, steps }) {
  const on = when(steps);
  const flag = ramp(t, on("flag") ?? 0, 0.9);
  const lotsOn = on("lots");
  const askOn = on("ask");
  const short = on("short");
  const gap = ramp(t, at(short, 0.9), 0.4);
  const wave = Math.sin(t * 4) * 9;
  const lots = [[610, 400], [950, 400], [1290, 400], [610, 687], [950, 687], [1290, 687]];
  return (
    <g>
      <path d="M150 690V70" stroke={colors.text} strokeWidth={12} strokeLinecap="round" />
      <Floor x1={390} />
      <g transform={`translate(154 ${mix(500, 80, flag)})`}>
        <path d={`M0 0Q80 ${-wave} 150 ${wave * 0.5}T270 0V130Q200 ${130 + wave} 130 ${130 - wave * 0.5}T0 130Z`} fill={colors.accent} stroke={colors.ink} strokeWidth={4} />
        <Words x={132} y={82} size={fit(g.label ?? "High price", 220, 50)} color={colors.ink} anchor="middle">{g.label ?? "High price"}</Words>
      </g>
      {lots.map(([x, y], i) => {
        const p = ramp(t, at(lotsOn, i * 0.1), 0.35);
        const built = i === 3 || i === 4 ? ramp(t, at(short, (i - 3) * 0.25), 0.7) : 0;
        const ask = ramp(t, at(askOn, i * 0.06), 0.25) * (1 - ramp(t, at(short, -0.1), 0.25));
        return (
          <g key={i} opacity={p}>
            <path d={`M${x - 150} ${y + 3}H${x + 150}`} stroke={colors.muted} strokeWidth={7} strokeLinecap="round" />
            {built < 1 && <Plant x={x} y={y} s={1.05} planned opacity={(1 - built) * (1 - ask * 0.6)} />}
            {built > 0 && (
              <g>
                <clipPath id={`build-${i}`}><rect x={x - 150} y={y - 330 * built} width={300} height={330 * built + 6} /></clipPath>
                <g clipPath={`url(#build-${i})`}><Plant x={x} y={y} s={1.05} t={t + i} run={built > 0.95 ? 1 : 0} /></g>
              </g>
            )}
            {ask > 0 && <Words x={x} y={y - 40} size={150} color={colors.accent} anchor="middle" opacity={ask}>?</Words>}
          </g>
        );
      })}
      {gap > 0 && <path d="M440 130H1460" stroke={colors.accent} strokeWidth={8} strokeLinecap="round" opacity={gap} />}
      <Words x={950} y={96} size={50} color={gap > 0 ? colors.accent : colors.text} anchor="middle" opacity={gap > 0 ? gap : ramp(t, lotsOn, 0.35) * (short != null && t > short ? 0 : 1)}>{gap > 0 ? g.note ?? "Not enough yet" : "New plants?"}</Words>
      <Sketch />
    </g>
  );
}

// A year's cost moved into fewer months: twelve equal blocks, the summer ones
// sliding onto fall and the winter ones onto spring, so six months carry two each
// while the total stays the same. Steps: year, fall, spring, skip, when, hit, total.
// g: label (what each block is), note (beside the total).
const MONTHS = ["Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May"];
function Spread({ g, t, steps }) {
  const on = when(steps);
  const [w, h, base, x0, pitch] = [108, 170, 640, 38, 133];
  const x = (i) => x0 + i * pitch;
  const skip = ramp(t, on("skip"), 0.4);
  const whenLit = ramp(t, on("when"), 0.35);
  const hit = ramp(t, on("hit"), 0.4);
  const total = ramp(t, on("total"), 0.5);
  const moved = [ramp(t, on("fall"), 1), ramp(t, on("spring"), 1)];
  const block = (i) => {
    const quiet = i % 6 < 3;
    const p = quiet ? ramp(t, at(on(i < 6 ? "fall" : "spring"), (2 - (i % 3)) * 0.18), 0.8) : 0;
    const pop = ramp(t, at(on("year") ?? 0, i * 0.06), 0.3);
    const lit = quiet ? p : moved[i < 6 ? 0 : 1];
    return (
      <g key={i} transform={`translate(${mix(x(i), x(i + 3), p)} ${base - h * pop - p * (h + 6) - Math.sin(p * Math.PI) * 70})`} opacity={pop}>
        <rect width={w} height={h * pop} rx={10} fill={lit > 0.5 ? colors.accent : colors.accent2} stroke={colors.text} strokeWidth={5} />
        <Words x={w / 2} y={h * 0.62} size={62} color={colors.ink} anchor="middle" opacity={pop}>$</Words>
      </g>
    );
  };
  return (
    <g>
      {total < 1 && <Words x={810} y={72} size={fit(g.label ?? "One year's increase", 900, 54)} anchor="middle" opacity={ramp(t, on("year") ?? 0, 0.4) * (1 - total)}>{g.label ?? "One year's increase"}</Words>}
      {/* The total: the same twelve pieces in a row, however the months carry them. */}
      {total > 0 && (
        <g opacity={total}>
          <Words x={810} y={52} size={fit(g.note ?? "The same total", 1100, 54)} color={colors.accent} anchor="middle">{g.note ?? "The same total"}</Words>
          {MONTHS.map((m, i) => <rect key={m} x={450 + i * 60} y={76} width={mix(0, 60, ramp(t, at(on("total"), i * 0.05), 0.25))} height={46} fill={colors.accent} stroke={colors.ink} strokeWidth={4} />)}
        </g>
      )}
      {/* The months left without it. */}
      {MONTHS.map((m, i) => i % 6 < 3 && skip > 0 && <rect key={m} x={x(i)} y={base - h} width={w} height={h} rx={10} fill="none" stroke={colors.muted} strokeWidth={5} strokeDasharray="14 12" opacity={skip} />)}
      {[["Summer", 0], ["Winter", 6]].map(([name, i]) => <Words key={name} x={x(i + 1) + w / 2} y={base - h - 26} size={48} color={colors.muted} anchor="middle" opacity={skip}>{name}</Words>)}
      {MONTHS.map((m, i) => block(i))}
      <Floor y={base + 6} />
      {MONTHS.map((m, i) => {
        const pays = i % 6 >= 3 && moved[i < 6 ? 0 : 1] > 0.5;
        return <Words key={m} x={x(i) + w / 2} y={696} size={46 + (pays ? 8 * whenLit : 0)} color={pays ? colors.accent : colors.muted} anchor="middle" opacity={ramp(t, on("year") ?? 0, 0.4)}>{m}</Words>;
      })}
      {/* How much lands in one month: two blocks where there was one. */}
      {[4, 10].map((i) => <Words key={i} x={x(i) + w / 2} y={base - 2 * h - 34} size={48} color={colors.accent} anchor="middle" opacity={hit}>More a month</Words>)}
      <Sketch />
    </g>
  );
}

export const GRID = { cord: Cord, without: Without, sameprice: SamePrice, standby: Standby, oneprice: OnePrice, samehouse: SameHouse, cushion: Cushion, zone: Zone, build: Build, spread: Spread };
