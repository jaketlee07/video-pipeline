// The people and things the drawn scenes are made of (drawing.jsx, drawing-acts.jsx):
// plain figures, shelves, cameras, gates, slips of paper, screens and storefronts, in
// the sets' own 1620 × 780 coordinates.
import { Easing, interpolate } from "remotion";
import { colors, fonts } from "../theme.js";
import { RED } from "./parts.jsx";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
export const ease = Easing.inOut(Easing.cubic);
export const VW = 1620;
export const VH = 780;
// The figures' own colours: a pale blue skin and dark hair, so they're nobody in particular.
export const SKIN = "#C6D5EA";
export const HAIR = "#23406F";
export const mix = (a, b, p) => a + (b - a) * p;

// How far through a move that starts at `on` and takes `seconds`, 0 to 1.
export const ramp = (t, on, seconds, easing = ease) => (on == null ? 0 : interpolate(t, [on, on + seconds], [0, 1], { ...clamp, easing }));

export function Words({ x, y, size = 34, color = colors.text, anchor = "start", children, opacity = 1, font = fonts.display, weight = 800 }) {
  return (
    <text x={x} y={y} fontFamily={font} fontWeight={weight} fontSize={size} letterSpacing={0.5} fill={color} textAnchor={anchor} opacity={opacity}>
      {String(children).toUpperCase()}
    </text>
  );
}

// The things on the shelves, each drawn about 60 across from its bottom centre.
export const ITEMS = {
  sandwich: (c) => (
    <g stroke={c} fill={`${c}33`} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round">
      <path d="M-32 0H32L0 -46Z" />
      <path d="M-20 -14H20" fill="none" />
    </g>
  ),
  drink: (c) => (
    <g stroke={c} fill={`${c}33`} strokeWidth={5} strokeLinejoin="round">
      <path d="M-15 0V-40L-8 -53V-66H8V-53L15 -40V0Z" />
      <path d="M-15 -14H15M-15 -30H15" fill="none" />
    </g>
  ),
  shirt: (c) => (
    <g stroke={c} fill={`${c}33`} strokeWidth={5} strokeLinejoin="round">
      <path d="M-20 0V-34L-34 -26L-42 -42L-16 -58Q0 -48 16 -58L42 -42L34 -26L20 -34V0Z" />
    </g>
  ),
  box: (c) => (
    <g stroke={c} fill={`${c}33`} strokeWidth={5} strokeLinejoin="round">
      <path d="M-26 0V-46H26V0Z" />
      <path d="M-26 -30H26" fill="none" />
    </g>
  ),
  // A bunch of three balloons on their strings, held from the bottom.
  balloon: (c) => (
    <g stroke={c} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M0 0V-60M0 -60L-18 -84M0 -60L16 -90M0 -60V-112" fill="none" />
      <circle cx={-18} cy={-100} r={18} fill={`${c}55`} />
      <circle cx={16} cy={-106} r={18} fill={`${c}55`} />
      <circle cx={0} cy={-130} r={18} fill={`${c}55`} />
    </g>
  ),
  plates: (c) => (
    <g stroke={c} fill={`${c}33`} strokeWidth={5}>
      {[0, 1, 2].map((i) => <ellipse key={i} cx={0} cy={-9 - i * 12} rx={34} ry={9} />)}
    </g>
  ),
};
export const Item = ({ name, x, y, color, scale = 1, opacity = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`} opacity={opacity}>{(ITEMS[name] ?? ITEMS.box)(color)}</g>
);

// A person, standing on (x, y). `stride` is where in the step they are, `walking`
// 0 to 1, `reach` a point the near hand goes to (in the set's own coordinates).
export function Person({ x, y, scale = 1, face = 1, stride = 0, walking = 0, reach = null, color = colors.text, fill = colors.landHighlight, bag = true, vest = false, held = [] }) {
  const swing = Math.sin(stride) * 30 * walking;
  const bob = Math.abs(Math.cos(stride)) * 5 * walking;
  const shoulder = [6, -212];
  const rest = [30 - swing * 0.6, -122];
  const target = reach ? [((reach[0] - x) / scale) * face, (reach[1] - y) / scale + bob] : rest;
  const p = reach?.[2] ?? 0;
  const hand = [mix(rest[0], target[0], p), mix(rest[1], target[1], p)];
  // The elbow drops below the line from shoulder to hand.
  const elbow = [(shoulder[0] + hand[0]) / 2 - 6, (shoulder[1] + hand[1]) / 2 + 20 * (1 - p * 0.5)];
  const leg = (s) => `M${s * 0.1} -112 L${s * 0.55 + 4} -56 L${s} 0 H${s + 18}`;
  return (
    <g transform={`translate(${x} ${y - bob * scale}) scale(${scale * face} ${scale})`} stroke={color} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d={leg(-swing - 10)} opacity={0.65} />
      <path d={leg(swing + 8)} />
      {bag && (
        <g fill={colors.background}>
          <path d="M-34 -186 Q-62 -186 -62 -154 V-120 H-30 Z" />
        </g>
      )}
      <path d="M-30 -108 V-188 Q-30 -226 4 -226 Q36 -226 36 -188 V-108 Z" fill={fill} />
      {vest && <path d="M-16 -224V-112M22 -224V-112M-30 -150H36" stroke={colors.accent} strokeWidth={9} />}
      <circle cx={6} cy={-264} r={30} fill={SKIN} />
      <path d="M-24 -258 Q-30 -298 8 -299 Q36 -297 36 -274 Q16 -272 2 -284 Q-2 -262 -24 -258 Z" fill={HAIR} />
      <path d={`M${shoulder} L${elbow} L${hand}`} />
      {held.map((h, i) => (
        <g key={i} transform={`translate(${hand[0]} ${hand[1] + 8}) scale(${0.85 * face} 0.85)`}>{(ITEMS[h] ?? ITEMS.box)(colors.accent)}</g>
      ))}
    </g>
  );
}

export function Camera({ x, y, drop, lit }) {
  const c = lit > 0.5 ? colors.accent : colors.accent2;
  return (
    <g>
      <path d={`M${x} ${y + 28} L${x - 150} ${y + drop} H${x + 150} Z`} fill={c} opacity={0.07 + lit * 0.13} />
      <path d={`M${x} ${y - 16} V${y}`} stroke={colors.muted} strokeWidth={6} />
      <rect x={x - 26} y={y} width={52} height={28} rx={5} fill={colors.panel} stroke={c} strokeWidth={5} />
      <circle cx={x} cy={y + 28} r={7} fill={c} />
    </g>
  );
}

export const SHELF = { x: 800, w: 330, rows: [330, 460, 590], floor: 690 };
export const GOODS = ["sandwich", "drink", "box"];
// Where an item sits: its row, and the slot the shopper takes from.
export const slotOf = (item, i = 0) => [SHELF.x + 42 + i * 62, SHELF.rows[Math.max(0, GOODS.indexOf(item))] - 6];

export function Shelves({ gone = {} }) {
  return (
    <g>
      <path d={`M${SHELF.x} ${SHELF.rows[0] - 100}V${SHELF.floor}M${SHELF.x + SHELF.w} ${SHELF.rows[0] - 100}V${SHELF.floor}`} stroke={colors.text} strokeWidth={7} strokeLinecap="round" />
      {SHELF.rows.map((y, r) => (
        <g key={y}>
          <path d={`M${SHELF.x} ${y}H${SHELF.x + SHELF.w}`} stroke={colors.text} strokeWidth={7} />
          {[0, 1, 2, 3, 4].map((i) => {
            const [x] = slotOf(GOODS[r], i);
            return <Item key={i} name={GOODS[r]} x={x} y={y - 6} color={colors.accent2} opacity={i === 0 ? 1 - (gone[GOODS[r]] ?? 0) : 0.8} />;
          })}
        </g>
      ))}
    </g>
  );
}

// A slip of paper with lines that land one at a time.
export function Slip({ x, y, w, title, lines, shown = 1, torn = false }) {
  const h = 104 + Math.max(2, lines.length) * 74 + 24;
  const teeth = Array.from({ length: 12 }, (_, i) => `l${w / 24} 16 l${w / 24} -16`).join(" ");
  return (
    <g opacity={Math.min(1, shown * 1.6)} transform={`translate(${x} ${y + (1 - shown) * 40})`}>
      <path d={torn ? `M${w} ${h} V0 H0 V${h} ${teeth} Z` : `M14 0 H${w - 14} Q${w} 0 ${w} 14 V${h - 14} Q${w} ${h} ${w - 14} ${h} H14 Q0 ${h} 0 ${h - 14} V14 Q0 0 14 0 Z`} fill={colors.paper} />
      <Words x={26} y={56} size={Math.min(36, (w - 52) / (title.length * 0.47))} color={colors.ink}>{title}</Words>
      <path d={`M26 76H${w - 26}`} stroke={colors.ink} strokeWidth={4} />
      {lines.map((l, i) => (
        <g key={i} opacity={l.shown} transform={`translate(${(1 - l.shown) * 24} ${104 + i * 74})`}>
          {l.item ? <g transform="translate(52 48) scale(0.72)">{(ITEMS[l.item] ?? ITEMS.box)(l.color ?? colors.accentOnPaper)}</g> : <circle cx={48} cy={30} r={13} fill={colors.accent} />}
          <Words x={92} y={42} size={Math.min(36, (w - 118) / (l.text.length * 0.47))} color={l.color ?? colors.ink}>{l.text}</Words>
          {l.struck > 0 && <path d={`M88 30H${mix(88, Math.min(w - 24, 96 + l.text.length * 17), l.struck)}`} stroke={RED} strokeWidth={6} strokeLinecap="round" />}
        </g>
      ))}
    </g>
  );
}

// A small storefront, its window lit until `dark` (0 to 1) switches it off.
export function Storefront({ x, y, scale = 1, dark = 0, sign = null, children }) {
  const light = 1 - dark;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} strokeLinejoin="round">
      <path d="M-60 0V-92H60V0Z" fill={colors.panel} stroke={dark > 0.5 ? colors.line : colors.text} strokeWidth={6} />
      <path d="M-48 -14V-62H10V-14Z" fill={colors.accent} opacity={0.12 + light * 0.75} />
      <path d="M22 0V-62H48V0" fill={colors.accent} fillOpacity={0.08 + light * 0.5} stroke={dark > 0.5 ? colors.line : colors.text} strokeWidth={5} />
      <path d="M-68 -92L-56 -122H56L68 -92Z" fill={dark > 0.5 ? colors.line : colors.accent2} opacity={dark > 0.5 ? 0.7 : 1} />
      {sign}
      {children}
    </g>
  );
}

// The way in: two posts and their arms, which drop as it opens.
export function Gate({ x, y, open = 0, scale = 1, opacity = 1, ghost = false }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} opacity={opacity}>
      {[-48, 48].map((dx) => (
        <g key={dx}>
          <rect x={dx - 22} y={-157} width={44} height={157} rx={9} fill={ghost ? "none" : colors.panel} stroke={open > 0.4 ? colors.accent : colors.accent2} strokeWidth={6} strokeDasharray={ghost ? "12 10" : undefined} />
          {!ghost && <path d={`M${dx - Math.sign(dx) * 22} -107 l${-Math.sign(dx) * 24 * (1 - open)} ${open * 60}`} stroke={colors.accent} strokeWidth={9} strokeLinecap="round" />}
        </g>
      ))}
    </g>
  );
}

// Someone at a desk, from behind.
export const Seated = ({ x, y, scale = 1, opacity = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`} opacity={opacity} stroke={colors.text} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" fill={colors.landHighlight}>
    <path d="M-24 -230V-200H24V-230Z" fill={SKIN} />
    <path d="M-120 0V-94Q-120 -190 0 -204Q120 -190 120 -94V0Z" />
    <circle cx={0} cy={-272} r={62} fill={HAIR} />
  </g>
);

export function Screen({ x, y, w, h, children }) {
  return (
    <g>
      <path d={`M${x + w / 2} ${y + h}v56m-90 0h180`} stroke={colors.text} strokeWidth={9} strokeLinecap="round" />
      <rect x={x} y={y} width={w} height={h} rx={20} fill={colors.panel} stroke={colors.text} strokeWidth={8} />
      <g transform={`translate(${x} ${y})`}>{children}</g>
    </g>
  );
}

// The machine learning model: a chip whose bars fill as it learns, 0 to 1.
export function Model({ x, y, w = 340, bars, title = "The model" }) {
  const h = 330;
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0.2, 0.4, 0.6, 0.8].map((k) => (
        <path key={k} d={`M${w * k} -26V0M${w * k} ${h}v26M-26 ${h * k}H0M${w} ${h * k}h26`} stroke={colors.accent2} strokeWidth={7} strokeLinecap="round" />
      ))}
      <rect width={w} height={h} rx={20} fill={colors.panel} stroke={colors.accent2} strokeWidth={8} />
      <Words x={w / 2} y={58} size={40} anchor="middle">{title}</Words>
      {bars.map((b, i) => (
        <g key={i} transform={`translate(34 ${110 + i * 70})`}>
          <g transform="translate(28 34) scale(0.62)">{(ITEMS[b.item] ?? ITEMS.box)(colors.accent2)}</g>
          <rect x={74} y={2} width={w - 142} height={28} rx={8} fill={colors.line} />
          <rect x={74} y={2} width={(w - 142) * b.level} height={28} rx={8} fill={colors.accent} />
        </g>
      ))}
    </g>
  );
}

// Words on an amber block, landing at `p` (0 to 1), a smaller line under it.
export function Block({ x, y, w = 420, text, by, p }) {
  if (!text || !(p > 0)) return null;
  const size = Math.min(52, (w - 40) / (String(text).length * 0.47));
  return (
    <g opacity={Math.min(1, p * 1.8)} transform={`translate(${x} ${y + (1 - p) * 30})`}>
      <rect x={-w / 2} y={-52} width={w} height={74} rx={8} fill={colors.accent} />
      <Words x={0} y={-15 + size * 0.36} size={size} color={colors.ink} anchor="middle">{text}</Words>
      {by && <Words x={0} y={68} size={Math.min(44, (w * 1.08) / (by.length * 0.47))} color={colors.text} anchor="middle">{by}</Words>}
    </g>
  );
}
