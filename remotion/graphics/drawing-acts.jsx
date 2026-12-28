// More drawn scenes (drawing.jsx says how they work): each takes its fields (`g`),
// the seconds since it came up (`t`) and its steps, each with when it happens (`on`).
import { interpolate } from "remotion";
import { colors } from "../theme.js";
import { Block, Camera, Gate, ITEMS, Item, Model, Person, Screen, Seated, Shelves, Slip, Storefront, Words, clamp, mix, ramp, slotOf } from "./figures.jsx";
import { random } from "./parts.jsx";

const when = (steps) => (name) => steps.find((s) => s.do === name)?.on;
const Floor = ({ x0 = 20, x1 = 1600, y = 690 }) => <path d={`M${x0} ${y}H${x1}`} stroke={colors.text} strokeWidth={7} strokeLinecap="round" />;
const Head = ({ children }) => <Words x={20} y={36} size={46}>{children}</Words>;
// The small line that says a drawing isn't a measurement.
const Sketch = ({ x = 1600, y = 776, children = "Illustration, not to scale" }) => <Words x={x} y={y} size={32} color={colors.muted} anchor="end">{children}</Words>;

// A row of registers sinks away and a row of gates comes up; a shopper scans in.
// Steps: registers, gates, scan.
function Swap({ t, steps }) {
  const on = when(steps);
  const p = ramp(t, on("gates") - 0.2, 0.8);
  const scan = on("scan");
  const walk = ramp(t, on("gates") + 0.9, 1.4);
  const raise = ramp(t, scan - 0.2, 0.35);
  const open = ramp(t, scan + 0.35, 0.35);
  const spots = [420, 740, 1060, 1380];
  const x = mix(-90, 300, walk);
  return (
    <g>
      <clipPath id="swap-floor"><rect x={-200} y={-100} width={2020} height={787} /></clipPath>
      <g clipPath="url(#swap-floor)">
        {spots.map((sx, i) => {
          const q = ramp(t, on("registers") - 0.5 + i * 0.12, 0.4);
          const down = p * 420;
          return (
            <g key={sx} transform={`translate(0 ${down + (1 - q) * 60})`} opacity={q}>
              <Person x={sx} y={650} scale={0.95} bag={false} face={-1} />
              <rect x={sx - 110} y={545} width={220} height={150} rx={8} fill={colors.panel} stroke={colors.text} strokeWidth={7} />
              <path d={`M${sx - 96} 545v-52h70l12 52`} fill={colors.land} stroke={colors.accent2} strokeWidth={6} strokeLinejoin="round" />
              <path d={`M${sx - 82} 512h42M${sx - 82} 528h42`} stroke={colors.accent2} strokeWidth={5} />
            </g>
          );
        })}
        {spots.map((sx, i) => <g key={sx} transform={`translate(0 ${(1 - ramp(t, on("gates") + i * 0.1, 0.6)) * 260})`}><Gate x={sx} y={687} scale={1.35} open={i === 0 ? open : 0} /></g>)}
      </g>
      <Floor />
      {walk > 0 && <Person x={x} y={686} scale={1.15} stride={x / 22} walking={walk < 0.98 ? 1 : 0} reach={[375, 470, raise]} />}
      {raise > 0 && <rect x={mix(330, 363, raise)} y={mix(560, 440, raise)} width={26} height={46} rx={5} fill={colors.background} stroke={colors.accent} strokeWidth={5} opacity={raise} />}
      <Words x={900} y={330} size={72} anchor="middle" opacity={1 - p}>A row of registers</Words>
      <Words x={900} y={330} size={72} anchor="middle" color={colors.accent} opacity={p}>A row of gates</Words>
    </g>
  );
}

// Things on a frame of video, boxed and named one by one.
function Labelled({ t, at, gap = 0.55, names = [["sandwich", "Sandwich"], ["drink", "Drink"], ["box", "Snack"]] }) {
  return (
    <g>
      <Shelves />
      {names.map(([item, name], i) => {
        const [x, y] = slotOf(item, 1);
        const p = ramp(t, at + i * gap, 0.3);
        return (
          <g key={item} opacity={p}>
            <rect x={x - 42} y={y - 76} width={84} height={82} fill="none" stroke={colors.accent} strokeWidth={7} />
            <rect x={x - 42 - 190} y={y - 60} width={182} height={46} rx={6} fill={colors.accent} />
            <Words x={x - 42 - 99} y={y - 25} size={36} color={colors.ink} anchor="middle">{name}</Words>
          </g>
        );
      })}
    </g>
  );
}

// Bits of footage travelling along an arc into the model.
function Stream({ t, from, to, x0, y0, x1, y1, lift = 90 }) {
  if (from == null) return null;
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const p = ((t - from) / 1.8 - i / 6 + 10) % 1;
    const born = t > from + i * 0.3 && t < to;
    return born ? (
      <g key={i} transform={`translate(${mix(x0, x1, p)} ${mix(y0, y1, p) - Math.sin(p * Math.PI) * lift})`} opacity={Math.sin(p * Math.PI) * 1.4}>
        <rect x={-30} y={-20} width={60} height={40} rx={5} fill={colors.panel} stroke={colors.accent} strokeWidth={5} />
        <path d="M-7 -9V9L9 0Z" fill={colors.accent} />
      </g>
    ) : null;
  });
}

// People name what's in the video, and the model learns from it.
// Steps: label, synthetic, learn.
function Train({ t, steps }) {
  const on = when(steps);
  const learn = on("learn");
  return (
    <g>
      <Screen x={150} y={20} w={760} h={490}>
        <g transform="translate(-440 -160) scale(0.94)"><Labelled t={t} at={on("label")} /></g>
        <rect x={20} y={22} width={250} height={48} rx={6} fill={colors.accent2} />
        <Words x={145} y={58} size={34} color={colors.ink} anchor="middle">Training video</Words>
      </Screen>
      <Words x={914} y={626} size={44} color={colors.accent2} anchor="end" opacity={ramp(t, on("synthetic"), 0.3)}>Some of it synthetic</Words>
      <Floor x0={60} x1={960} y={690} />
      <Seated x={330} y={800} />
      <Stream t={t} from={learn == null ? null : learn - 1.2} to={99} x0={930} y0={300} x1={1180} y1={300} />
      <Model x={1210} y={130} bars={["sandwich", "drink", "box"].map((item, i) => ({ item, level: mix(0.12, 0.86 - i * 0.08, ramp(t, learn == null ? null : learn + i * 0.2, 1.4)) }))} />
    </g>
  );
}

// Checked clips go back into the model, and fewer visits need a check.
// Steps: feed, improve, rarer, down (`few`, `by`).
function Loop({ g, t, steps }) {
  const on = when(steps);
  const grow = ramp(t, on("improve"), 1.2);
  const rare = ramp(t, on("rarer"), 1.6);
  const cards = 12;
  return (
    <g>
      <Head>What happens to a checked clip</Head>
      <Screen x={20} y={170} w={400} h={270}>
        <g transform="translate(-250 -92) scale(0.52)"><Labelled t={t} at={-9} /></g>
      </Screen>
      <Words x={220} y={564} size={42} color={colors.muted} anchor="middle">Annotated by a person</Words>
      <Stream t={t} from={on("feed")} to={99} x0={440} y0={290} x1={620} y1={290} lift={70} />
      <Model x={660} y={140} bars={["sandwich", "drink", "box"].map((item, i) => ({ item, level: mix(0.4, 0.92 - i * 0.05, grow) }))} />
      <g opacity={grow}><Words x={830} y={564} size={42} color={colors.muted} anchor="middle">In theory, it improves</Words></g>
      <path d="M1040 300H1150m-22 -20l24 20l-24 20" stroke={colors.accent2} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {Array.from({ length: cards }, (_, i) => {
        const gone = i >= 4 ? ramp(t, on("rarer") == null ? null : on("rarer") + (cards - 1 - i) * 0.13, 0.35) : 0;
        return (
          <g key={i} transform={`translate(${1230 + (i % 4) * 98} ${430 - Math.floor(i / 4) * 92 - gone * 50})`} opacity={1 - gone}>
            <rect width={82} height={76} rx={7} fill={colors.paper} />
            <Words x={41} y={57} size={52} color={colors.accentOnPaper} anchor="middle">?</Words>
          </g>
        );
      })}
      <Words x={1410} y={564} size={42} color={rare > 0.5 ? colors.accent : colors.muted} anchor="middle">{rare > 0.5 ? "Fewer visits to check" : "Visits to check"}</Words>
      <Block x={830} y={690} w={620} text={g.few} by={g.by} p={ramp(t, on("down"), 0.35)} />
      <Sketch />
    </g>
  );
}

// A small shop's floor plan stretches into a supermarket's, and the shelves and
// cameras with it. Steps: bigger, shelves, cameras.
function Grow({ g, t, steps }) {
  const on = when(steps);
  const p = ramp(t, on("bigger"), 1.6);
  const [x, y, w, h] = [20, mix(330, 70, p), mix(400, 1580, p), mix(300, 620, p)];
  const small = [420, 630];
  const [cols, rows] = [15, 6];
  const cells = Array.from({ length: cols * rows }, (_, i) => [20 + ((i % cols) + 0.5) * (1580 / cols), 70 + (Math.floor(i / cols) + 0.5) * (620 / rows)]);
  const inSmall = ([cx, cy]) => cx < small[0] && cy > 330 && cy < small[1];
  return (
    <g>
      <Head>{g.label ?? "A bigger store"}</Head>
      <rect x={x} y={y} width={w} height={h} fill={colors.panel} stroke={colors.text} strokeWidth={8} />
      {Array.from({ length: rows }, (_, r) => {
        const ry = 70 + (r + 0.5) * (620 / rows) + 30;
        const inside = ry > 330 && ry < small[1];
        const q = ramp(t, on("shelves") == null ? null : on("shelves") + r * 0.1, 0.6);
        const wide = inside ? mix(330, 1500, q) : 1500 * q;
        return wide > 4 && (inside || p > 0.95) ? <rect key={r} x={60} y={ry} width={wide} height={20} rx={4} fill={colors.landHighlight} stroke={colors.accent2} strokeWidth={4} /> : null;
      })}
      {cells.map((c, i) => {
        const q = inSmall(c) ? 1 : ramp(t, on("cameras") == null ? null : on("cameras") + (c[0] / 1600) * 0.9, 0.25);
        return q > 0 ? (
          <g key={i} opacity={q} transform={`translate(${c[0]} ${c[1]}) scale(${1.6 - q * 0.6})`}>
            <circle r={34} fill={colors.accent} opacity={0.16} />
            <circle r={10} fill={colors.accent} />
          </g>
        ) : null;
      })}
      <Words x={20} y={750} size={40}>{p > 0.6 ? "A supermarket" : "A small store"}</Words>
      <g><circle cx={420} cy={737} r={10} fill={colors.accent} /><Words x={444} y={750} size={38} color={colors.muted}>A camera</Words></g>
      <Sketch y={750} />
    </g>
  );
}

// Rows of storefronts, each group going dark as it's named. Steps: count (`value`
// lands), dark (with its `group`, from 0), still (`still` lands).
// g: value, label, groups: [{ name, count }], still, source.
function Stores({ g, t, steps }) {
  const on = when(steps);
  const groups = g.groups ?? [];
  const total = groups.reduce((s, x) => s + x.count, 0);
  const many = total > 20;
  const out = (i, k, n) => ramp(t, steps.find((s) => s.do === "dark" && s.group === i)?.on == null ? null : steps.find((s) => s.do === "dark" && s.group === i).on + (k / n) * (many ? 0.55 : 0.7), 0.18);
  let top = many ? 190 : 0;
  let left = 0;
  return (
    <g>
      {g.value && <Words x={20} y={74} size={104} color={colors.accent} opacity={ramp(t, on("count") ?? 0, 0.25)}>{g.value}</Words>}
      {g.label && <Words x={many ? 20 : 20} y={128} size={38} opacity={ramp(t, on("count") ?? 0, 0.25)}>{g.label}</Words>}
      {groups.map((group, i) => {
        if (many) {
          const per = 19;
          const y = top;
          const rows = Math.ceil(group.count / per);
          top += rows * 112 + 76;
          return (
            <g key={i}>
              <Words x={20} y={y + 26} size={40}>{`${group.count} ${group.name}`}</Words>
              {Array.from({ length: group.count }, (_, k) => <Storefront key={k} x={58 + (k % per) * 83} y={y + 134 + Math.floor(k / per) * 104} scale={0.55} dark={out(i, k, group.count)} />)}
            </g>
          );
        }
        const cell = 168;
        const gap = 90;
        const width = groups.reduce((s, x) => s + x.count * cell, 0) + gap * (groups.length - 1);
        const x0 = (1620 - width) / 2 + left;
        left += group.count * cell + gap;
        return (
          <g key={i}>
            {Array.from({ length: group.count }, (_, k) => <Storefront key={k} x={x0 + (k + 0.5) * cell} y={470} scale={1.22} dark={out(i, k, group.count)} />)}
            <path d={`M${x0 + 8} 505H${x0 + group.count * cell - 8}`} stroke={colors.text} strokeWidth={6} strokeLinecap="round" />
            <Words x={x0 + (group.count * cell) / 2} y={562} size={44} anchor="middle" color={out(i, group.count, group.count) > 0.5 ? colors.accent : colors.text}>{`${group.count} ${group.name}`}</Words>
          </g>
        );
      })}
      <Block x={810} y={690} w={620} text={g.still} p={ramp(t, on("still"), 0.35)} />
      {g.source && <Sketch>{g.source}</Sketch>}
    </g>
  );
}

// A cart with its own cameras and screen, its handle at (x, y - 170).
function SmartCart({ x, y, items = [], glow = 0 }) {
  return (
    <g transform={`translate(${x} ${y})`} strokeLinejoin="round" strokeLinecap="round">
      <path d="M60 -150L30 -330H330L270 -150Z" fill={colors.accent} opacity={glow * 0.22} />
      {items.map((n, i) => <g key={i} transform={`translate(${120 + i * 74} -78)`}>{(ITEMS[n] ?? ITEMS.box)(colors.accent)}</g>)}
      <path d="M0 -178H34L64 -60H266L298 -160H44" fill={`${colors.accent2}22`} stroke={colors.text} strokeWidth={8} />
      <path d="M64 -60L54 -28H262" fill="none" stroke={colors.text} strokeWidth={8} />
      <circle cx={82} cy={-12} r={13} fill={colors.panel} stroke={colors.text} strokeWidth={7} />
      <circle cx={238} cy={-12} r={13} fill={colors.panel} stroke={colors.text} strokeWidth={7} />
      <rect x={10} y={-236} width={74} height={52} rx={7} fill={colors.panel} stroke={colors.accent} strokeWidth={6} />
      <path d="M26 -210h42" stroke={colors.accent} strokeWidth={6} />
      {[130, 206, 282].map((cx) => <circle key={cx} cx={cx} cy={-160} r={9} fill={colors.accent} />)}
    </g>
  );
}

// A supermarket trades its gates for carts that do the watching. Steps: roll (a
// shopper pushes one in), see (it reads what's dropped in), out (the gates lift
// away and `few` lands).
function Carts({ g, t, steps }) {
  const on = when(steps);
  const roll = ramp(t, on("roll"), 2.2);
  const x = mix(-330, 420, roll);
  const see = on("see");
  const drop = ramp(t, see, 0.6);
  const out = ramp(t, on("out") == null ? null : on("out") - 0.2, 0.9);
  const [ix, iy] = slotOf("sandwich");
  return (
    <g>
      <Words x={20} y={36} size={46}>{out > 0.3 ? "Out go the gates" : "In come the smart carts"}</Words>
      <Floor />
      <g transform="translate(280 0)"><Shelves gone={{ sandwich: see != null && t >= see ? 1 : 0 }} /></g>
      <g transform={`translate(0 ${-out * 1100})`}><Gate x={215} y={687} open={roll > 0.1 && roll < 0.9 ? 1 : 0} /></g>
      {out > 0 && <g opacity={out * 0.7}><Gate x={215} y={687} ghost /></g>}
      <Person x={x} y={686} scale={1.08} stride={x / 22} walking={roll > 0.02 && roll < 0.98 ? 1 : 0} bag={false} reach={[x + 82, 505, 1]} />
      <SmartCart x={x + 70} y={686} items={drop >= 1 ? ["sandwich"] : []} glow={see == null ? 0 : ramp(t, see + 0.4, 0.3)} />
      {see != null && t >= see && drop < 1 && <Item name="sandwich" x={mix(ix + 280, x + 190, drop)} y={mix(iy, 608, drop) - Math.sin(drop * Math.PI) * 60} color={colors.accent} />}
      <Block x={760} y={140} w={520} text={g.few} by={g.by} p={ramp(t, on("out") == null ? null : on("out") + 0.5, 0.35)} />
    </g>
  );
}

// A tag on each item is read as it's carried through a lane, the cameras overhead
// not needed. Steps: tag, read, without (the cameras dim).
function Tags({ t, steps }) {
  const on = when(steps);
  const tag = ramp(t, on("tag"), 0.35);
  const read = on("read");
  const walk = ramp(t, on("tag") - 0.6, 3.6);
  const x = mix(150, 1130, walk);
  const near = Math.max(0, 1 - Math.abs(x + 60 - 800) / 260);
  const dim = ramp(t, on("without"), 0.5);
  const waves = [0, 1, 2].map((i) => ((t * 0.9 + i / 3) % 1));
  return (
    <g>
      <Head>A radio tag on each item</Head>
      <g opacity={1 - dim * 0.75}>{[330, 800, 1270].map((cx) => <Camera key={cx} x={cx} y={98} drop={592 * (1 - dim)} lit={0} />)}</g>
      <g opacity={dim}>{[330, 800, 1270].map((cx) => <path key={cx} d={`M${cx - 34} ${84}l68 58m0 -58l-68 58`} stroke={colors.danger} strokeWidth={8} strokeLinecap="round" />)}</g>
      <Floor />
      {waves.map((w, i) => <path key={i} d={`M${716 - w * 90} ${470 - w * 60}q-30 ${60 + w * 60} 0 ${120 + w * 120}M${884 + w * 90} ${470 - w * 60}q30 ${60 + w * 60} 0 ${120 + w * 120}`} stroke={colors.accent} strokeWidth={6} fill="none" opacity={(1 - w) * (0.25 + near * 0.75)} strokeLinecap="round" />)}
      <Person x={x} y={686} scale={1.15} bag={false} stride={x / 22} walking={walk > 0.02 && walk < 0.98 ? 1 : 0} held={["shirt"]} />
      <g opacity={tag} transform={`translate(${x + 48} 566)`}>
        <path d="M0 0L34 -22H76V22H34Z" fill={colors.accent} stroke={colors.background} strokeWidth={4} strokeLinejoin="round" />
        <circle cx={26} cy={0} r={6} fill={colors.background} />
      </g>
      <path d="M716 687V330H884V687" fill="none" stroke={near > 0.4 ? colors.accent : colors.accent2} strokeWidth={14} strokeLinejoin="round" />
      <Slip x={1240} y={200} w={360} title="Read by radio" shown={ramp(t, read, 0.35)} lines={[{ item: "shirt", text: "Jersey", shown: ramp(t, read == null ? null : read + 0.2, 0.3) }]} />
    </g>
  );
}

// A warehouse worker on a break walks from the shelves to the store in the
// breakroom. Steps: few (`few`, `by`), walk, take, receipt.
function Breakroom({ g, t, steps }) {
  const on = when(steps);
  const walk = ramp(t, on("walk"), 2.4);
  const x = mix(230, 1150, walk);
  const take = on("take");
  const p = ramp(t, take == null ? null : take - 0.3, 0.35) * (1 - ramp(t, take == null ? null : take + 0.2, 0.4));
  const has = take != null && t >= take + 0.05;
  return (
    <g>
      <Words x={20} y={36} size={46}>The warehouse</Words>
      <Words x={760} y={36} size={46} color={colors.accent}>Its breakroom</Words>
      <path d="M700 0V430M700 690V640" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
      <Floor />
      {[240, 390, 540].map((y) => (
        <g key={y}>
          <path d={`M30 ${y}H640`} stroke={colors.text} strokeWidth={7} />
          {Array.from({ length: 8 }, (_, i) => <Item key={i} name="box" x={74 + i * 76} y={y - 6} color={colors.accent2} opacity={0.55} scale={1.1} />)}
        </g>
      ))}
      <path d="M30 150V690M640 150V690" stroke={colors.text} strokeWidth={7} />
      {[930, 1280].map((cx) => <Camera key={cx} x={cx} y={88} drop={602} lit={has ? 1 : 0.2} />)}
      <Gate x={860} y={687} open={x > 640 && x < 990 ? 1 : 0} />
      <g transform="translate(440 0)"><Shelves gone={{ sandwich: has ? 1 : 0 }} /></g>
      <Person x={x} y={686} scale={1.08} bag={false} vest stride={x / 22} walking={walk > 0.02 && walk < 0.98 ? 1 : 0} reach={[slotOf("sandwich")[0] + 440, slotOf("sandwich")[1], p]} held={has ? ["sandwich"] : []} />
      <Block x={1000} y={210} w={470} text={g.few} by={g.by} p={ramp(t, on("few"), 0.35) * (1 - ramp(t, take == null ? null : take - 0.2, 0.3))} />
      <g transform="translate(790 130)"><Slip x={0} y={0} w={300} title="Receipt" torn shown={ramp(t, on("receipt"), 0.4)} lines={[{ item: "sandwich", text: "Sandwich", shown: ramp(t, on("receipt") == null ? null : on("receipt") + 0.2, 0.3) }]} /></g>
    </g>
  );
}

// The same people's two jobs, side by side. Steps: teach, check.
function Jobs({ t, steps }) {
  const on = when(steps);
  const [a, b] = [ramp(t, on("teach"), 0.5), ramp(t, on("check"), 0.5)];
  const sure = ramp(t, on("check") == null ? null : on("check") + 1.1, 0.3);
  const side = (x, title, lit, inner) => (
    <g transform={`translate(${x} 0)`} opacity={0.35 + lit * 0.65}>
      <Screen x={70} y={110} w={580} h={370}>{inner}</Screen>
      <path d="M20 660H700" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
      <Seated x={230} y={770} scale={0.86} />
      <Words x={360} y={62} size={60} anchor="middle" color={lit > 0.5 ? colors.accent : colors.text}>{title}</Words>
    </g>
  );
  return (
    <g>
      {side(0, "Teaching the machine", a, <g transform="translate(-350 -125) scale(0.73)"><Labelled t={t} at={(on("teach") ?? 99) + 0.1} gap={0.3} /></g>)}
      {side(880, "Checking it", b, (
        <g>
          <g transform="translate(-350 -125) scale(0.73)">
            <Shelves />
            <Person x={690} y={686} scale={1.08} reach={[...slotOf("drink"), 1]} color={colors.accent2} />
          </g>
          <circle cx={440} cy={92} r={48} fill={sure > 0.5 ? colors.accent2 : colors.accent} />
          {sure > 0.5 ? <path d="M418 92l16 17l30 -34" stroke={colors.ink} strokeWidth={11} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : <Words x={440} y={117} size={72} color={colors.ink} anchor="middle">?</Words>}
        </g>
      ))}
      <path d="M790 120V640" stroke={colors.line} strokeWidth={5} strokeDasharray="4 18" strokeLinecap="round" />
    </g>
  );
}

// Two places whose customers are there already. Steps: crowd (a stadium fills),
// workforce (a breakroom does), line (both lines run through a gate).
function Places({ t, steps }) {
  const on = when(steps);
  const crowd = ramp(t, on("crowd"), 1.8);
  const work = ramp(t, on("workforce"), 1.2);
  const line = on("line");
  const go = line == null ? 0 : Math.max(0, t - line);
  const rand = random("stands");
  const seats = Array.from({ length: 150 }, (_, i) => {
    const row = i % 5;
    const a = Math.PI * (0.06 + 0.88 * (Math.floor(i / 5) / 29));
    const r = 1 + row * 0.13;
    return [370 - Math.cos(a) * 205 * r, 330 - Math.sin(a) * 150 * r, rand()];
  });
  const queue = (x0, vest) => Array.from({ length: 6 }, (_, i) => {
    const x = x0 - i * 92 + ((go * 74) % 92);
    return <Person key={i} x={x} y={696} scale={0.62} vest={vest} bag={!vest} stride={go * 5 + i} walking={line == null || go <= 0 ? 0 : 1} />;
  });
  return (
    <g>
      <Words x={370} y={44} size={54} anchor="middle" color={crowd > 0.3 ? colors.accent : colors.text}>A stadium</Words>
      <Words x={1240} y={44} size={54} anchor="middle" color={work > 0.3 ? colors.accent : colors.text}>A breakroom</Words>
      <path d="M810 20V700" stroke={colors.line} strokeWidth={5} strokeDasharray="4 18" strokeLinecap="round" />
      <path d="M20 372Q30 90 370 90Q710 90 720 372" fill="none" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
      <path d="M200 372Q210 250 370 250Q530 250 540 372Z" fill={`${colors.accent2}33`} stroke={colors.accent2} strokeWidth={6} />
      {seats.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={8} fill={r < 0.25 ? colors.accent : r < 0.6 ? colors.accent2 : colors.text} opacity={crowd > r ? 0.95 : 0.1} />)}
      <path d="M20 372H720" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
      <path d="M900 372V170H1580V372M880 170H1600" fill="none" stroke={colors.text} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M880 372H1600" stroke={colors.text} strokeWidth={8} strokeLinecap="round" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => <g key={i} opacity={ramp(t, on("workforce") == null ? null : on("workforce") + i * 0.12, 0.3)}><Person x={960 + i * 92} y={366} scale={0.56} bag={false} vest face={i % 2 ? -1 : 1} /></g>)}
      <path d="M20 700H760M860 700H1600" stroke={colors.text} strokeWidth={7} strokeLinecap="round" />
      <g opacity={crowd}><clipPath id="q1"><rect x={20} y={450} width={740} height={260} /></clipPath><g clipPath="url(#q1)">{queue(560, false)}</g></g>
      <g opacity={work}><clipPath id="q2"><rect x={860} y={450} width={740} height={260} /></clipPath><g clipPath="url(#q2)">{queue(1400, true)}</g></g>
      {[655, 1495].map((x) => <Gate key={x} x={x} y={697} scale={0.95} open={ramp(t, line, 0.3)} opacity={line == null ? 0 : ramp(t, line == null ? null : line - 0.3, 0.3)} />)}
    </g>
  );
}

// A store on a street, people walking past, and what it takes to turn one in.
// Steps: open, win, verdict (`verdict` lands on a slip, `by` under it).
function Street({ g, t, steps }) {
  const on = when(steps);
  const win = ramp(t, on("win"), 2.2);
  const verdict = ramp(t, on("verdict"), 0.4);
  const passers = [[100, 120, 1], [760, 120, 1], [1420, 120, 1], [1150, 104, -1]];
  // In at the door.
  const wx = mix(-60, 950, win);
  return (
    <g>
      <g transform={`translate(${-verdict * 300} 0)`}>
        <Storefront x={810} y={640} scale={4} sign={<Words x={0} y={-101} size={17} color={colors.ink} anchor="middle">{g.label ?? "The store"}</Words>} />
      </g>
      <path d="M-100 690H1720" stroke={colors.text} strokeWidth={7} />
      <path d="M-100 745H1720" stroke={colors.line} strokeWidth={6} strokeDasharray="70 50" />
      {passers.map(([from, speed, dir], i) => {
        const span = 2000;
        const x = ((((from + dir * speed * t) % span) + span) % span) - 190;
        return <Person key={i} x={x} y={716} scale={1.02} face={dir} stride={(dir * speed * t) / 22 + i} walking={1} bag={i % 2 === 0} color={colors.muted} fill={colors.land} />;
      })}
      {win > 0 && win < 1 && <g opacity={interpolate(win, [0.97, 1], [1, 0], clamp)}><Person x={wx} y={700} scale={1.08} stride={wx / 22} walking={1} color={colors.accent} /></g>}
      {verdict > 0 && g.verdict && (
        <g opacity={Math.min(1, verdict * 1.6)} transform={`translate(1010 ${50 + (1 - verdict) * 40})`}>
          <rect width={590} height={300} rx={14} fill={colors.paper} />
          <Words x={36} y={64} size={34} color={colors.inkMuted}>{g.by ?? ""}</Words>
          <path d="M36 86H554" stroke={colors.ink} strokeWidth={4} />
          {String(g.verdict).split("|").map((line, i) => <Words key={i} x={36} y={150 + i * 58} size={Math.min(50, 518 / (line.trim().length * 0.47))} color={colors.ink}>{line.trim()}</Words>)}
        </g>
      )}
    </g>
  );
}

// The trade put to the viewer: a shopper at the gate, what they'd get on one side
// and what it takes on the other. Steps: get, cost, more, ask (`ask` lands).
// g: get, cost, more, ask.
function Deal({ g, t, steps }) {
  const on = when(steps);
  const walk = ramp(t, on("get") - 0.2, 1.6);
  const x = mix(120, 640, walk);
  const card = (name, cx, cy, text, good) => {
    const p = ramp(t, on(name), 0.35);
    return p > 0 && text ? (
      <g opacity={p} transform={`translate(${cx} ${cy + (1 - p) * 30})`}>
        <rect x={-230} y={-60} width={460} height={100} rx={12} fill={colors.panel} stroke={good ? colors.accent2 : colors.accent} strokeWidth={6} />
        <Words x={0} y={7} size={Math.min(46, 410 / (text.length * 0.47))} anchor="middle">{text}</Words>
      </g>
    ) : null;
  };
  const lit = ramp(t, on("cost"), 0.3);
  return (
    <g>
      {[560, 860].map((cx) => <Camera key={cx} x={cx} y={150} drop={540} lit={lit} />)}
      <Floor x0={330} x1={1290} />
      <Person x={x} y={686} scale={1.2} stride={x / 22} walking={walk > 0.02 && walk < 0.98 ? 1 : 0} held={["sandwich"]} />
      <Gate x={860} y={687} scale={1.25} />
      {card("get", 250, 300, g.get, true)}
      {card("cost", 1330, 300, g.cost)}
      {card("more", 1330, 430, g.more)}
      <Words x={810} y={92} size={Math.min(96, 1500 / (String(g.ask ?? "").length * 0.47))} color={colors.accent} anchor="middle" opacity={ramp(t, on("ask"), 0.3)}>{g.ask ?? ""}</Words>
    </g>
  );
}

// The store's lights go out behind its gates. Steps: closed.
function Close({ g, t, steps }) {
  const on = when(steps);
  const dark = ramp(t, on("closed"), 0.35);
  return (
    <g>
      <path d="M260 690V170H1360V690" fill={colors.panel} stroke={colors.text} strokeWidth={10} strokeLinejoin="round" />
      <rect x={300} y={210} width={1020} height={476} fill={colors.accent} opacity={0.3 * (1 - dark)} />
      {[520, 810, 1100].map((cx) => <Camera key={cx} x={cx} y={214} drop={474 * (1 - dark)} lit={1 - dark} />)}
      <path d="M220 170L262 90H1358L1400 170Z" fill={dark > 0.5 ? colors.line : colors.accent2} />
      <Words x={810} y={150} size={56} color={dark > 0.5 ? colors.muted : colors.ink} anchor="middle">{g.label ?? "Just walk out"}</Words>
      {[480, 810, 1140].map((x) => <Gate key={x} x={x} y={687} scale={1.35} />)}
      <Floor x0={120} x1={1500} />
      <g opacity={Math.min(1, dark * 2)} transform={`translate(810 390) rotate(-4) scale(${interpolate(dark, [0, 1], [1.6, 1], clamp)})`}>
        <rect x={-210} y={-76} width={420} height={140} rx={12} fill={colors.paper} />
        <Words x={0} y={33} size={110} color={colors.ink} anchor="middle">Closed</Words>
      </g>
    </g>
  );
}

export const MORE = { swap: Swap, train: Train, loop: Loop, grow: Grow, stores: Stores, carts: Carts, tags: Tags, breakroom: Breakroom, jobs: Jobs, places: Places, street: Street, deal: Deal, close: Close };
