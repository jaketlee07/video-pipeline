// Drawn scenes for an opening: what a system claims, what's disputed, and what using
// it is like. They work like the ones in drawing-acts.jsx.
import { interpolate } from "remotion";
import { colors } from "../theme.js";
import { Camera, Gate, ITEMS, Item, Person, Screen, Seated, Storefront, Words, clamp, mix, ramp } from "./figures.jsx";

const when = (steps) => (name) => steps.find((s) => s.do === name)?.on;
const Floor = ({ x0 = 20, x1 = 1600, y = 690 }) => <path d={`M${x0} ${y}H${x1}`} stroke={colors.text} strokeWidth={7} strokeLinecap="round" />;
const Small = ({ children, x = 1600, y = 770, anchor = "end" }) => <Words x={x} y={y} size={32} color={colors.muted} anchor={anchor}>{children}</Words>;
const fitted = (text, size, w) => Math.min(size, w / (String(text ?? "").length * 0.47));

// `count` small squares, 40 to a row, filling row by row.
function Squares({ count, x, y, p, color }) {
  const rows = Math.ceil(count / 40);
  return Array.from({ length: rows }, (_, r) => {
    const n = Math.min(40, count - r * 40);
    const d = Array.from({ length: n }, (_, c) => `M${x + c * 17} ${y + r * 17}h11v11h-11z`).join("");
    return <path key={r} d={d} fill={color} opacity={Math.max(0, Math.min(1, p * rows - r))} />;
  });
}

function Stamp({ x, y, text, p, size = 118 }) {
  if (!(p > 0)) return null;
  const w = text.length * size * 0.5 + 70;
  return (
    <g opacity={Math.min(1, p * 2)} transform={`translate(${x} ${y}) rotate(-7) scale(${interpolate(p, [0, 1], [1.7, 1], clamp)})`}>
      <rect x={-w / 2} y={-size * 0.72} width={w} height={size * 1.36} rx={12} fill={colors.background} stroke={colors.danger} strokeWidth={12} />
      <Words x={0} y={size * 0.36} size={size} color={colors.danger} anchor="middle">{text}</Words>
    </g>
  );
}

// Two counts set side by side, one square each, then the answer to them.
// Steps: sales (the left count), reviews (the right), dispute (a stamp lands on the
// right one), live (a live screen with nobody in front of it).
// g: left, right: { count, text }, source, answer.
function Tally({ g, t, steps }) {
  const on = when(steps);
  // The left count fills until the right one is named.
  const left = ramp(t, on("sales"), on("reviews") == null ? 0.8 : Math.min(2.6, Math.max(0.8, on("reviews") - on("sales") - 0.4)));
  const right = ramp(t, on("reviews"), 0.8);
  const live = ramp(t, on("live") == null ? null : on("live") - 0.3, 0.5);
  const stamp = ramp(t, on("dispute"), 0.22);
  const x = mix(900, 20, live);
  return (
    <g>
      <g opacity={1 - live}>
        <Words x={20} y={90} size={96} opacity={Math.min(1, left * 3)}>{g.left?.text}</Words>
        <Squares count={g.left?.count ?? 0} x={20} y={140} p={left} color={colors.accent2} />
      </g>
      <Words x={x} y={90} size={fitted(g.right?.text, 96, 700)} color={colors.accent} opacity={Math.min(1, right * 3)}>{g.right?.text}</Words>
      <Squares count={g.right?.count ?? 0} x={x} y={140} p={right} color={colors.accent} />
      {g.source && <Words x={20} y={640} size={44} color={colors.text}>{g.source}</Words>}
      <Stamp x={x + 340} y={300} text="Disputed" p={stamp} />
      {live > 0 && (
        <g opacity={live}>
          <Screen x={870} y={20} w={700} h={400}>
            <Camera x={120} y={40} drop={330} lit={0.3} />
            <Person x={330} y={375} scale={1} />
            <Gate x={520} y={376} scale={0.9} />
            <rect x={556} y={24} width={120} height={50} rx={6} fill={colors.danger} />
            <Words x={616} y={62} size={38} anchor="middle">Live</Words>
          </Screen>
          <path d="M860 690H1580" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
          {/* An empty chair, from behind. */}
          <g fill="none" stroke={colors.accent2} strokeWidth={9} strokeDasharray="18 13" strokeLinejoin="round">
            <rect x={1130} y={500} width={180} height={150} rx={26} />
            <path d="M1220 650V690" />
          </g>
          {g.answer && <Words x={1220} y={762} size={fitted(g.answer, 46, 740)} color={colors.accent} anchor="middle">{g.answer}</Words>}
        </g>
      )}
    </g>
  );
}

// The people behind the cameras on one side, the shut stores on the other, and
// whether one did the other. Steps: people, sank.
function Blame({ t, steps }) {
  const on = when(steps);
  const a = ramp(t, on("people"), 0.4);
  const b = ramp(t, on("sank"), 0.5);
  return (
    <g>
      <g opacity={0.25 + a * 0.75}>
        {[150, 370, 590].map((x) => (
          <g key={x}>
            <Camera x={x} y={70} drop={220} lit={a} />
            <rect x={x - 88} y={250} width={176} height={120} rx={10} fill={colors.panel} stroke={colors.text} strokeWidth={6} />
            <path d={`M${x - 12} 288v44l36 -22Z`} fill={colors.accent} />
            <Seated x={x} y={690} scale={0.78} />
          </g>
        ))}
        <Floor x0={20} x1={720} />
      </g>
      <path d="M770 430H910m-34 -32l36 32l-36 32" stroke={colors.accent} strokeWidth={12} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <g transform={`translate(840 290) scale(${0.9 + Math.sin(t * 5) * 0.05})`}>
        <circle r={76} fill={colors.accent} />
        <Words x={0} y={42} size={120} color={colors.ink} anchor="middle">?</Words>
      </g>
      {[1080, 1290, 1500].map((x, i) => <Storefront key={x} x={x} y={688} scale={1.6} dark={ramp(t, on("sank") == null ? null : on("sank") - 0.2 + i * 0.15, 0.3)} />)}
      <Floor x0={970} x1={1600} />
      <Stamp x={1290} y={330} text="Closed" p={b} size={92} />
    </g>
  );
}

// A small shop at the foot of an office tower. Steps: shop, tower.
// g: label (the tower), sign (the shop).
function Tower({ g, t, steps }) {
  const on = when(steps);
  const up = ramp(t, 0, 0.8);
  const shop = ramp(t, on("shop"), 0.4);
  const name = ramp(t, on("tower"), 0.35);
  const top = mix(690, -30, up);
  return (
    <g>
      <clipPath id="tower"><rect x={360} y={top} width={520} height={690 - top} /></clipPath>
      <g clipPath="url(#tower)">
        <rect x={380} y={-20} width={480} height={710} fill={colors.panel} stroke={colors.text} strokeWidth={8} />
        {Array.from({ length: 8 }, (_, r) => <path key={r} d={`M410 ${24 + r * 62}H830`} stroke={colors.accent2} strokeWidth={30} strokeDasharray="44 18" opacity={0.35} />)}
      </g>
      {[90, 1080, 1340].map((x, i) => <rect key={x} x={x} y={[380, 330, 440][i]} width={210} height={[310, 360, 250][i]} fill="none" stroke={colors.line} strokeWidth={6} />)}
      <Floor />
      <g opacity={shop}><Storefront x={620} y={688} scale={1.55} sign={<Words x={0} y={-101} size={19} color={colors.ink} anchor="middle">{g.sign ?? "The store"}</Words>} /></g>
      <g opacity={shop}>
        <path d="M745 610H930" stroke={colors.accent} strokeWidth={6} />
        <Words x={950} y={628} size={58} color={colors.accent}>{g.sign ?? "The store"}</Words>
      </g>
      <g opacity={name}>
        <path d="M870 110H930" stroke={colors.text} strokeWidth={6} />
        <Words x={950} y={128} size={58}>{g.label ?? "The tower"}</Words>
      </g>
      <Small>Illustration, not to scale</Small>
    </g>
  );
}

// A shelf up close: cameras over it, sensors in it. Steps: cameras, sensors.
function Sense({ t, steps }) {
  const on = when(steps);
  const cam = ramp(t, on("cameras"), 0.4);
  const sen = ramp(t, on("sensors"), 0.4);
  const pulse = 0.55 + Math.sin(t * 6) * 0.45;
  return (
    <g>
      {[230, 610, 990].map((x) => <g key={x} opacity={0.35 + cam * 0.65}><g transform={`translate(${x} 40) scale(1.7)`}><Camera x={0} y={0} drop={330} lit={cam} /></g></g>)}
      {[400, 640].map((y, r) => (
        <g key={y}>
          {Array.from({ length: 9 }, (_, i) => <Item key={i} name={r ? "drink" : "sandwich"} x={170 + i * 160} y={y - 14} scale={1.7} color={colors.accent2} />)}
          <rect x={70} y={y} width={1480} height={34} rx={6} fill={colors.panel} stroke={colors.text} strokeWidth={6} />
          {Array.from({ length: 9 }, (_, i) => <rect key={i} x={122 + i * 160} y={y + 11} width={96} height={12} rx={6} fill={colors.accent} opacity={sen * (0.35 + 0.65 * (i % 3 === Math.floor(t * 4) % 3 ? pulse : 0.6))} />)}
        </g>
      ))}
      <path d="M70 380V740M1550 380V740" stroke={colors.text} strokeWidth={10} strokeLinecap="round" />
      <Words x={1600} y={64} size={60} color={colors.accent} anchor="end" opacity={cam}>Cameras overhead</Words>
      <Words x={810} y={752} size={60} color={colors.accent} anchor="middle" opacity={sen}>Sensors in the shelves</Words>
    </g>
  );
}

// What wasn't there, struck out one by one, then the receipt arriving on a phone.
// Steps: line, scanner, cashier, receipt. g: app, items (what's on the receipt).
function Phone({ g, t, steps }) {
  const on = when(steps);
  const r = on("receipt");
  const p = ramp(t, r, 0.45);
  const buzz = r != null && t > r - 0.1 && t < r + 0.45 ? Math.sin(t * 70) * 7 : 0;
  const items = g.items ?? ["sandwich", "drink"];
  return (
    <g>
      {[["line", "Line"], ["scanner", "Scanner"], ["cashier", "Cashier"]].map(([name, text], i) => {
        const q = ramp(t, on(name), 0.25);
        const y = 210 + i * 190;
        return (
          <g key={name} opacity={0.4 + q * 0.6}>
            <Words x={90} y={y} size={140}>{text}</Words>
            {q > 0 && <path d={`M70 ${y - 46}h${(text.length * 66 + 50) * q}`} stroke={colors.danger} strokeWidth={18} strokeLinecap="round" />}
          </g>
        );
      })}
      <g transform={`translate(${1040 + buzz} 0)`}>
        <rect x={0} y={-30} width={420} height={800} rx={56} fill={colors.panel} stroke={colors.text} strokeWidth={12} />
        <clipPath id="phone-screen"><rect x={22} y={-8} width={376} height={756} rx={38} /></clipPath>
        <g clipPath="url(#phone-screen)">
          <rect x={22} y={-8} width={376} height={756} fill={colors.land} />
          <rect x={22} y={-8} width={376} height={112} fill={colors.accent2} />
          <Words x={210} y={72} size={56} color={colors.ink} anchor="middle">{g.app ?? "The app"}</Words>
          {/* The code scanned at the gate. */}
          <g opacity={1 - p}>
            <rect x={90} y={230} width={240} height={240} rx={16} fill={colors.paper} />
            {Array.from({ length: 36 }, (_, i) => ([0b110101, 0b101110, 0b011011, 0b110010, 0b101101, 0b011101][Math.floor(i / 6)] >> (i % 6) & 1 ? <rect key={i} x={108 + (i % 6) * 34} y={248 + Math.floor(i / 6) * 34} width={34} height={34} fill={colors.ink} /> : null))}
            <Words x={210} y={550} size={44} anchor="middle">Scan to enter</Words>
          </g>
          <g transform={`translate(0 ${(1 - p) * 640})`}>
            <path d={`M46 140H374V640${Array.from({ length: 8 }, () => "l-20.5 20l-20.5 -20").join("")}Z`} fill={colors.paper} />
            <Words x={210} y={206} size={50} color={colors.ink} anchor="middle">Your receipt</Words>
            <path d="M70 232H350" stroke={colors.ink} strokeWidth={5} />
            {items.map((n, i) => {
              const q = ramp(t, r == null ? null : r + 0.35 + i * 0.18, 0.25);
              return (
                <g key={i} opacity={q} transform={`translate(0 ${300 + i * 96})`}>
                  <g transform="translate(104 24) scale(0.85)">{(ITEMS[n] ?? ITEMS.box)(colors.accentOnPaper)}</g>
                  <Words x={150} y={16} size={40} color={colors.ink}>{n === "box" ? "Snack" : n}</Words>
                </g>
              );
            })}
            <g opacity={ramp(t, r == null ? null : r + 0.8, 0.3)}>
              <circle cx={210} cy={574} r={40} fill={colors.accent} />
              <path d="M190 575l15 16l28 -34" stroke={colors.ink} strokeWidth={11} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>
        </g>
      </g>
      <Small x={90} y={762} anchor="start">Illustration, not the real app</Small>
    </g>
  );
}

// A trip to a shop in four steps, and the one that's skipped. Steps: chain, skip.
function Skip({ t, steps }) {
  const on = when(steps);
  const out = ramp(t, on("skip"), 0.5);
  const join = ramp(t, on("skip") == null ? null : on("skip") + 0.55, 0.6);
  const card = (i, x, title, inner, extra) => {
    const p = ramp(t, (on("chain") ?? 0) + i * 0.14, 0.3);
    return (
      <g key={title} opacity={p * (extra?.opacity ?? 1)} transform={`translate(${x} ${(1 - p) * 40 + (extra?.y ?? 0)}) rotate(${extra?.turn ?? 0})`}>
        <rect x={-170} y={150} width={340} height={420} rx={22} fill={colors.panel} stroke={extra ? colors.danger : colors.accent2} strokeWidth={8} />
        {inner}
        <Words x={0} y={660} size={76} color={extra ? colors.danger : colors.text} anchor="middle">{title}</Words>
      </g>
    );
  };
  const near = join * 205;
  return (
    <g>
      {card(0, 190 + near, "Walk in", <g><Gate x={40} y={530} scale={1.1} open={1} /><Person x={-60} y={530} scale={0.95} bag={false} /></g>)}
      {card(1, 603 + near, "Pick", <g><path d="M-120 530H120" stroke={colors.text} strokeWidth={8} /><Item name="sandwich" x={-70} y={520} scale={1.5} color={colors.accent} /><Item name="drink" x={70} y={520} scale={1.8} color={colors.accent} /></g>)}
      {out < 1 && card(2, 1016, "Wait and pay", <g>{[-110, -40, 30].map((x) => <Person key={x} x={x} y={530} scale={0.78} bag={false} />)}<rect x={76} y={430} width={76} height={100} rx={6} fill={colors.land} stroke={colors.text} strokeWidth={6} /></g>, { opacity: 1 - out, y: out * 260, turn: out * 9 })}
      {card(3, 1429 - near, "Walk out", <Person x={-10} y={530} scale={1.1} stride={t * 6} walking={1} bag={false} held={["sandwich"]} />)}
    </g>
  );
}

// Many visits, a few of them marked for a person to check, under the words that say
// so. Steps: visits, quote, few, unsure. g: quote, who, note.
function Visits({ g, t, steps }) {
  const on = when(steps);
  const q = ramp(t, on("quote"), 0.4);
  const few = ramp(t, on("few"), 0.3);
  const ask = ramp(t, on("unsure"), 0.3);
  const marked = [4, 26, 45];
  return (
    <g>
      <g opacity={q}>
        <Words x={810} y={60} size={fitted(g.quote, 70, 1560)} anchor="middle">{`“${g.quote ?? ""}”`}</Words>
        <Words x={810} y={118} size={40} color={colors.muted} anchor="middle">{g.who ?? ""}</Words>
      </g>
      {Array.from({ length: 48 }, (_, i) => {
        const [c, r] = [i % 16, Math.floor(i / 16)];
        const x = 60 + c * 100;
        const y = 320 + r * 190;
        const hot = marked.includes(i) ? few : 0;
        return (
          <g key={i} opacity={ramp(t, (on("visits") ?? 0) + c * 0.05 + r * 0.1, 0.3) * (few > 0 && !hot ? 1 - few * 0.6 : 1)}>
            <Person x={x} y={y} scale={0.5} stride={t * 4 + i} walking={0.6} bag={i % 3 === 0} color={hot ? colors.accent : colors.text} />
            {hot > 0 && ask > 0 && <g opacity={ask}><circle cx={x + 40} cy={y - 150} r={27} fill={colors.accent} /><Words x={x + 40} y={y - 135} size={44} color={colors.ink} anchor="middle">?</Words></g>}
          </g>
        );
      })}
      {g.note && <Small>{g.note}</Small>}
    </g>
  );
}

// The years a story runs, a store lit in each until the last goes dark, and the
// question they're meant to answer. Steps: years, why. g: from, to, ask.
function Years({ g, t, steps }) {
  const on = when(steps);
  const [from, to] = [Number(g.from), Number(g.to)];
  const n = Math.max(2, to - from + 1);
  const cell = 1580 / n;
  const start = on("years") ?? 0;
  return (
    <g>
      <path d={`M20 560H${mix(20, 1600, ramp(t, start, 1.9))}`} stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
      {Array.from({ length: n }, (_, i) => {
        const p = ramp(t, start + (i / n) * 1.8, 0.25);
        const x = 20 + (i + 0.5) * cell;
        const last = i === n - 1;
        return (
          <g key={i} opacity={p}>
            <g transform={`translate(0 ${(1 - p) * 30})`}><Storefront x={x} y={556} scale={cell / 150} dark={last ? ramp(t, start + 2.1, 0.3) : 0} /></g>
            <Words x={x} y={640} size={Math.min(64, cell * 0.36)} color={last ? colors.danger : colors.text} anchor="middle">{from + i}</Words>
          </g>
        );
      })}
      <Words x={810} y={220} size={fitted(g.ask, 130, 1500)} color={colors.accent} anchor="middle" opacity={ramp(t, on("why"), 0.35)}>{g.ask ?? ""}</Words>
    </g>
  );
}

// A few things grabbed against a full cart down every aisle. Steps: few, full.
function Basket({ t, steps }) {
  const on = when(steps);
  const [a, b] = [ramp(t, on("few"), 0.4), ramp(t, on("full"), 0.4)];
  const go = on("full") == null ? 0 : ramp(t, on("full"), 3.2);
  const x = mix(800, 1130, go);
  return (
    <g>
      <g opacity={0.3 + a * 0.7}>
        <Words x={300} y={70} size={74} color={a > 0.5 ? colors.accent : colors.text} anchor="middle">A few things</Words>
        <Person x={280} y={686} scale={1.5} held={["sandwich"]} />
        <Floor x0={20} x1={600} />
      </g>
      <path d="M670 100V680" stroke={colors.line} strokeWidth={5} strokeDasharray="4 18" strokeLinecap="round" />
      <g opacity={0.3 + b * 0.7}>
        <Words x={1170} y={70} size={74} color={b > 0.5 ? colors.accent : colors.text} anchor="middle">A full cart, every aisle</Words>
        {[230, 340, 450].map((y) => (
          <g key={y}>
            <path d={`M750 ${y}H1600`} stroke={colors.line} strokeWidth={7} />
            {Array.from({ length: 11 }, (_, i) => <Item key={i} name={["box", "drink", "sandwich"][(i + y / 10) % 3 | 0]} x={790 + i * 77} y={y - 5} color={colors.accent2} opacity={0.55} />)}
          </g>
        ))}
        <Person x={x} y={686} scale={1.1} stride={x / 22} walking={go > 0.02 && go < 0.98 ? 1 : 0} bag={false} reach={[x + 82, 505, 1]} />
        <g transform={`translate(${x + 70} 686)`} strokeLinejoin="round" strokeLinecap="round">
          {Array.from({ length: 12 }, (_, i) => {
            const q = ramp(go, 0.05 + i * 0.07, 0.06);
            return q > 0 ? <g key={i} opacity={q} transform={`translate(${96 + (i % 4) * 52} ${-68 - Math.floor(i / 4) * 52 - (1 - q) * 50})`}>{ITEMS[["box", "drink", "sandwich"][i % 3]](colors.accent)}</g> : null;
          })}
          <path d="M0 -178H34L64 -60H266L298 -160H44M64 -60L54 -28H262" fill="none" stroke={colors.text} strokeWidth={8} />
          {[82, 238].map((cx) => <circle key={cx} cx={cx} cy={-12} r={13} fill={colors.panel} stroke={colors.text} strokeWidth={7} />)}
        </g>
        <Floor x0={740} x1={1600} />
      </g>
    </g>
  );
}

export const OPENING = { tally: Tally, blame: Blame, tower: Tower, sense: Sense, phone: Phone, skip: Skip, visits: Visits, years: Years, basket: Basket };
