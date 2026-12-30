// Drawn scenes for deals and bankruptcies: leases and landlords, an auction, a
// company sold in parts, a big box split up, two companies sharing one store
// (drawing.jsx says how acts work). Each takes its fields (`g`), the seconds
// since it came up (`t`) and its steps, each with when it happens (`on`).
import { interpolate } from "remotion";
import { colors } from "../theme.js";
import { HAIR, Item, Person, SKIN, Storefront, Words, clamp, mix, ramp } from "./figures.jsx";
import { RED, random } from "./parts.jsx";

const when = (steps) => (name) => steps.find((s) => s.do === name)?.on;
// `d` seconds after `v`, or never when `v` never happens.
const at = (v, d = 0) => (v == null ? null : v + d);
const Floor = ({ x0 = 20, x1 = 1600, y = 690 }) => <path d={`M${x0} ${y}H${x1}`} stroke={colors.text} strokeWidth={7} strokeLinecap="round" />;
const Sketch = ({ x = 1600, y = 776, children = "Illustration, not to scale" }) => <Words x={x} y={y} size={32} color={colors.muted} anchor="end">{children}</Words>;
// The type size that fits `text` in `w`.
const fit = (text, w, max) => Math.min(max, w / (String(text).length * 0.5));
// A point along a curve from a through c to b.
const curve = (a, c, b, p) => [0, 1].map((k) => (1 - p) * (1 - p) * a[k] + 2 * (1 - p) * p * c[k] + p * p * b[k]);
const progress = (t, on, seconds) => (on == null ? 0 : clamp01((t - on) / seconds));
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const Coin = ({ x, y, r = 22, opacity = 1 }) => (
  <g transform={`translate(${x} ${y})`} opacity={opacity}>
    <circle r={r} fill={colors.accent} stroke={colors.ink} strokeWidth={4} />
    <Words x={0} y={r * 0.45} size={r * 1.25} color={colors.ink} anchor="middle">$</Words>
  </g>
);

// Coins flying from one point to another, `count` of them `every` seconds apart.
function Coins({ t, from, to, start, count = 3, every = 0.4, lift = 120, r = 20 }) {
  if (start == null) return null;
  const mid = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - lift];
  return (
    <g>
      {Array.from({ length: count }, (_, i) => {
        const p = progress(t, start + i * every, 0.65);
        if (p <= 0 || p >= 1) return null;
        const [x, y] = curve(from, mid, to, p);
        return <Coin key={i} x={x} y={y} r={r} />;
      })}
    </g>
  );
}

const Key = ({ x, y, s = 1, rot = 0, opacity = 1 }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} opacity={opacity} stroke={colors.accent} strokeWidth={7} fill="none" strokeLinecap="round">
    <circle cx={-24} cy={0} r={15} />
    <path d="M-9 0H36M24 0V13M33 0V11" />
  </g>
);

const Envelope = ({ x, y, s = 1, rot = 0, opacity = 1, text = "Rent" }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} opacity={opacity}>
    <rect x={-58} y={-38} width={116} height={76} rx={6} fill={colors.paper} stroke={colors.ink} strokeWidth={3} />
    <path d="M-58 -34L0 2L58 -34" fill="none" stroke={colors.inkMuted} strokeWidth={4} />
    <Words x={0} y={30} size={24} color={colors.accentOnPaper} anchor="middle">{text}</Words>
  </g>
);

// A sheet of paper: a title and ruled lines, or the lines it's given.
function Paper({ x, y, w, h, title, lines = 4, glow = 0, children }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {glow > 0 && <rect x={-14} y={-14} width={w + 28} height={h + 28} rx={20} fill="none" stroke={colors.accent} strokeWidth={9} opacity={glow} />}
      <rect width={w} height={h} rx={10} fill={colors.paper} />
      {title && <Words x={w / 2} y={56} size={fit(title, w - 40, 46)} color={colors.ink} anchor="middle">{title}</Words>}
      {title && <path d={`M24 78H${w - 24}`} stroke={colors.ink} strokeWidth={4} />}
      {Array.from({ length: lines }, (_, i) => <path key={i} d={`M24 ${112 + i * 32}H${w - 24 - (i % 2) * 40}`} stroke={colors.inkMuted} strokeWidth={5} strokeLinecap="round" />)}
      {children}
    </g>
  );
}

// A delivery truck, its wheels on (x, y), facing right.
const Truck = ({ x, y, s = 1, opacity = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity} strokeLinejoin="round">
    <rect x={-112} y={-110} width={152} height={88} rx={6} fill={colors.panel} stroke={colors.text} strokeWidth={6} />
    <path d="M40 -22V-84H80L106 -54V-22Z" fill={colors.accent2} stroke={colors.text} strokeWidth={6} />
    {[-72, 70].map((cx) => <circle key={cx} cx={cx} cy={-15} r={15} fill={colors.background} stroke={colors.text} strokeWidth={6} />)}
  </g>
);

// Head and shoulders, standing on (x, y), for a call's tiles and a banner.
const Bust = ({ x, y, s = 1, cap = false, opacity = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={opacity} stroke={colors.text} strokeWidth={6} strokeLinejoin="round">
    <path d="M-62 0Q-62 -62 0 -66Q62 -62 62 0Z" fill={colors.landHighlight} />
    <circle cx={0} cy={-98} r={30} fill={SKIN} />
    {cap ? (
      <g>
        <path d="M-48 -124L0 -142L48 -124L0 -106Z" fill={colors.ink} stroke={colors.ink} />
        <path d="M-26 -116V-104Q0 -96 26 -104V-116" fill={colors.ink} stroke={colors.ink} />
        <path d="M40 -126V-100" stroke={colors.accentOnPaper} strokeWidth={5} />
      </g>
    ) : (
      <path d="M-30 -92Q-36 -132 2 -133Q30 -131 30 -108Q10 -106 -4 -118Q-8 -96 -30 -92Z" fill={HAIR} />
    )}
  </g>
);

// Words struck through as they're said ("no severance").
function Struck({ x, y, text, on, t, size = 56 }) {
  const p = ramp(t, on, 0.2);
  const s = ramp(t, at(on, 0.2), 0.35);
  const w = String(text).length * size * 0.52;
  return (
    <g opacity={p}>
      <Words x={x} y={y} size={size} color={colors.text}>{text}</Words>
      <path d={`M${x - 8} ${y - size * 0.32}H${mix(x - 8, x + w + 8, s)}`} stroke={RED} strokeWidth={9} strokeLinecap="round" />
    </g>
  );
}

// A video call where the staff hear it's their last day: what they lose struck
// out, the badges falling off their tiles, then the tiles going dark.
// Steps: call, last, severance, benefits, dark. g: label (the speaker's tile, a
// microphone and never a face; "CEO").
function Call({ g, t, steps }) {
  const on = when(steps);
  const open = on("call") == null ? 1 : ramp(t, on("call"), 0.5);
  const last = ramp(t, on("last"), 0.35);
  const ben = on("benefits");
  const darkAt = on("dark") ?? at(ben, 1.4);
  const S = { x: 150, y: 40, w: 960, h: 540 };
  const pad = 18;
  const tw = (S.w - pad * 4) / 3;
  const th = (S.h - pad * 4) / 3;
  const talk = 0.5 + Math.sin(t * 9) * 0.5;
  return (
    <g>
      <path d={`M${S.x - 60} ${S.y + S.h + 10}H${S.x + S.w + 60}L${S.x + S.w + 120} ${S.y + S.h + 64}H${S.x - 120}Z`} fill={colors.panel} stroke={colors.text} strokeWidth={8} strokeLinejoin="round" />
      <g transform={`translate(0 ${S.y + S.h}) scale(1 ${Math.max(0.001, open)}) translate(0 ${-(S.y + S.h)})`}>
        <rect x={S.x} y={S.y} width={S.w} height={S.h} rx={18} fill={colors.background} stroke={colors.text} strokeWidth={8} />
        {Array.from({ length: 9 }, (_, i) => {
          const x = S.x + pad + (i % 3) * (tw + pad);
          const y = S.y + pad + Math.floor(i / 3) * (th + pad);
          const off = ramp(t, at(darkAt, [4, 0, 7, 2, 8, 5, 1, 6, 3][i] * 0.16), 0.3);
          const fall = ben == null ? 0 : Math.max(0, t - (ben + i * 0.07));
          const cx = x + tw / 2;
          return (
            <g key={i}>
              <clipPath id={`call-tile-${i}`}><rect x={x} y={y} width={tw} height={th} rx={10} /></clipPath>
              <rect x={x} y={y} width={tw} height={th} rx={10} fill={colors.land} stroke={i === 0 ? colors.accent : colors.line} strokeWidth={i === 0 ? 4 + talk * 4 * (1 - last) : 4} />
              <g clipPath={`url(#call-tile-${i})`}>
                {i === 0 ? (
                  <g transform={`translate(${cx} ${y + th / 2 + 6})`} stroke={colors.text} strokeWidth={6} fill="none" strokeLinecap="round">
                    <rect x={-17} y={-62} width={34} height={58} rx={17} fill={colors.landHighlight} />
                    <path d="M-32 -30Q-32 8 0 8Q32 8 32 -30M0 8V30M-20 30H20" />
                  </g>
                ) : (
                  <Bust x={cx} y={y + th + 2} s={0.82} />
                )}
              </g>
              {i === 0 && <Words x={x + 16} y={y + th - 14} size={30} color={colors.accent}>{g.label ?? "CEO"}</Words>}
              {i > 0 && (
                <g opacity={1 - clamp01(fall / 0.7)} transform={`translate(${x + tw - 70} ${y + th - 26 + 1300 * fall * fall}) rotate(${fall * (i % 2 ? 160 : -160)})`}>
                  <rect x={-58} y={-17} width={116} height={34} rx={8} fill={colors.accent2} />
                  <Words x={0} y={8} size={22} color={colors.ink} anchor="middle">Benefits</Words>
                </g>
              )}
              <rect x={x} y={y} width={tw} height={th} rx={10} fill="#05070C" opacity={off * 0.82} />
            </g>
          );
        })}
      </g>
      <g opacity={Math.min(1, last * 2)} transform={`translate(${S.x + S.w / 2} ${S.y + S.h / 2}) rotate(-4) scale(${interpolate(last, [0, 1], [1.6, 1], clamp)})`}>
        <rect x={-300} y={-82} width={600} height={150} rx={12} fill={colors.paper} />
        <Words x={0} y={36} size={112} color={colors.ink} anchor="middle">Last day</Words>
      </g>
      <Struck x={1220} y={260} text="Severance" on={on("severance")} t={t} />
      <Struck x={1220} y={400} text="Benefits" on={ben} t={t} />
    </g>
  );
}

// A store whose rent comes due every month whether anyone comes in: the debt
// shrinks, the stores stay, a rent envelope arrives each month, and a shopper walks
// past. Steps: debt, stores, rent, walk.
function Rent({ t, steps }) {
  const on = when(steps);
  const debt = ramp(t, on("debt"), 0.9);
  const kept = on("stores") == null ? 1 : ramp(t, on("stores"), 0.6);
  const rentOn = on("rent");
  const walkOn = on("walk");
  const n = mix(15, 5, debt);
  const flips = rentOn == null ? -1 : Math.floor((t - rentOn) / 0.7);
  const phase = rentOn == null || t < rentOn ? 1 : ((t - rentOn) / 0.7) % 1;
  const walk = progress(t, walkOn, 4.4);
  const wx = mix(-120, 1760, walk);
  return (
    <g>
      {Array.from({ length: 15 }, (_, i) => {
        const gone = clamp01(i + 1 - n);
        return <rect key={i} x={90} y={666 - i * 26 - gone * 60} width={200} height={22} rx={4} fill={colors.panel} stroke={colors.danger} strokeWidth={5} opacity={1 - gone} />;
      })}
      <Words x={190} y={640 - n * 26} size={48} color={colors.danger} anchor="middle">Debt</Words>
      {[[340, 470, 190], [1190, 440, 210], [1420, 480, 170]].map(([x, y, w], i) => (
        <g key={x} opacity={ramp(kept, i * 0.15, 0.5, (v) => v)} transform={`translate(0 ${(1 - kept) * 80})`}>
          <rect x={x} y={y} width={w} height={690 - y} fill={colors.panel} stroke={colors.text} strokeWidth={6} />
          <rect x={x + 20} y={y + 40} width={w - 40} height={(690 - y) * 0.45} fill={colors.accent} opacity={0.5} />
          <rect x={x - 6} y={y - 22} width={w + 12} height={22} fill={colors.accent2} />
        </g>
      ))}
      <rect x={560} y={330} width={560} height={360} fill={colors.panel} stroke={colors.text} strokeWidth={8} />
      <rect x={548} y={290} width={584} height={40} fill={colors.accent2} />
      {[590, 900].map((x) => <rect key={x} x={x} y={400} width={190} height={230} fill={colors.accent} opacity={0.6} />)}
      <rect x={800} y={470} width={80} height={220} fill={colors.accent} fillOpacity={0.3} stroke={colors.text} strokeWidth={6} />
      <g transform="translate(1280 70)">
        <rect width={240} height={210} rx={10} fill={colors.paper} />
        <rect width={240} height={50} rx={10} fill={colors.danger} />
        <Words x={120} y={36} size={32} color={colors.paper} anchor="middle">Rent due</Words>
        {Array.from({ length: 28 }, (_, i) => <rect key={i} x={20 + (i % 7) * 30} y={66 + Math.floor(i / 7) * 34} width={22} height={24} rx={3} fill={colors.inkMuted} opacity={0.35} />)}
        {flips >= 0 && phase < 0.4 && (
          <g transform={`scale(1 ${1 - phase / 0.4})`}>
            <rect width={240} height={210} rx={10} fill={colors.paper} stroke={colors.inkMuted} strokeWidth={3} />
            <rect width={240} height={50} rx={10} fill={colors.danger} />
          </g>
        )}
      </g>
      {Array.from({ length: Math.max(0, Math.min(7, flips + 1)) }, (_, k) => {
        const p = progress(t, rentOn + k * 0.7, 0.55);
        return <Envelope key={k} x={mix(1720, 830 + (k % 3) * 16 - 16, p)} y={656 - k * 16} s={0.85} rot={(k % 2 ? 4 : -5) * p} />;
      })}
      <Floor />
      {walk > 0 && walk < 1 && <Person x={wx} y={690} scale={0.92} stride={wx / 22} walking={1} bag={false} held={["balloon"]} />}
    </g>
  );
}

// The building with its sign, at its pile, as `Piles` and `Carry` draw it.
function Building({ x, y, s, lit = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x={-260} y={-360} width={520} height={360} fill={colors.panel} stroke={colors.text} strokeWidth={8} />
      <rect x={-272} y={-392} width={544} height={32} fill={colors.accent2} />
      {[-225, 45].map((wx) => <rect key={wx} x={wx} y={-290} width={180} height={220} fill={colors.accent} opacity={0.15 + lit * 0.45} />)}
      <rect x={-38} y={-220} width={76} height={220} fill={colors.accent} fillOpacity={0.25} stroke={colors.text} strokeWidth={6} />
    </g>
  );
}
const Sign = ({ x, y, s = 1, text, glow = 0 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    {glow > 0 && <rect x={-246} y={-64} width={492} height={128} rx={16} fill="none" stroke={colors.accent} strokeWidth={9} opacity={glow} />}
    <rect x={-230} y={-48} width={460} height={96} rx={10} fill={colors.paper} />
    <Words x={0} y={22} size={fit(text, 400, 66)} color={colors.ink} anchor="middle">{text}</Words>
  </g>
);
const Pile = ({ x, label, opacity = 1 }) => (
  <g opacity={opacity}>
    <path d={`M${x - 250} 652L${x - 214} 604H${x + 214}L${x + 250} 652Z`} fill={colors.land} stroke={colors.line} strokeWidth={6} strokeLinejoin="round" />
    <Words x={x} y={722} size={60} color={colors.accent} anchor="middle">{label}</Words>
  </g>
);

// A company sold in two piles: its sign lifts off, the building goes to one pile
// and the name to the other. Steps: piles, stores, name. g: sign (the plain words
// on it), left, right (the piles: "Stores", "Name").
function Piles({ g, t, steps }) {
  const on = when(steps);
  const lift = ramp(t, on("piles"), 0.6);
  const left = ramp(t, on("stores") ?? at(on("piles"), 0.8), 0.8);
  const right = ramp(t, on("name") ?? at(on("piles"), 1.6), 0.8);
  const bx = mix(810, 430, left);
  const bs = mix(1, 0.72, left);
  return (
    <g>
      <Pile x={430} label={g.left ?? "Stores"} opacity={lift} />
      <Pile x={1210} label={g.right ?? "Name"} opacity={lift} />
      <Building x={bx} y={mix(690, 604, left)} s={bs} />
      <Sign x={mix(810, 1210, right)} y={mix(mix(240, 120, lift), 552, right)} s={mix(1, 0.86, right)} text={g.sign ?? "The name"} />
    </g>
  );
}

// The company's other pile carried off with a business that goes with it, while
// the stores stay behind with their rent: carries on from `piles`.
// Steps: name, wholesale, stay, rent. g: sign, left, right, box (the business
// carried off with the name, "Amscan"), buyer (who carries them off, if said).
function Carry({ g, t, steps }) {
  const on = when(steps);
  const name = ramp(t, on("name"), 0.4);
  const boxOn = on("wholesale");
  const box = ramp(t, boxOn, 0.5);
  const stayOn = on("stay") ?? at(boxOn, 1.2);
  const off = ramp(t, stayOn, 1.1);
  const stay = ramp(t, at(stayOn, 0.5), 0.4);
  const rentOn = on("rent");
  const dx = off * 900;
  return (
    <g>
      <Pile x={430} label={g.left ?? "Stores"} />
      <Building x={430} y={604} s={0.72} />
      <Words x={430} y={250} size={54} color={colors.text} anchor="middle" opacity={stay}>Stayed behind</Words>
      {Array.from({ length: 6 }, (_, k) => {
        const p = progress(t, at(rentOn, k * 0.22), 0.4);
        return p > 0 && <Envelope key={k} x={740 + (k % 2) * 24} y={mix(300, 566 - k * 44, p)} s={1} rot={k % 2 ? 6 : -4} opacity={Math.min(1, p * 3)} />;
      })}
      <g transform={`translate(${dx} 0)`}>
        <Pile x={1210} label={g.right ?? "Name"} />
        <Sign x={mix(1210, 1105, box)} y={552} s={0.86} text={g.sign ?? "The name"} glow={name} />
        {box > 0 && (
          <g transform={`translate(1400 ${mix(200, 604, box)})`} opacity={Math.min(1, box * 3)}>
            <rect x={-80} y={-130} width={160} height={130} rx={6} fill={colors.panel} stroke={colors.accent} strokeWidth={7} />
            <path d="M-80 -90H80M-20 -130V-90M20 -130V-90" stroke={colors.accent} strokeWidth={5} />
            <Words x={0} y={-30} size={fit(g.box ?? "The business", 140, 34)} color={colors.text} anchor="middle">{g.box ?? "The business"}</Words>
          </g>
        )}
      </g>
      {g.buyer && off > 0 && (
        <g opacity={off}>
          <path d="M1250 200H1520M1490 176L1520 200L1490 224" stroke={colors.accent} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Words x={1580} y={150} size={fit(g.buyer, 420, 56)} color={colors.accent} anchor="end">{g.buyer}</Words>
        </g>
      )}
    </g>
  );
}

// A wall of leases at auction: paddles go up on some and they turn amber, the
// rest draw no bid, each count rolling up. Steps: bid, none. g: bid, none (the two
// counts), label (each card's word, "Lease").
function Auction({ g, t, steps }) {
  const on = when(steps);
  const bidOn = on("bid");
  const noneOn = on("none");
  const N = 64;
  const bid = Number(String(g.bid ?? "").replace(/[^\d.]/g, "")) || 0;
  const none = Number(String(g.none ?? "").replace(/[^\d.]/g, "")) || 0;
  const picked = Math.round(N * (bid + none ? bid / (bid + none) : 0.36));
  const rnd = random("auction");
  const rank = Array.from({ length: N }, (_, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  const order = new Map(rank.map((i, j) => [i, j]));
  const cw = 84;
  const ch = 112;
  const roll = (v, on, s) => Math.round(v * ramp(t, on, s)).toLocaleString("en-US");
  return (
    <g>
      <Words x={64} y={66} size={44} color={colors.muted} opacity={ramp(t, bidOn, 0.3)}>Bids came in</Words>
      {bid > 0 && <Words x={64} y={172} size={110} color={colors.accent} opacity={ramp(t, bidOn, 0.2)}>{roll(bid, bidOn, 1.2)}</Words>}
      <Words x={1556} y={66} size={44} color={colors.muted} anchor="end" opacity={ramp(t, noneOn, 0.3)}>Nobody bid</Words>
      {none > 0 && <Words x={1556} y={172} size={110} color={colors.text} anchor="end" opacity={ramp(t, noneOn, 0.2)}>{roll(none, noneOn, 1.2)}</Words>}
      {Array.from({ length: N }, (_, i) => {
        const x = 63 + (i % 16) * (cw + 10);
        const y = 210 + Math.floor(i / 16) * (ch + 14);
        const j = order.get(i);
        const won = j < picked;
        const q = won ? ramp(t, at(bidOn, (j / Math.max(1, picked)) * 1.1), 0.25) : 0;
        const grey = won ? 0 : ramp(t, at(noneOn, ((j - picked) / Math.max(1, N - picked)) * 0.8), 0.3);
        return (
          <g key={i} opacity={1 - grey * 0.62}>
            <rect x={x} y={y} width={cw} height={ch} rx={8} fill={colors.panel} stroke={q > 0.5 ? colors.accent : colors.line} strokeWidth={5} />
            <rect x={x} y={y} width={cw} height={ch} rx={8} fill={colors.accent} opacity={q * 0.85} />
            <path d={`M${x + 18} ${y + 62}V${y + 34}H${x + cw - 18}V${y + 62}M${x + 14} ${y + 34}L${x + 20} ${y + 22}H${x + cw - 20}L${x + cw - 14} ${y + 34}`} stroke={q > 0.5 ? colors.ink : colors.muted} strokeWidth={4} fill="none" strokeLinejoin="round" />
            <Words x={x + cw / 2} y={y + 96} size={20} color={q > 0.5 ? colors.ink : colors.muted} anchor="middle">{g.label ?? "Lease"}</Words>
            {q > 0 && (
              <g opacity={q} transform={`translate(${x + cw - 16} ${y + ch + 16 - q * 44})`}>
                <path d="M0 0V40" stroke={colors.text} strokeWidth={6} strokeLinecap="round" />
                <circle cx={0} cy={-6} r={16} fill={colors.accent} stroke={colors.ink} strokeWidth={4} />
              </g>
            )}
          </g>
        );
      })}
      <Sketch />
    </g>
  );
}

// A row of shops with a strip mall's units, each with a door and a window.
function Strip({ x, units = 5, w = 150, lit = 0.35, top = 400 }) {
  return (
    <g>
      <rect x={x - 10} y={top - 32} width={units * w + 20} height={32} fill={colors.accent2} />
      {Array.from({ length: units }, (_, i) => (
        <g key={i}>
          <rect x={x + i * w} y={top} width={w} height={690 - top} fill={colors.panel} stroke={colors.text} strokeWidth={6} />
          <rect x={x + i * w + 14} y={top + 40} width={w - 66} height={170} fill={colors.accent} opacity={lit} />
          <rect x={x + i * w + w - 42} y={top + 120} width={30} height={690 - top - 120} fill="none" stroke={colors.text} strokeWidth={5} />
        </g>
      ))}
    </g>
  );
}

// What a lease is: the landlord owns the building and holds its key; a tenant
// signs to pay a set rent, for a set number of years, for one exact space.
// Steps: own, sign, rent, years, space.
function Lease({ t, steps }) {
  const on = when(steps);
  const own = on("own") == null ? 1 : ramp(t, on("own"), 0.45);
  const sign = ramp(t, on("sign"), 0.7);
  const rentOn = on("rent");
  const rent = ramp(t, rentOn, 0.3);
  const years = ramp(t, on("years"), 1.0);
  const space = ramp(t, on("space"), 0.6);
  const P = { x: 1040, y: 40, w: 360, h: 420 };
  const line = (y, text, p, hot) => (
    <g opacity={Math.min(1, p * 2)}>
      <circle cx={34} cy={y - 10} r={10} fill={hot ? colors.accentOnPaper : colors.ink} />
      <Words x={56} y={y} size={30} color={hot ? colors.accentOnPaper : colors.ink}>{text}</Words>
    </g>
  );
  return (
    <g>
      <Strip x={50} />
      <path d={`M350 400H500V690H350Z`} fill="none" stroke={colors.accent} strokeWidth={10} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - space} />
      <Words x={425} y={330} size={46} color={colors.accent} anchor="middle" opacity={space}>One exact space</Words>
      <g opacity={own}>
        <Words x={50} y={70} size={46}>The landlord owns the building</Words>
        <Person x={930} y={690} scale={0.95} bag={false} reach={[990, 470, 1]} />
        <Key x={1002} y={470} s={1.1} rot={-20} />
        <Words x={930} y={370} size={34} color={colors.muted} anchor="middle">Landlord</Words>
      </g>
      <g transform={`translate(${P.x} ${P.y})`}>
        <rect width={P.w} height={P.h} rx={12} fill={colors.paper} />
        <Words x={P.w / 2} y={62} size={52} color={colors.ink} anchor="middle">Lease</Words>
        <path d={`M24 84H${P.w - 24}`} stroke={colors.ink} strokeWidth={4} />
        {line(150, "Set rent", rent, false)}
        {line(222, "Set number of years", years, false)}
        <g opacity={Math.min(1, years * 3)}>
          <rect x={56} y={240} width={270} height={20} rx={6} fill={colors.inkMuted} opacity={0.3} />
          <rect x={56} y={240} width={270 * years} height={20} rx={6} fill={colors.accentOnPaper} />
          {Array.from({ length: 13 }, (_, i) => <path key={i} d={`M${56 + i * 22.5} 236V264`} stroke={colors.paper} strokeWidth={3} />)}
        </g>
        {line(316, "One exact space", space, space > 0.5)}
        <path d="M150 384H330" stroke={colors.ink} strokeWidth={4} />
        <path d="M156 376q14 -26 26 0t24 -4q12 -22 24 2t22 -6q12 -16 22 4t20 -2" fill="none" stroke={colors.ink} strokeWidth={5} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - sign} />
      </g>
      <Person x={1480} y={690} scale={0.95} face={-1} bag={false} reach={[1372, 412, ramp(t, at(on("sign"), -0.25), 0.25) - ramp(t, at(on("sign"), 0.8), 0.3)]} />
      <Words x={1480} y={370} size={34} color={colors.muted} anchor="middle">Tenant</Words>
      <Coins t={t} from={[1450, 480]} to={[960, 480]} start={rentOn} count={4} every={0.5} lift={-80} r={28} />
    </g>
  );
}

// A lease's two ways out of a bankruptcy: sold, a buyer steps into the same space
// and pays the estate and then the landlord; or rejected, the key goes back and
// the space goes dark. Steps: fork, keep, reject, estate, landlord.
// g: left, right (the two ways: "Designation rights", "Reject the lease").
function Fork({ g, t, steps }) {
  const on = when(steps);
  const fork = on("fork") == null ? 1 : ramp(t, on("fork"), 0.6);
  const keepOn = on("keep");
  const keep = ramp(t, keepOn, 0.9);
  const rejectOn = on("reject");
  const key = ramp(t, rejectOn, 0.8);
  const dark = ramp(t, at(rejectOn, 0.5), 0.6);
  const copy = progress(t, keepOn, 0.8);
  const buyerX = mix(690, 830, keep);
  return (
    <g>
      <Paper x={60} y={270} w={220} h={260} title="Lease" lines={4} />
      {["M280 400C360 400 360 200 440 200", "M280 400C360 400 360 620 440 620"].map((d) => (
        <path key={d} d={d} stroke={colors.text} strokeWidth={7} fill="none" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - fork} />
      ))}
      <Words x={460} y={110} size={46} color={colors.accent} opacity={ramp(t, keepOn, 0.3)}>{g.left ?? "Sell the lease"}</Words>
      <Words x={460} y={560} size={46} color={colors.text} opacity={ramp(t, rejectOn, 0.3)}>{g.right ?? "Reject the lease"}</Words>
      <g opacity={ramp(t, on("estate") ?? keepOn, 0.3)}>
        <path d="M528 290Q514 360 548 360H612Q646 360 632 290Z" fill={colors.panel} stroke={colors.text} strokeWidth={6} strokeLinejoin="round" />
        <ellipse cx={580} cy={290} rx={56} ry={12} fill={colors.land} stroke={colors.text} strokeWidth={6} />
        <Words x={580} y={404} size={34} color={colors.text} anchor="middle">Estate</Words>
      </g>
      <Storefront x={930} y={360} scale={1.5} />
      {keep > 0 && <Person x={buyerX} y={360} scale={0.68} stride={buyerX / 18} walking={keep < 1 ? 1 : 0} bag={false} />}
      {copy > 0 && copy < 1 && (() => {
        const [x, y] = curve([170, 330], [500, 120], [buyerX + 30, 250], copy);
        return <rect x={x - 22} y={y - 28} width={44} height={56} rx={4} fill={colors.paper} />;
      })()}
      {copy >= 1 && <rect x={buyerX + 14} y={224} width={36} height={46} rx={4} fill={colors.paper} />}
      <g opacity={Math.max(ramp(t, keepOn, 0.3), ramp(t, rejectOn, 0.3))}>
        <Person x={1220} y={360} scale={0.68} face={-1} bag={false} />
        <Words x={1220} y={130} size={30} color={colors.muted} anchor="middle">Landlord</Words>
      </g>
      <Coins t={t} from={[buyerX + 10, 250]} to={[580, 300]} start={on("estate")} count={3} every={0.3} lift={70} />
      <Coins t={t} from={[buyerX + 10, 250]} to={[1196, 250]} start={on("landlord")} count={4} every={0.45} lift={70} />
      <Storefront x={930} y={740} scale={1.5} dark={dark} />
      <g opacity={ramp(t, rejectOn, 0.3)}>
        <Person x={1220} y={740} scale={0.68} face={-1} bag={false} reach={[1170, 640, ramp(t, at(rejectOn, 0.4), 0.3)]} />
        <Words x={1220} y={510} size={30} color={colors.muted} anchor="middle">Landlord</Words>
      </g>
      {key > 0 && (() => {
        const [x, y] = curve([960, 690], [1060, 520], [1176, 640], key);
        return <Key x={x} y={y} s={1} rot={mix(0, -30, key)} />;
      })()}
    </g>
  );
}

// A space too big for most tenants: a few look in at the door, read the terms
// on the wall, and walk away one by one. Steps: size, terms, away.
function Room({ t, steps }) {
  const on = when(steps);
  const sizeOn = on("size");
  const size = sizeOn == null ? 1 : ramp(t, sizeOn, 0.5);
  const termsOn = on("terms") ?? at(sizeOn, 1.2);
  const terms = ramp(t, termsOn, 0.4);
  const awayOn = on("away") ?? at(termsOn, 1.0);
  const arrive = ramp(t, Math.max(0, (sizeOn ?? 0.6) - 1.0), 1.0);
  return (
    <g>
      <path d="M300 520V110H1520V690" fill="none" stroke={colors.text} strokeWidth={10} strokeLinejoin="round" />
      <rect x={305} y={115} width={1210} height={575} fill={colors.accent} opacity={0.04 + size * 0.1} />
      <g opacity={size}>
        <path d="M350 170H1470M380 148L350 170L380 192M1440 148L1470 170L1440 192" stroke={colors.accent} strokeWidth={6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <Paper x={1250} y={250} w={190} h={230} title="Lease" lines={3} glow={terms} />
      <Floor />
      {[0, 1, 2].map((k) => {
        const leave = progress(t, at(awayOn, k * 0.45), 1.5);
        const home = [340, 260, 180][k];
        const x = leave > 0 ? mix(home, -160, leave) : mix(-120 - k * 90, home, arrive);
        const moving = (arrive > 0 && arrive < 1) || (leave > 0 && leave < 1);
        return (
          <g key={k}>
            <Person x={x} y={690} scale={0.5} face={leave > 0 ? -1 : 1} stride={x / 14} walking={moving ? 1 : 0} bag={false} />
            {terms > 0 && leave === 0 && <Words x={x + 6} y={510} size={48} color={colors.accent} anchor="middle" opacity={terms}>?</Words>}
            {terms > 0 && leave === 0 && <path d={`M${x + 20} 556L1240 ${360 + k * 20}`} stroke={colors.accent} strokeWidth={3} strokeDasharray="8 12" opacity={terms * 0.6} />}
          </g>
        );
      })}
    </g>
  );
}

// A store handed back: the key drops into the landlord's hand, a FOR LEASE sign
// goes up in the dark window, and the landlord waits for the next tenant.
// Steps: back, sign. g: label (over it, "Back to the landlord"), note (under it,
// "Finding the next tenant").
function Landlord({ g, t, steps }) {
  const on = when(steps);
  const backOn = on("back");
  const fall = ramp(t, backOn, 0.55);
  const signOn = on("sign");
  const sign = ramp(t, signOn, 0.4);
  const spin = signOn == null || t < signOn ? 0 : (t - signOn) * 300;
  return (
    <g>
      <rect x={260} y={300} width={740} height={390} fill={colors.panel} stroke={colors.line} strokeWidth={8} />
      <rect x={248} y={262} width={764} height={38} fill={colors.line} />
      <rect x={320} y={390} width={380} height={250} fill="#05070C" opacity={0.6} stroke={colors.line} strokeWidth={5} />
      <rect x={790} y={460} width={100} height={230} fill="#05070C" opacity={0.6} stroke={colors.line} strokeWidth={5} />
      <Person x={1230} y={690} scale={1.05} face={-1} bag={false} reach={[1170, 510, ramp(t, at(backOn, -0.3), 0.3)]} />
      {backOn != null && <Key x={1176} y={mix(-60, 512, fall)} s={1.2} rot={mix(-160, -20, fall)} />}
      <Words x={60} y={90} size={56} color={colors.accent} opacity={ramp(t, backOn, 0.3)}>{g.label ?? "Back to the landlord"}</Words>
      {sign > 0 && (
        <g transform={`translate(510 515) scale(${interpolate(sign, [0, 0.7, 1], [0.4, 1.08, 1], clamp)})`}>
          <rect x={-150} y={-66} width={300} height={132} rx={10} fill={colors.paper} />
          <Words x={0} y={-8} size={52} color={colors.ink} anchor="middle">For</Words>
          <Words x={0} y={46} size={52} color={colors.ink} anchor="middle">lease</Words>
        </g>
      )}
      <g opacity={sign} transform="translate(1360 250)">
        <circle r={46} fill={colors.panel} stroke={colors.text} strokeWidth={6} />
        <path d={`M0 0L${Math.sin((spin * Math.PI) / 180) * 32} ${-Math.cos((spin * Math.PI) / 180) * 32}`} stroke={colors.accent} strokeWidth={6} strokeLinecap="round" />
        <path d={`M0 0L${Math.sin((spin * Math.PI) / 2160) * 20} ${-Math.cos((spin * Math.PI) / 2160) * 20}`} stroke={colors.text} strokeWidth={6} strokeLinecap="round" />
      </g>
      <Words x={60} y={160} size={46} color={colors.text} opacity={sign}>{g.note ?? "Finding the next tenant"}</Words>
    </g>
  );
}

// One big empty store cut into three: two walls go up, two of the spaces get
// tenants on the way and light up, the third stays dark. Steps: cut, tenants, empty.
// g: label (the two lit spaces' signs, "Coming soon").
function Split({ g, t, steps }) {
  const on = when(steps);
  const cut = ramp(t, on("cut"), 0.8);
  const ten = ramp(t, on("tenants"), 0.5);
  const empty = ramp(t, on("empty"), 0.4);
  const gap = mix(0, 80, cut);
  return (
    <g>
      <rect x={210} y={220} width={1200} height={470} fill={colors.panel} stroke={colors.text} strokeWidth={8} />
      <rect x={196} y={186} width={1228} height={34} fill={colors.line} />
      {[0, 1, 2].map((i) => {
        const x0 = 210 + i * 400 + (i === 0 ? 40 : gap / 2);
        const x1 = 210 + (i + 1) * 400 - (i === 2 ? 40 : gap / 2);
        const lit = i < 2 ? ten : 0;
        return (
          <g key={i}>
            <rect x={x0} y={340} width={x1 - x0} height={240} fill="#05070C" opacity={0.5 * (1 - lit)} />
            <rect x={x0} y={340} width={x1 - x0} height={240} fill={colors.accent} opacity={lit * 0.6} />
            {i < 2 && ten > 0 && (
              <g transform={`translate(${210 + i * 400 + 200} 282) scale(${interpolate(ten, [0, 0.7, 1], [0.4, 1.08, 1], clamp)})`}>
                <rect x={-150} y={-34} width={300} height={68} rx={8} fill={colors.paper} />
                <Words x={0} y={14} size={fit(g.label ?? "Coming soon", 270, 40)} color={colors.ink} anchor="middle">{g.label ?? "Coming soon"}</Words>
              </g>
            )}
            {i === 2 && <Words x={1210} y={480} size={52} color={colors.muted} anchor="middle" opacity={empty}>Still empty</Words>}
          </g>
        );
      })}
      {[610, 1010].map((x) => <path key={x} d={`M${x} 186V690`} stroke={colors.text} strokeWidth={12} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - cut} />)}
      <Words x={810} y={130} size={58} anchor="middle" opacity={cut}>Three smaller spaces</Words>
      <Floor />
    </g>
  );
}

// A wholesaler's warehouse ships to its own stores and to other shops around the
// world. Steps: load, stock, world. g: name (the warehouse's, "Amscan"), store (its
// own stores' name), label (over the world, "Other retailers").
function Wholesale({ g, t, steps }) {
  const on = when(steps);
  const loadOn = on("load");
  const load = loadOn == null ? 1 : 0;
  const stock = ramp(t, on("stock"), 1.0);
  const worldOn = on("world");
  const world = ramp(t, worldOn, 0.5);
  const shops = [[1220, 320], [1450, 290], [1335, 440], [1205, 560], [1470, 545]];
  return (
    <g>
      <path d="M60 690V360L60 300L155 360L155 300L250 360L250 300L345 360L345 300L440 360V690Z" fill={colors.panel} stroke={colors.text} strokeWidth={8} strokeLinejoin="round" />
      <rect x={110} y={390} width={280} height={66} rx={8} fill={colors.paper} />
      <Words x={250} y={436} size={fit(g.name ?? "The warehouse", 250, 48)} color={colors.ink} anchor="middle">{g.name ?? "The warehouse"}</Words>
      <rect x={180} y={520} width={140} height={170} fill={colors.land} stroke={colors.text} strokeWidth={6} />
      {Array.from({ length: 6 }, (_, k) => {
        const p = load || ramp(t, at(loadOn, k * 0.14), 0.3);
        return <Item key={k} name="box" x={480 + (k % 3) * 52} y={690 - Math.floor(k / 3) * 46 - (1 - p) * 60} scale={0.95} color={colors.accent} opacity={p} />;
      })}
      <Storefront x={880} y={690} scale={1.5} />
      <Words x={880} y={488} size={fit(g.store ?? "Its stores", 300, 44)} anchor="middle" color={colors.text}>{g.store ?? "Its stores"}</Words>
      {stock > 0 && <Truck x={mix(560, 700, stock)} y={690} s={0.72} opacity={Math.min(1, stock * 4)} />}
      <g opacity={world}>
        <circle cx={1340} cy={430} r={240} fill="none" stroke={colors.line} strokeWidth={6} />
        <ellipse cx={1340} cy={430} rx={110} ry={240} fill="none" stroke={colors.line} strokeWidth={4} />
        <path d="M1110 360H1570M1110 500H1570" stroke={colors.line} strokeWidth={4} />
        <Words x={1340} y={150} size={fit(g.label ?? "Other retailers", 440, 50)} anchor="middle">{g.label ?? "Other retailers"}</Words>
      </g>
      {shops.map(([x, y], i) => {
        const p = progress(t, at(worldOn, 0.3 + i * 0.18), 1.1);
        const there = ramp(t, at(worldOn, 1.4 + i * 0.18), 0.3);
        const from = [600, 600];
        const mid = [(from[0] + x) / 2, Math.min(from[1], y) - 180];
        const [tx, ty] = curve(from, mid, [x, y - 10], p);
        return (
          <g key={i} opacity={world}>
            <Storefront x={x} y={y} scale={0.55} dark={1 - there} />
            {p > 0 && p < 1 && <Truck x={tx} y={ty} s={0.32} />}
          </g>
        );
      })}
      <Floor x1={1060} />
    </g>
  );
}

// A party's things gathered from the shelves while a printer rolls out its banner:
// the printer is what the store already had. Steps: balloons, plates, banner, printer.
// g: label (under the printer, "The printer").
function Party({ g, t, steps }) {
  const on = when(steps);
  const take = (name, from, to) => {
    const s = on(name);
    const reach = ramp(t, at(s, -0.1), 0.35) - ramp(t, at(s, 0.5), 0.35);
    const move = ramp(t, at(s, 0.35), 0.5);
    return { reach, move, pos: [mix(from[0], to[0], move), mix(from[1], to[1], move)], from };
  };
  const b = take("balloons", [470, 420], [700, 664]);
  const p = take("plates", [470, 570], [740, 676]);
  const reach = b.reach > 0 ? [b.from[0] + 20, b.from[1] - 20, b.reach] : p.reach > 0 ? [p.from[0] + 20, p.from[1] - 16, p.reach] : null;
  const banner = ramp(t, on("banner"), 1.2);
  const glow = ramp(t, on("printer"), 0.4);
  return (
    <g>
      <path d="M120 240V690M540 240V690" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
      {[420, 570].map((y) => <path key={y} d={`M120 ${y}H540`} stroke={colors.text} strokeWidth={8} />)}
      {[200, 335, 470].map((x, i) => <Item key={x} name="balloon" x={x} y={420} scale={1.05} color={colors.accent2} opacity={i === 2 && b.move > 0 ? 0 : 1} />)}
      {[170, 270, 370, 470].map((x, i) => <Item key={x} name="plates" x={x} y={570} scale={1.15} color={colors.accent2} opacity={i === 3 && p.move > 0 ? 0 : 1} />)}
      {b.move > 0 && <Item name="balloon" x={b.pos[0]} y={b.pos[1]} scale={1.05} color={colors.accent} />}
      {p.move > 0 && <Item name="plates" x={p.pos[0]} y={p.pos[1]} scale={1.05} color={colors.accent} />}
      <path d="M650 630H790L776 690H664Z" fill={colors.panel} stroke={colors.text} strokeWidth={6} strokeLinejoin="round" />
      <Person x={592} y={690} scale={1} face={-1} bag={false} reach={reach} />
      <clipPath id="party-banner"><rect x={1000} y={0} width={460} height={480} /></clipPath>
      <g clipPath="url(#party-banner)">
        <g transform={`translate(0 ${(1 - banner) * 420})`}>
          <rect x={1060} y={60} width={340} height={420} fill={colors.paper} />
          <Bust x={1230} y={330} s={1.3} cap />
          <path d="M1110 380H1350M1140 420H1320" stroke={colors.accentOnPaper} strokeWidth={10} strokeLinecap="round" />
        </g>
      </g>
      {glow > 0 && <rect x={998} y={458} width={464} height={244} rx={22} fill="none" stroke={colors.accent} strokeWidth={10} opacity={glow * (0.7 + Math.sin(t * 5) * 0.3)} />}
      <rect x={1020} y={480} width={420} height={210} rx={14} fill={colors.panel} stroke={glow > 0.5 ? colors.accent : colors.text} strokeWidth={8} />
      <path d="M1050 480H1410" stroke={colors.background} strokeWidth={14} />
      <rect x={1340} y={520} width={60} height={24} rx={6} fill={colors.accent} opacity={0.4 + glow * 0.6} />
      <Floor />
      <Words x={1230} y={752} size={48} color={colors.accent} anchor="middle" opacity={glow}>{g.label ?? "The printer"}</Words>
    </g>
  );
}

// Two companies, one store: from one side the name and the products, from the
// other the building, the floor and the website; they meet as one shelf, and a
// coin hangs between them, not saying who pays whom. Steps: name, products,
// building, floor, website, pays. g: left, right (the two companies), sign (the
// name on the store, the left company's by default).
function Bring({ g, t, steps }) {
  const on = when(steps);
  const name = ramp(t, on("name"), 0.6);
  const prodOn = on("products");
  const build = ramp(t, on("building"), 0.6);
  const floor = ramp(t, on("floor"), 0.4);
  const web = ramp(t, on("website"), 0.6);
  const pays = ramp(t, on("pays"), 0.4);
  const left = g.left ?? "One company";
  const right = g.right ?? "The other";
  const goods = ["box", "balloon", "plates", "box", "plates", "box"];
  const label = (x, y, text, p, anchor) => <Words x={x} y={y} size={46} color={colors.text} anchor={anchor} opacity={p}>{text}</Words>;
  return (
    <g>
      <Words x={40} y={84} size={fit(left, 480, 62)} color={colors.accent}>{left}</Words>
      <Words x={1580} y={84} size={fit(right, 480, 62)} color={colors.accent2} anchor="end">{right}</Words>
      {label(40, 290, "The name", name, "start")}
      {label(40, 370, "The products", ramp(t, prodOn, 0.4), "start")}
      {label(1580, 290, "The building", build, "end")}
      {label(1580, 370, "The floor space", floor, "end")}
      {label(1580, 450, "The website", web, "end")}
      <rect x={560} y={230} width={500} height={460} fill="none" stroke={colors.line} strokeWidth={5} strokeDasharray="14 12" />
      <g transform={`translate(${(1 - build) * 900} 0)`} opacity={build > 0 ? 1 : 0}>
        <rect x={560} y={230} width={500} height={460} fill={colors.panel} stroke={colors.text} strokeWidth={8} />
        <rect x={548} y={200} width={524} height={30} fill={colors.accent2} />
      </g>
      <rect x={566} y={640} width={488} height={46} fill={colors.accent} opacity={floor * 0.45} />
      <path d="M600 560H1020" stroke={colors.text} strokeWidth={7} opacity={Math.max(build, ramp(t, prodOn, 0.3))} />
      {goods.map((item, i) => {
        const q = ramp(t, at(prodOn, i * 0.1), 0.6);
        return q > 0 && <Item key={i} name={item} x={630 + i * 70 - (1 - q) * 1100} y={556} scale={item === "balloon" ? 1.1 : 1.45} color={colors.accent} />;
      })}
      <g transform={`translate(${(name - 1) * 900} 0)`} opacity={name > 0 ? 1 : 0}>
        <rect x={610} y={120} width={400} height={76} rx={10} fill={colors.paper} />
        <Words x={810} y={174} size={fit(g.sign ?? left, 360, 52)} color={colors.ink} anchor="middle">{g.sign ?? left}</Words>
      </g>
      <g transform={`translate(${(1 - web) * 700} 0)`} opacity={web > 0 ? 1 : 0}>
        <rect x={1170} y={520} width={230} height={140} rx={10} fill={colors.panel} stroke={colors.text} strokeWidth={6} />
        {[0, 1, 2].map((r) => <path key={r} d={`M1196 ${556 + r * 36}H1374`} stroke={colors.accent2} strokeWidth={14} strokeDasharray="34 12" opacity={0.6} />)}
        <path d="M1140 660H1430L1450 690H1120Z" fill={colors.panel} stroke={colors.text} strokeWidth={6} strokeLinejoin="round" />
      </g>
      {pays > 0 && (
        <g opacity={pays} transform={`translate(810 ${350 + Math.sin(t * 3) * 6})`}>
          <Words x={0} y={-50} size={90} color={colors.accent} anchor="middle">?</Words>
          <Coin x={0} y={30} r={36} />
        </g>
      )}
      <Floor />
    </g>
  );
}

export const DEALS = { call: Call, rent: Rent, piles: Piles, carry: Carry, auction: Auction, lease: Lease, fork: Fork, room: Room, landlord: Landlord, split: Split, wholesale: Wholesale, party: Party, bring: Bring };
