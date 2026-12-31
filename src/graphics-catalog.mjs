// The graphics library as the planners see it: every kind of graphic that
// remotion/graphics/ can draw, what it shows, where it can go, the fields it takes,
// and the checks that keep it true. The beats step places graphics over shots from
// this list (src/beats.mjs), the creative director plans which suit a story and
// proposes new ones (src/direction.mjs), and Gemini's render review names the
// moments that want one (src/gemini-review.mjs). A new kind is a component in
// remotion/graphics/, its name in kinds.jsx, an entry here and a sample below
// (npm test checks the four agree), built only with the owner's yes
// (media/channel/graphics-proposals.md).

export const PLACES = ["lower", "corner", "side", "full", "over"];
const ALL = PLACES;
const CARD = ["lower", "corner", "side", "full"];

// For each kind: what it draws (for the planners), its places (the first is
// where it usually goes), its fields, the ones it can't go without, and what
// it shows that the narration must say: numbers said in its shot (`said`), years
// said anywhere in the video (`years`), names the narration has named (`names`).
export const GRAPHICS = {
  counter: {
    what: "an odometer rolling up to one number, its caption under it",
    places: ["lower", "full", "side", "corner", "over"],
    fields: 'value (the number as shown, "$3.2 BILLION"), label, note; then: the same old sum in today\'s dollars ("≈ $98,000 TODAY"), only when the narration says it',
    needs: ["value"],
    said: (g) => [g.value, g.then],
  },
  trend: {
    what: "a line climbing or crashing from one number to another, the end number landing at its tip",
    places: ["side", "corner", "full", "lower"],
    fields: 'from, value (the two numbers said: where it started and where it ended), direction ("up" or "down"), label, note. Only the two numbers said: a real series over the years goes in a chart scene',
    needs: ["from", "value"],
    said: (g) => [g.from, g.value],
  },
  money: {
    what: "bills landing into a stack (or, going down, lifting off and flying away), the amount counting beside it",
    places: ["corner", "side", "lower", "full"],
    fields: 'value ("$400K"), direction ("up" or "down"), label, note',
    needs: ["value"],
    said: (g) => [g.value],
  },
  streams: {
    what: "one sum on the left splitting into streams as thick as their shares, running into where the money went",
    places: ["full", "side"],
    fields: 'value (the whole sum), label, note, items: [{ name, value, key }] (two to six places it went; key marks the one that matters)',
    needs: ["value", "items"],
    said: (g) => [g.value, ...(g.items ?? []).map((i) => i.value)],
  },
  share: {
    what: "a ring filling to a share of a whole",
    places: ["corner", "side", "lower", "full"],
    fields: 'value ("18%"), label, note',
    needs: ["value"],
    said: (g) => [g.value],
  },
  gauge: {
    what: "a dial whose needle swings up to a level, with a red mark at a limit when there is one",
    places: ["corner", "side", "full", "lower"],
    fields: 'value ("68 MW"), of (the number at the top of the dial), limit and limitLabel (a cap or threshold the story turns on, "PERMIT CAP"), label, note',
    needs: ["value", "of"],
    said: (g) => [g.value, g.limit != null ? String(g.limit) : null],
  },
  calendar: {
    what: "a wall calendar with its days crossed off to a count, or its pages flipping through months or years",
    places: ["corner", "side", "lower", "full"],
    fields: 'value ("47 DAYS"), label, note; or pages: ["2006", "2009", "2017"] (what each page says, months or years) with value ("12 YEARS")',
    needs: ["value"],
    said: (g) => [g.value],
    years: (g) => g.pages ?? [],
  },
  clock: {
    what: "a clock whose hands sweep through the time said",
    places: ["corner", "side", "lower", "full"],
    fields: 'value ("4 DAYS", "18 MONTHS"), turns (full turns of the hour hand, about 2 to 6), label, note',
    needs: ["value"],
    said: (g) => [g.value],
  },
  timeline: {
    what: "a ribbon of dates, each landing as it's said, the key one in amber",
    places: ["full", "side", "corner"],
    fields: 'label, items: [{ when ("2009"), what (a few words), key }] (two to six, in order)',
    needs: ["items"],
    said: (g) => (g.items ?? []).map((i) => i.what),
    years: (g) => (g.items ?? []).map((i) => i.when),
  },
  versus: {
    what: "two or three bars growing side by side to their numbers, the bigger (or key) one in amber",
    places: ["side", "full", "corner"],
    fields: 'label, note, items: [{ name, value, key }] (two or three)',
    needs: ["items"],
    said: (g) => (g.items ?? []).map((i) => i.value),
  },
  icons: {
    what: "a grid of icons filling in to a count (a 10 by 10 square for a percent)",
    places: ["side", "full", "corner"],
    fields: 'value ("42 STORES", or "18%" with of: 100), icon (person, store, house, car, dollar or square), of (the whole, when the story gives one), unit (what one icon stands for, when more than 1), label, note',
    needs: ["value", "icon"],
    said: (g) => [g.value, g.of != null && g.of !== 100 ? String(g.of) : null, g.unit > 1 ? String(g.unit) : null],
  },
  stamp: {
    what: "a rubber stamp slammed onto the picture: one or two words of verdict",
    places: ["over", "full"],
    fields: 'value (one or two words, at most 14 letters: "SUED", "DENIED", "NEVER BUILT"), note (a date or a few words), tone ("red" or "amber"), spot ([x, y], where on the frame, as shares of its width and height, default the middle: put it where it covers nothing that matters)',
    needs: ["value"],
    said: (g) => [g.value, g.note],
  },
  checklist: {
    what: "promises or conditions ticked as kept, crossed as broken or circled as not confirmed, one by one",
    places: ["side", "full", "corner"],
    fields: 'label, items: [{ text (a few words), kept (true, false, or null when it isn\'t confirmed either way: an amber open circle, never forced into kept or broken), note (beside a null one, default "NOT CONFIRMED"; "PENDING" when a decision is due) }] (two to five)',
    needs: ["items"],
    said: (g) => (g.items ?? []).flatMap((i) => [i.text, i.note]),
  },
  manifest: {
    what: "an inventory sheet of what something left behind (a bankruptcy, a breakup, a sell-off), each line's blank 'went to' column filling in with who or where it went; a line that isn't settled keeps an amber open circle. It can come back through the video, each time with the newly settled lines landing",
    places: ["full", "side"],
    fields: 'label (whose things, "WHAT IT LEFT BEHIND"), items: [{ name (the thing, a few words, with a number only when it\'s said in this shot), to (who or where it went, in the narration\'s own words; leave it out while the line is still blank), how (a few words: "AT AUCTION"), open (true when the narration says it isn\'t settled: won but not paid or delivered, no taker, no buyer known; then `to` is the narration\'s word for that), now (true on the lines settled in this shot; the ones settled earlier in the video show already filled in) }] (two to seven, the same lines in the same order each time), left and went (the two column headings, default "LEFT BEHIND" and "WENT TO"), note. Never fill a line before the narration says where it went',
    needs: ["label", "items"],
    said: (g) => (g.items ?? []).flatMap((i) => [i.name, i.to, i.how]),
    names: (g) => (g.items ?? []).filter((i) => !i.open).map((i) => i.to),
    // The same sheet is new again once more of it is filled in.
    state: (g) => (g.items ?? []).map((i) => i.to || (i.open ? "open" : "")).join("|"),
  },
  queue: {
    what: "a line of who's served first, front to back, each stepping into place; the ones who get paid lift with a tick, and the one that matters is circled. For a pecking order the narration states: creditors, refunds, claims, a waiting list",
    places: ["full", "side"],
    fields: 'label, items: [{ name (as the narration names them), icon (person, company, bank, investor, household, store or government), gets (a few words on what they get), served (true: they get theirs), key (true for the one that matters), gap (true when others the narration doesn\'t name stand before this one) }] (two to five, front to back, in the order the narration says), front and back (the words at each end, default "FRONT OF THE LINE" and "BACK"), note',
    needs: ["items"],
    said: (g) => (g.items ?? []).flatMap((i) => [i.name, i.gets]),
    names: (g) => (g.items ?? []).map((i) => i.name),
    state: (g) => (g.items ?? []).map((i) => `${i.name}${i.served ? "+" : ""}${i.key ? "*" : ""}${i.gets ?? ""}`).join("|"),
  },
  quote: {
    what: "a quote on a paper card, its words coming in a line at a time and the key words highlighted",
    places: ["full", "side", "corner"],
    fields: 'quote (the words exactly as the narrator reads them, at most about 30 words), key (the words to highlight, copied from the quote), who, role, when',
    needs: ["quote", "who"],
    said: (g) => [g.role, g.when],
    // Two cards with different words aren't a repeat.
    state: (g) => plain(g.quote),
  },
  redact: {
    what: "a passage from a document with words blacked out; the bar slides off and the hidden words show, highlighted",
    places: ["full", "side", "corner"],
    fields: 'text (the document\'s own words, as the shot shows or the narrator reads them, with the few words to reveal in [[double brackets]] and the rest of the sentence around them), source (the document), label',
    needs: ["text"],
    said: () => [],
  },
  web: {
    what: "names on cards joined by lines that draw in turn: a chain (each owned by, paid by or behind the next) or one name with the rest around it",
    places: ["full", "side", "corner"],
    fields: 'label, shape ("chain" or "hub"), items: [{ name, role (a few words), link (the line to the next in a chain, words copied from the narration: "owned by"), key }] (two to seven; in a hub the first is the middle)',
    needs: ["items"],
    said: (g) => (g.items ?? []).map((i) => i.role),
    names: (g) => (g.items ?? []).map((i) => i.name),
  },
  sum: {
    what: "a sum worked out a line at a time, a rule drawing under it and the result landing",
    places: ["side", "full", "corner"],
    fields: 'label, lines: [{ op ("+", "-", "×", "÷"; none on the first), value, what }] (two to five), result: { value, what }',
    needs: ["lines", "result"],
    said: (g) => [...(g.lines ?? []).map((l) => l.value), g.result?.value],
  },
  fees: {
    what: "a receipt printing charges a line at a time, the key one highlighted, a running count ('3 FEES') in the corner; lines can be crossed out after, for what it should cost",
    places: ["side", "full", "corner"],
    fields: 'label (what the receipt is for, "ONE SEAT, RESOLD"), lines: [{ text (what the charge is, a few words), amount (only when the narration gives one), key (true for the one that matters), struck (true to cross it out once all have printed) }] (two to six), count (the word after the running count, "FEES"; leave it out for no count), total: { text, amount } (only when the narration gives one), note',
    needs: ["lines"],
    said: (g) => [g.total?.amount],
    // A receipt adds up what the narration has given so far: a line may come from the shot before.
    saidSoFar: (g) => (g.lines ?? []).map((l) => l.amount),
  },
  ticket: {
    what: "a concert ticket: one ticket with its face price, a stamp slammed on it and its resale price tagged on; or (shape \"stack\") a pile of tickets dealt out while the count rolls up, a limit line through it and the tickets past the limit in red",
    places: ["side", "full", "corner"],
    fields: 'one ticket: event (what it\'s for, as the narration names it), when, price (its face value, only when said), stamp (one or two words: "SOLD OUT", "RESOLD"), resale (what it resold for, only when said: "$900" or words like "3–4× FACE VALUE"), label, note. A pile: shape "stack", value (the count said, "273 TICKETS"), limit (the purchase limit said, a number), label, note',
    needs: [],
    said: (g) => [g.event, g.when, g.price, g.resale, g.value, g.limit == null ? null : String(g.limit)],
  },
  record: {
    what: "a record card with a few labelled fields (someone's file, account, loan or policy): the one that changes is struck through and the new value lands under it, then a small stamp. With a second card, the same record held in two places. It can come back through a video",
    places: ["full", "side"],
    fields: 'title (what kind of record, "PRESCRIPTION FILE"), label, fields: [{ name ("PHARMACY"), value (as the narration names it, or "YOU"), to (the new value, only when this shot says it changes, at most one field) , holder (true on the field that says who has the record, when nothing changes) }] (two to four), stamp (one or two words: "TRANSFERRED", at most 14 letters), second: { title, value (who else holds it) } (only when the narration says it landed in two places), example (false only when it is a real document; otherwise the card says EXAMPLE), note. Never invent a patient, a drug, a date or an account number',
    needs: ["fields"],
    said: (g) => [...(g.fields ?? []).flatMap((f) => [f.value, f.to]), g.stamp, g.second?.value],
    names: (g) => [...(g.fields ?? []).map((f) => f.to), g.second?.value],
    state: (g) => [...(g.fields ?? []).map((f) => `${f.value}>${f.to ?? ""}`), g.second?.value ?? ""].join("|"),
  },
  radius: {
    what: "rings of distance drawing outward from a place, each with the share or count the narration gives for it, the one that matters in amber. For how far people have to go: closures, access, deserts",
    places: ["full", "side"],
    fields: 'label, center (what is in the middle: "THE CLOSED STORE"), rings: [{ distance ("2 MILES", as said), value (the share or count said for it: "≈ 2 IN 3", "14 STORES"), what (a few words: "sent files within 2 miles"), key (true for the one that matters), beyond (true when the value is for past that distance, not inside it; only the last ring) }] (one to four, nearest first), note',
    needs: ["rings"],
    said: (g) => (g.rings ?? []).flatMap((r) => [r.distance, r.value, r.what]),
    state: (g) => (g.rings ?? []).map((r) => `${r.distance}:${r.value ?? ""}`).join("|"),
  },
  dollar: {
    what: "a dollar bill sliced into where each part of it goes, the one that matters lifting out in amber",
    places: ["full", "side"],
    fields: 'label, note, parts: [{ name, share (cents of the dollar) }] (two to six, adding up to 100), key (the index of the part that matters)',
    needs: ["parts"],
    said: (g) => (g.parts ?? []).map((p) => `${p.share}`),
  },
  product: {
    what: "a real product (a photo of it, cut out) cut into slices, each as deep as its share of the price, sliding out with what it comes to and who gets it; a slice can stay dark under a question mark, and a share of nothing is an empty slot. Only for a video with a product photo. It can come back through a video, the next shot included, each time with more of it named",
    places: ["full", "side"],
    fields: 'label, total (the price, "$5", only when the shot says it), note, parts: [{ share (percent of the price, as the narration or its sources give it; 0 for a party that gets nothing), name (who gets it, as the narration names them), value ("$1.45", "≈ $1", "$0", as strong as it\'s said), cue (two to four words copied from the shot\'s narration where this slice is named, so it comes out then), key (true for the one that matters), open (true for a slice not explained yet: dark, with a question mark), now (true for the ones that land in this shot; their amounts must be said in it; the rest may have been said earlier) }] (two to six, top to bottom, adding up to 100; a part with only a share is left whole). Coming back, keep the same parts in the same order; still: true when nothing new lands, only a different key',
    needs: ["parts"],
    said: (g) => landingParts(g).map((p) => p.value),
    // Said by now is enough for the price and the slices that were named before.
    saidSoFar: (g) => [g.total, ...(g.parts ?? []).filter((p) => !landingParts(g).includes(p)).map((p) => p.value)],
    // The same product is new again once more of it is named, even in the shot right after.
    state: (g) => (g.parts ?? []).map((p) => `${p.share}${p.open ? "?" : ""}${p.name ?? ""}${p.value ?? ""}${p.key ? "*" : ""}`).join("|"),
    follows: true,
    picture: true,
  },
  drawing: {
    what: "a drawn, moving scene of plain figures doing what the narration says, each step on its own words. For a process or an action no photo shows. It can carry on from one shot into the next, and can come in partway through a shot, after its photo",
    places: ["full"],
    fields: 'act, steps: [{ do, cue (two to four words copied from the shot\'s narration, where this step happens), item, group }] (one to eight, in the order said), before (the steps an earlier shot already played, without cues, so the scene carries on from there). The acts, with their steps and own fields: "shop", a shopper where cameras ring things up (scan, take, back, decide, cart, leave, receipt; take, back and cart name an item: "sandwich", "drink" or "box"); "review", a person checking a recorded clip (unsure, person, play, settle, few; item, sure, verdict, few, by); "swap", registers replaced by gates (registers, gates, scan); "train", people labelling video for a model (label, synthetic, learn); "loop", checked clips going back into the model (feed, improve, rarer, down; few, by); "jobs", teaching the machine beside checking it (teach, check); "grow", a small store becoming a big one, its cameras multiplying (bigger, shelves, cameras; label); "stores", storefronts going dark by group (count, dark with its group from 0, still; value, label, groups: [{ name, count }], still, source); "carts", smart carts in, gates out (roll, see, out; few, by); "tags", items read by radio (tag, read, without); "breakroom", a warehouse worker buying a snack at work (few, walk, take, receipt; few, by); "places", a stadium and a breakroom full of people already (crowd, workforce, line); "street", a store people walk past (open, win, verdict; verdict with | between lines, by, label for the sign); "deal", what a shopper gets against what it takes (get, cost, more, ask; get, cost, more, ask); "close", a store\'s lights going out (closed; label); "tally", two counts side by side, a square each, then a stamp and an empty chair at a live screen (sales, reviews, dispute, live; left and right: { count, text }, source, answer); "blame", people behind cameras beside shut stores (people, sank); "tower", a small shop at the foot of an office tower (shop, tower; label, sign); "sense", cameras over a shelf and sensors in it (cameras, sensors); "phone", what wasn\'t needed struck out, then a receipt on a phone (line, scanner, cashier, receipt; app, items); "skip", a shopping trip losing its checkout (chain, skip); "visits", many shoppers, a few marked for a check (visits, quote, few, unsure; quote, who, note); "years", a store for each year until the last goes dark (years, why; from, to, ask); "basket", a few things beside a full cart (few, full); "call", a video call telling staff it\'s their last day, what they lose struck out, the tiles going dark (call, last, severance, benefits, dark; label for the speaker\'s tile, shown as a microphone); "rent", a store whose rent comes every month whether anyone comes in: debt shrinking, the stores kept, a rent envelope each month, a shopper with a balloon walking past (debt, stores, rent, walk); "piles", a company sold in two piles, its building to one and its sign to the other (piles, stores, name; sign, left, right); "carry", carries on from piles: the name pile and a business go off together while the stores stay with their rent (name, wholesale, stay, rent; sign, left, right, box, buyer); "auction", a wall of leases, paddles up on some and the rest drawing no bid, each count rolling up (bid, none; bid and none: the two counts, label); "lease", what a lease is: the landlord holds the building\'s key, a tenant signs for a set rent, a set number of years, one exact space (own, sign, rent, years, space); "fork", a lease in bankruptcy sold to a buyer who pays the estate and then the landlord, or rejected and handed back dark (fork, keep, reject, estate, landlord; left, right for the two ways); "room", a space too big: small tenants look in, read the terms, walk away (size, terms, away); "landlord", a store handed back: the key drops to the landlord, a For lease sign goes up, the landlord waits (back, sign; label, note); "split", a big empty store cut into three, two lit with tenants coming, one still empty (cut, tenants, empty; label for the lit ones\' signs); "wholesale", a warehouse trucking goods to its own store and to shops around the world (load, stock, world; name, store, label); "party", party things gathered from shelves while a printer rolls out a banner with a graduate on it (balloons, plates, banner, printer; label); "bring", two companies\' parts meeting in one store, a coin between them under a question mark (name, products, building, floor, website, pays; left, right, sign); "cord", what a home isn\'t paying for: a cord from it to a far-off data center, cut, then a blank price tag at its door (cord, cut, tag; left, right); "without", an auction worked out again without the data centers: the running ones lift off the stack, then the planned ones, and the cost sinks (stack, running, planned, cost; label for the meter); "sameprice", a big buyer and small ones paying the same price per unit (big, price, same; left, right, label for the tags); "standby", what capacity is: an idle plant signs a promise, months pass, it runs at the peak (idle, promise, ahead, peak; label for the paper); "oneprice", how a forecast becomes one price: demand fills a board, utilities add planned data centers, plants bid from the lowest up, one price lands on every block, the plants collect; it carries on across shots, and any of its steps can be left out (board, planned, need, bids, price, local, every, collect, unbuilt; label, left for who adds the planned ones, note for a place with its own price); "samehouse", a home using the same power two years running, then a new price on it (house, same, nothing, price; left and right for the years); "cushion", spare supply running out until a nudge swings the price (retire, margin, less, gone, swing; label); "zone", a place with too few power lines in, its own plants out of the auction, its price climbing (limit, full, missing, climb; label for the place, note); "build", a high price as a signal to build: a flag, empty lots, a question, then only some built (flag, lots, ask, short; label for the flag, note); "spread", a year\'s cost, June to May, moved out of its summer and winter months onto fall and spring, the total the same (year, fall, spring, skip, when, hit, total; label for what each month carries, note for the total). Never as a picture of a real person, or of people a source describes by where they live',
    needs: ["act", "steps"],
    said: (g) => [g.few, g.verdict, g.value, g.still, g.ask, g.bid, g.none, ...((g.steps ?? []).some((s) => s.do === "reviews") ? [g.right?.text] : []), ...(g.groups ?? []).map((x) => String(x.count))],
    state: (g) => [g.act, ...[...(g.before ?? []), ...(g.steps ?? [])].map((s) => `${s.do}${s.item ?? s.group ?? ""}`)].join("|"),
    follows: true,
    // It fills its shot, to the cut.
    holds: true,
  },
  price: {
    what: "a price tag swinging in on its string, its price ticking from the old to the new",
    places: ["corner", "side", "full", "lower"],
    fields: 'from ("$3.49"), value ("$5.69"), label, note',
    needs: ["from", "value"],
    said: (g) => [g.from, g.value],
  },
  arrow: {
    what: "a big stock-chart arrow drawing itself up or down across the picture, the change landing at its head",
    places: ["over", "side", "corner", "full"],
    fields: 'value (the change, "-62%", "+$1.2B"), direction ("up" or "down"), label, note',
    needs: ["value"],
    said: (g) => [g.value],
  },
};

// A product's slices that land in this shot: the ones marked `now`, all of them when
// none is, or none when it's only shown again (`still`).
export function landingParts(g) {
  const parts = (g.parts ?? []).filter((p) => p.open || p.value);
  return g.still ? [] : parts.some((p) => p.now) ? parts.filter((p) => p.now) : parts;
}

// The graphics for a prompt: one line each, with places and fields.
export function catalogText() {
  const rule = "In every graphic with parts (items, lines, rings, parts), each part lands as the narration names it: by its number, date or name, or by its own `cue` (two to four words copied from the shot's narration) when it's said in other words.\n";
  return rule + Object.entries(GRAPHICS)
    .map(([name, k]) => `- **${name}**: ${k.what}. Places: ${k.places.join(", ")}. Fields: ${k.fields}.`)
    .join("\n");
}

const NUMBER = /\d[\d,]*(\.\d+)?/g;
const numbersOf = (text) => (String(text ?? "").match(NUMBER) ?? []).map((m) => Number(m.replace(/,/g, "")));
// The first amount in a text at its scale, for sums: "200 MILLION" → 200,000,000,
// "$1.2 BILLION" and "$1.2B" → 1,200,000,000, "$6" → 6. Read without the scale, a
// right sum read as wrong: 200 MILLION × $6 = $1.2 BILLION (2026-12-17).
const SCALE = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 };
const amountOf = (text) => {
  const m = String(text ?? "").match(/(\d[\d,]*(?:\.\d+)?)\s*(thousand|million|billion|trillion|bn|[kmbt])?(?![a-z])/i);
  return m ? Number(m[1].replace(/,/g, "")) * (m[2] ? SCALE[m[2].toLowerCase()] : 1) : undefined;
};
// A year is four bare digits from 1800 to 2100, not money, a share or a count with a comma ("$2,000").
const yearsIn = (text) => (String(text ?? "").match(/(?<![$\d,.])\b(1[89]\d\d|20\d\d|2100)\b(?![\d,.%])/g) ?? []).map(Number);
const plain = (text) => String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * What's wrong with a graphic's fields, before anything is checked against the
 * narration, or null: an unknown kind, a place it can't go, a field it needs,
 * a sum that doesn't add up, a dollar that isn't 100 cents.
 */
// What each drawn scene's figures can do (remotion/graphics/drawing.jsx,
// drawing-acts.jsx, drawing-opening.jsx, drawing-deals.jsx and drawing-grid.jsx).
export const DRAWN = {
  shop: ["scan", "take", "back", "decide", "cart", "leave", "receipt"],
  review: ["unsure", "person", "play", "settle", "few"],
  swap: ["registers", "gates", "scan"],
  train: ["label", "synthetic", "learn"],
  loop: ["feed", "improve", "rarer", "down"],
  jobs: ["teach", "check"],
  grow: ["bigger", "shelves", "cameras"],
  stores: ["count", "dark", "still"],
  carts: ["roll", "see", "out"],
  tags: ["tag", "read", "without"],
  breakroom: ["few", "walk", "take", "receipt"],
  places: ["crowd", "workforce", "line"],
  street: ["open", "win", "verdict"],
  deal: ["get", "cost", "more", "ask"],
  close: ["closed"],
  tally: ["sales", "reviews", "dispute", "live"],
  blame: ["people", "sank"],
  tower: ["shop", "tower"],
  sense: ["cameras", "sensors"],
  phone: ["line", "scanner", "cashier", "receipt"],
  skip: ["chain", "skip"],
  visits: ["visits", "quote", "few", "unsure"],
  years: ["years", "why"],
  basket: ["few", "full"],
  call: ["call", "last", "severance", "benefits", "dark"],
  rent: ["debt", "stores", "rent", "walk"],
  piles: ["piles", "stores", "name"],
  carry: ["name", "wholesale", "stay", "rent"],
  auction: ["bid", "none"],
  lease: ["own", "sign", "rent", "years", "space"],
  fork: ["fork", "keep", "reject", "estate", "landlord"],
  room: ["size", "terms", "away"],
  landlord: ["back", "sign"],
  split: ["cut", "tenants", "empty"],
  wholesale: ["load", "stock", "world"],
  party: ["balloons", "plates", "banner", "printer"],
  bring: ["name", "products", "building", "floor", "website", "pays"],
  cord: ["cord", "cut", "tag"],
  without: ["stack", "running", "planned", "cost"],
  sameprice: ["big", "price", "same"],
  standby: ["idle", "promise", "ahead", "peak"],
  oneprice: ["board", "planned", "need", "bids", "price", "local", "every", "collect", "unbuilt"],
  samehouse: ["house", "same", "nothing", "price"],
  cushion: ["retire", "margin", "less", "gone", "swing"],
  zone: ["limit", "full", "missing", "climb"],
  build: ["flag", "lots", "ask", "short"],
  spread: ["year", "fall", "spring", "skip", "when", "hit", "total"],
};

export function specProblem(kind, place, g) {
  const k = GRAPHICS[kind];
  if (!k) return `no graphic called "${kind}"`;
  if (!k.places.includes(place)) return `a ${kind} can't go ${place} (only ${k.places.join(", ")})`;
  if (!g || typeof g !== "object") return "no fields";
  for (const field of k.needs) {
    const v = g[field];
    if (v == null || v === "" || (Array.isArray(v) && v.length < (field === "steps" ? 1 : 2) && field !== "result")) return `no ${field}`;
  }
  if (kind === "stamp" && String(g.value).length > 14) return "a stamp's words are longer than 14 letters";
  if (kind === "redact" && !/\[\[.+?\]\]/.test(g.text)) return "nothing in [[double brackets]] to reveal";
  if (kind === "redact" && String(g.text).replace(/\[\[.+?\]\]/, "").trim().split(/\s+/).filter(Boolean).length < 4) return "a redaction needs the passage around its hidden words, not only them";
  if (kind === "icons" && !["person", "store", "house", "car", "dollar", "square"].includes(g.icon)) return `no icon called "${g.icon}"`;
  if (kind === "sum") {
    const first = amountOf(g.lines[0].value);
    let total = first;
    for (const l of g.lines.slice(1)) {
      const n = amountOf(l.value);
      if (n == null || total == null) return "a line of the sum has no number";
      total = { "+": total + n, "-": total - n, "−": total - n, "×": total * n, x: total * n, "÷": total / n, "/": total / n }[String(l.op ?? "+").trim()] ?? NaN;
    }
    const result = amountOf(g.result.value);
    if (!(Math.abs(total - result) <= Math.max(0.5, Math.abs(result) * 0.01))) return `the sum doesn't add up (${total} shown as ${g.result.value})`;
  }
  if (kind === "fees" && g.total?.amount && g.lines.every((l) => numbersOf(l.amount).length)) {
    const total = g.lines.filter((l) => !l.struck).reduce((s, l) => s + numbersOf(l.amount)[0], 0);
    const shown = numbersOf(g.total.amount)[0];
    if (!(Math.abs(total - shown) <= Math.max(0.5, Math.abs(shown) * 0.01))) return `the fees don't add up (${total} shown as ${g.total.amount})`;
  }
  if (kind === "ticket" && g.shape === "stack" && !numbersOf(g.value).length && !numbersOf(g.limit).length) return "a pile of tickets needs a value or a limit";
  if (kind === "ticket" && g.shape !== "stack" && !g.event) return "no event";
  if (kind === "ticket" && String(g.stamp ?? "").length > 14) return "a ticket's stamp is longer than 14 letters";
  if (kind === "manifest" && g.items.some((i) => !i.name)) return "a line of the manifest has no name";
  if (kind === "manifest" && g.items.some((i) => i.now && !i.to && !i.open)) return "a line lands with nowhere to have gone";
  if (kind === "record") {
    if (g.fields.length < 2 || g.fields.length > 4) return "a record has two to four fields";
    if (g.fields.some((f) => !f.name || !f.value)) return "a field of the record is blank";
    if (g.fields.filter((f) => f.to).length > 1) return "only one field of a record changes at a time";
    if (String(g.stamp ?? "").length > 14) return "a record's stamp is longer than 14 letters";
    if (g.second && !g.second.value) return "the second record doesn't say who holds it";
  }
  if (kind === "drawing") {
    const steps = DRAWN[g.act];
    if (!steps) return `no drawn scene called "${g.act}"`;
    const odd = [...g.steps, ...(g.before ?? [])].find((s) => !steps.includes(s.do));
    if (odd) return `a drawn ${g.act} has no step "${odd.do}"`;
    if (g.act === "shop" && [...g.steps, ...(g.before ?? [])].some((s) => ["take", "back", "cart"].includes(s.do) && !s.item)) return "a step names no item";
  }
  if (kind === "radius") {
    if (!g.rings.length || g.rings.length > 4) return "a radius has one to four rings";
    const miles = g.rings.map((r) => numbersOf(r.distance)[0]);
    if (miles.some((n) => n == null)) return "a ring has no distance";
    if (miles.some((n, i) => i && n <= miles[i - 1])) return "the rings aren't nearest first";
    if (g.rings.some((r, i) => r.beyond && i < g.rings.length - 1)) return "only the last ring can be past its distance";
  }
  if (kind === "product") {
    if (g.parts.length > 6) return "more than six slices";
    if (g.parts.some((p) => !(Number(p.share) >= 0))) return "a slice has no share";
    if (g.parts.some((p) => !p.open && Boolean(p.name) !== Boolean(p.value))) return "a slice needs both who gets it and what it comes to";
    const percent = g.parts.reduce((s, p) => s + Number(p.share), 0);
    if (Math.abs(percent - 100) > 1) return `the slices add to ${percent} percent, not 100`;
    // A slice's amount and its depth say the same thing.
    const total = numbersOf(g.total)[0];
    const off = total && g.parts.find((p) => p.value && numbersOf(p.value).length && Math.abs((numbersOf(p.value)[0] / total) * 100 - Number(p.share)) > 2);
    if (off) return `${off.value} of ${g.total} isn't ${off.share} percent`;
  }
  if (kind === "dollar") {
    const cents = g.parts.reduce((s, p) => s + Number(p.share), 0);
    if (Math.abs(cents - 100) > 1) return `the dollar's parts add to ${cents} cents, not 100`;
  }
  return null;
}

/**
 * What a graphic shows that the narration hasn't said, or null. `numberSaid(n)`
 * tells whether a number is said in its shot (`numberSaidSoFar(n)`: by its shot's
 * end, for what a graphic has shown before), `yearSaid(n)` whether a year is
 * said anywhere in the video, `named(name)` whether the narration has named a
 * name by the time it shows, and `text` is the words the viewer hears and sees
 * in the shot (its narration and any page it shows), which a quote or a
 * document's passage must come from.
 */
export function truthProblem(kind, g, { numberSaid, numberSaidSoFar = () => false, yearSaid, named, text }) {
  const k = GRAPHICS[kind];
  // Its own numbers, and any in its caption and note.
  for (const shown of [...(k.said?.(g) ?? []), g.label, g.note].filter((x) => x != null)) {
    const years = yearsIn(shown);
    for (const n of years) if (!yearSaid(n)) return `${n} isn't said in the video`;
    for (const n of numbersOf(shown).filter((x) => !years.includes(x))) if (!numberSaid(n)) return `"${shown}" isn't said in the shot`;
  }
  for (const year of k.years?.(g) ?? []) {
    for (const n of yearsIn(year)) if (!yearSaid(n)) return `${year} isn't said in the video`;
  }
  for (const name of (k.names?.(g) ?? []).filter(Boolean)) if (!named(name)) return `"${name}" isn't named in the narration`;
  for (const shown of (k.saidSoFar?.(g) ?? []).filter((x) => x != null)) {
    for (const n of numbersOf(shown)) if (!(numberSaid(n) || numberSaidSoFar(n))) return `"${shown}" isn't said by then`;
  }
  const heard = plain(text);
  // What joins two names in a web ("owned by") is the narration's own words, not a guess.
  if (kind === "web") for (const it of g.items ?? []) if (it.link && !heard.includes(plain(it.link))) return `"${it.link}" isn't the narration's own words`;
  if (kind === "quote" && !heard.includes(plain(g.quote))) return "the quote isn't the narration's own words";
  if (kind === "redact") {
    if (!heard.includes(plain(String(g.text).replace(/\[\[|\]\]/g, "")))) return "the passage isn't the document's or the narration's own words";
    const hidden = String(g.text).match(/\[\[(.+?)\]\]/)[1];
    for (const n of numbersOf(hidden)) if (!numberSaid(n)) return `"${hidden}" isn't said in the shot`;
  }
  return null;
}

// One sample of each graphic (two for the ones with a second way of moving), for
// the preview sheet (src/graphics-library.mjs) and the tests. `place` is where it
// usually goes. Figures marked "sample" are made up; the rest are from a published video.
export const SAMPLES = [
  { id: "drawing", what: "Drawn scene: a shopper picks things up, puts one back, and the store works it out", g: { kind: "drawing", place: "full", act: "shop", before: [{ do: "scan" }], steps: [{ do: "take", item: "sandwich", on: 0.5 }, { do: "take", item: "drink", on: 1.4 }, { do: "back", item: "drink", on: 2.6 }] } },
  { id: "drawing-review", what: "Drawn scene: a person checks a recorded clip and settles the receipt", g: { kind: "drawing", place: "full", act: "review", item: "drink", sure: ["sandwich"], steps: [{ do: "unsure", on: 0.3 }, { do: "person", on: 0.9 }, { do: "play", on: 1.6 }, { do: "settle", on: 3.6 }] } },
  { id: "drawing-call", what: "Drawn scene: a video call telling the staff it's their last day", g: { kind: "drawing", place: "full", act: "call", steps: [{ do: "call", on: 0 }, { do: "last", on: 0.8 }, { do: "severance", on: 1.8 }, { do: "benefits", on: 2.6 }] } },
  { id: "drawing-rent", what: "Drawn scene: the debt shrinks, the stores stay, rent comes every month", g: { kind: "drawing", place: "full", act: "rent", steps: [{ do: "debt", on: 0.2 }, { do: "stores", on: 1.0 }, { do: "rent", on: 1.6 }, { do: "walk", on: 2.4 }] } },
  { id: "drawing-piles", what: "Drawn scene: a company sold in two piles, the stores and the name", g: { kind: "drawing", place: "full", act: "piles", sign: "Party City", steps: [{ do: "piles", on: 0.3 }, { do: "stores", on: 1.4 }, { do: "name", on: 2.6 }] } },
  { id: "drawing-carry", what: "Drawn scene: the name and a business go off together, the stores stay with their rent", g: { kind: "drawing", place: "full", act: "carry", sign: "Party City", box: "Amscan", buyer: "Ad Populum", steps: [{ do: "name", on: 0.3 }, { do: "wholesale", on: 1.0 }, { do: "stay", on: 2.0 }, { do: "rent", on: 3.0 }] } },
  { id: "drawing-auction", what: "Drawn scene: leases at auction, bids on some and none on the rest", g: { kind: "drawing", place: "full", act: "auction", bid: "251", none: "446", steps: [{ do: "bid", on: 0.3 }, { do: "none", on: 2.2 }] } },
  { id: "drawing-lease", what: "Drawn scene: what a lease is, from the landlord's key to one exact space", g: { kind: "drawing", place: "full", act: "lease", steps: [{ do: "sign", on: 0.4 }, { do: "rent", on: 1.3 }, { do: "years", on: 2.3 }, { do: "space", on: 3.3 }] } },
  { id: "drawing-fork", what: "Drawn scene: a lease sold to a buyer, or handed back to the landlord", g: { kind: "drawing", place: "full", act: "fork", steps: [{ do: "fork", on: 0.1 }, { do: "keep", on: 0.7 }, { do: "reject", on: 1.8 }, { do: "estate", on: 2.8 }, { do: "landlord", on: 3.5 }] } },
  { id: "drawing-room", what: "Drawn scene: a space too big, tenants look in and walk away", g: { kind: "drawing", place: "full", act: "room", steps: [{ do: "size", on: 1.0 }, { do: "terms", on: 2.0 }, { do: "away", on: 2.9 }] } },
  { id: "drawing-landlord", what: "Drawn scene: the key goes back to the landlord, a For lease sign goes up", g: { kind: "drawing", place: "full", act: "landlord", steps: [{ do: "back", on: 0.4 }, { do: "sign", on: 2.0 }] } },
  { id: "drawing-split", what: "Drawn scene: a big store cut into three, two with tenants coming, one empty", g: { kind: "drawing", place: "full", act: "split", steps: [{ do: "cut", on: 0.3 }, { do: "tenants", on: 1.6 }, { do: "empty", on: 3.0 }] } },
  { id: "drawing-wholesale", what: "Drawn scene: a warehouse trucks goods to its own store and shops around the world", g: { kind: "drawing", place: "full", act: "wholesale", name: "Amscan", store: "Party City", steps: [{ do: "load", on: 0.1 }, { do: "stock", on: 0.9 }, { do: "world", on: 2.0 }] } },
  { id: "drawing-party", what: "Drawn scene: party things from the shelves, a banner from the printer", g: { kind: "drawing", place: "full", act: "party", steps: [{ do: "balloons", on: 0.3 }, { do: "plates", on: 1.3 }, { do: "banner", on: 2.3 }, { do: "printer", on: 3.5 }] } },
  { id: "drawing-bring", what: "Drawn scene: what each company brings to one store, and a question about who pays", g: { kind: "drawing", place: "full", act: "bring", left: "Party City", right: "Staples", steps: [{ do: "name", on: 0.2 }, { do: "products", on: 0.8 }, { do: "building", on: 1.5 }, { do: "floor", on: 2.1 }, { do: "website", on: 2.6 }, { do: "pays", on: 3.4 }] } },
  { id: "drawing-cord", what: "Drawn scene: a home isn't paying for a data center's servers", g: { kind: "drawing", place: "full", act: "cord", steps: [{ do: "cord", on: 0.3 }, { do: "cut", on: 1.6 }, { do: "tag", on: 2.6 }] } },
  { id: "drawing-without", what: "Drawn scene: data centers lift off the demand and the cost sinks", g: { kind: "drawing", place: "full", act: "without", label: "Auction cost", steps: [{ do: "stack", on: 0 }, { do: "running", on: 0.9 }, { do: "planned", on: 1.9 }, { do: "cost", on: 2.9 }] } },
  { id: "drawing-sameprice", what: "Drawn scene: a data center and homes pay the same price per megawatt", g: { kind: "drawing", place: "full", act: "sameprice", steps: [{ do: "big", on: 0.2 }, { do: "price", on: 1.2 }, { do: "same", on: 2.2 }] } },
  { id: "drawing-standby", what: "Drawn scene: a power plant promises to be ready, and runs at the peak", g: { kind: "drawing", place: "full", act: "standby", steps: [{ do: "idle", on: 0 }, { do: "promise", on: 0.5 }, { do: "ahead", on: 1.8 }, { do: "peak", on: 3.0 }] } },
  { id: "drawing-oneprice", what: "Drawn scene: a demand forecast becomes one price", g: { kind: "drawing", place: "full", act: "oneprice", before: [{ do: "board" }, { do: "planned" }], steps: [{ do: "need", on: 0.2 }, { do: "bids", on: 1.2 }, { do: "price", on: 2.7 }] } },
  { id: "drawing-oneprice-local", what: "Drawn scene: a place with few lines in gets its own price, then the price lands on every block", g: { kind: "drawing", place: "full", act: "oneprice", before: [{ do: "board" }, { do: "planned" }, { do: "need" }, { do: "bids" }, { do: "price" }], steps: [{ do: "local", on: 0.3 }, { do: "every", on: 2.0 }] } },
  { id: "drawing-oneprice-collect", what: "Drawn scene: utilities, the forecast, one price, and the plants collect", g: { kind: "drawing", place: "full", act: "oneprice", steps: [{ do: "planned", on: 0.1 }, { do: "board", on: 0.9 }, { do: "price", on: 2.0 }, { do: "every", on: 2.3 }, { do: "collect", on: 3.0 }] } },
  { id: "drawing-oneprice-unbuilt", what: "Drawn scene: every block pays, before the planned data centers exist", g: { kind: "drawing", place: "full", act: "oneprice", before: [{ do: "board" }], steps: [{ do: "planned", on: 0.2 }, { do: "every", on: 1.8 }, { do: "unbuilt", on: 2.9 }] } },
  { id: "drawing-samehouse", what: "Drawn scene: a home using the same electricity, at a new price", g: { kind: "drawing", place: "full", act: "samehouse", left: "2024", right: "2025", steps: [{ do: "house", on: 0 }, { do: "same", on: 0.6 }, { do: "nothing", on: 1.9 }, { do: "price", on: 3.0 }] } },
  { id: "drawing-cushion", what: "Drawn scene: spare supply runs out and the price swings", g: { kind: "drawing", place: "full", act: "cushion", steps: [{ do: "retire", on: 0.2 }, { do: "margin", on: 1.2 }, { do: "less", on: 1.9 }, { do: "gone", on: 2.7 }, { do: "swing", on: 3.2 }] } },
  { id: "drawing-zone", what: "Drawn scene: a place with too few power lines in, its price climbing", g: { kind: "drawing", place: "full", act: "zone", label: "Baltimore's zone", steps: [{ do: "limit", on: 0.1 }, { do: "full", on: 1.1 }, { do: "missing", on: 2.0 }, { do: "climb", on: 2.9 }] } },
  { id: "drawing-build", what: "Drawn scene: a high price as a signal to build, and only some built", g: { kind: "drawing", place: "full", act: "build", steps: [{ do: "flag", on: 0 }, { do: "lots", on: 0.9 }, { do: "ask", on: 1.8 }, { do: "short", on: 2.7 }] } },
  { id: "drawing-spread", what: "Drawn scene: a year's cost moves out of summer and winter into six months, the total the same", g: { kind: "drawing", place: "full", act: "spread", steps: [{ do: "year", on: 0 }, { do: "fall", on: 0.7 }, { do: "spring", on: 1.5 }, { do: "skip", on: 2.4 }, { do: "hit", on: 2.7 }, { do: "total", on: 3.0 }] } },
  { id: "counter", what: "Counter: an odometer rolling up to the number", g: { kind: "counter", place: "lower", value: "42 STORES", label: "Mickey's, across Ohio", note: "In business for more than four decades" } },
  { id: "trend", what: "Trend line: a real series climbing, the end number landing at its tip (planned ones draw only the two numbers said; a series takes points by hand)", g: { kind: "trend", place: "side", from: "0.6%", value: "17.9%", tone: "amber", label: "Online share of US retail", note: "Census Bureau, 1999 to 2026", points: [["1999", 0.6], ["2002", 1.6], ["2008", 3.6], ["2020", 16.1], ["2026", 17.9]] } },
  { id: "trend-crash", what: "Trend line, falling", g: { kind: "trend", place: "corner", direction: "down", from: "100", value: "38", label: "Shoppers, indexed", note: "Sample figures" } },
  { id: "money", what: "Money stack: bills landing to the amount", g: { kind: "money", place: "corner", value: "$400K", label: "Judgment against Buc-ee's", note: "Nebraska, 2018" } },
  { id: "money-drain", what: "Money draining: the stack lifts off and flies away", g: { kind: "money", place: "side", direction: "down", value: "$850K", label: "Consent judgment", note: "Each side paid its own legal fees" } },
  { id: "share", what: "Share: a ring filling to a part of the whole", g: { kind: "share", place: "corner", value: "18%", label: "Of US retail is online", note: "Census Bureau, 2026" } },
  { id: "calendar", what: "Calendar: days crossed off to the count", g: { kind: "calendar", place: "corner", value: "47 DAYS", label: "From lawsuit to first store" } },
  { id: "calendar-years", what: "Calendar, years: pages flipping through the years", g: { kind: "calendar", place: "side", pages: ["2006", "2009", "2017", "2018"], value: "12 YEARS", label: "From application to ruling" } },
  { id: "clock", what: "Clock: the hands sweeping through the time said", g: { kind: "clock", place: "corner", value: "4 DAYS", turns: 4, label: "Of trial testimony" } },
  { id: "timeline", what: "Timeline: dates landing on a ribbon, the key one in amber", g: { kind: "timeline", place: "full", seconds: 2.4, label: "The Bucky's case", items: [{ when: "2006", what: "Bucky's applies for its trademark" }, { when: "2009", what: "The two sign a co-existence deal" }, { when: "2017", what: "Buc-ee's sues anyway" }, { when: "2018", what: "The court rules against Buc-ee's", key: true }] } },
  { id: "versus", what: "Versus: two sides as bars, head to head", g: { kind: "versus", place: "side", label: "Stores in Ohio when the suit was filed", items: [{ name: "Mickey's", value: "42" }, { name: "Buc-ee's", value: "0" }] } },
  { id: "icons", what: "Icon grid: one icon a unit, filling in", g: { kind: "icons", place: "side", icon: "store", value: "42 STORES", label: "Mickey's in Ohio" } },
  { id: "stamp", what: "Stamp: a verdict slammed onto the shot", g: { kind: "stamp", place: "over", value: "SUED", spot: [0.5, 0.45], note: "February 2026" } },
  { id: "icons-percent", what: "Icon grid as a share: a hundred squares, the share filled", g: { kind: "icons", place: "full", icon: "square", value: "18%", of: 100, label: "Of US retail is online", note: "Census Bureau, 2026: each square is 1%" } },
  { id: "quote", what: "Quote card: the words in a line at a time, the key ones highlighted; full screen, a photo beside it", g: { kind: "quote", place: "full", seconds: 2.2, quote: "No likelihood of confusion will result.", key: "No likelihood of confusion", who: "The 2009 co-existence agreement", role: "Signed by Buc-ee's and Bucky's", photo: "$PHOTO" } },
  { id: "sum", what: "Calculation: a sum worked out a line at a time, the result landing", g: { kind: "sum", place: "side", seconds: 2.4, label: "One month, sample figures", lines: [{ value: "$2,000", what: "rent" }, { op: "+", value: "$400", what: "utilities" }, { op: "+", value: "$300", what: "insurance" }], result: { value: "$2,700", what: "a month" } } },
  { id: "fees", what: "Fee receipt: charges printing a line at a time, the count jumping in the corner", g: { kind: "fees", place: "side", seconds: 3, label: "One seat, sample charges", count: "FEES", lines: [{ text: "Booking fee", amount: "$9" }, { text: "Service fee", amount: "$14" }, { text: "Resale fee", amount: "$31", key: true }], total: { text: "Fees", amount: "$54" }, note: "Sample figures" } },
  { id: "fees-struck", what: "Fee receipt, crossed out: the lines that shouldn't be there struck, the count dropping", g: { kind: "fees", place: "full", seconds: 3, label: "One seat, two ways", count: "FEES", lines: [{ text: "Broker buys the ticket", struck: true }, { text: "Broker resells it", struck: true }, { text: "Fan buys it", key: true }], note: "Sample: one fee instead of three" } },
  { id: "ticket", what: "Ticket: one ticket, stamped, its price struck and the resale price tagged on", g: { kind: "ticket", place: "side", seconds: 3, event: "A sample tour", when: "Sample date", price: "$120", stamp: "SOLD OUT", resale: "$480", note: "Sample figures" } },
  { id: "ticket-stack", what: "Ticket pile: tickets dealt out to the count, the ones past the limit in red", g: { kind: "ticket", place: "full", shape: "stack", seconds: 3, value: "273 TICKETS", limit: 8, label: "One broker, one show, sample figures", note: "Sample figures" } },
  { id: "dollar", what: "Dollar split: a bill sliced into where it goes, one part lifting out", g: { kind: "dollar", place: "full", seconds: 2.4, label: "Where each dollar goes, sample figures", parts: [{ name: "Wages", share: 42 }, { name: "Goods", share: 31 }, { name: "Rent", share: 12 }, { name: "Other", share: 7 }, { name: "Profit", share: 8 }], note: "Profit: 8 cents of every dollar" } },
  { id: "product", what: "Product split: a product cut into slices, each as deep as its share of the price, the key one in amber", g: { kind: "product", place: "full", total: "$10", label: "Where the price of a sample box goes", note: "Sample figures", parts: [{ name: "The seller", value: "$2", share: 20 }, { name: "The factory", value: "$3", share: 30 }, { name: "Head office", value: "$5", share: 50, key: true }, { name: "The inventor", value: "$0", share: 0 }] } },
  { id: "product-open", what: "Product split, first time: one slice named, the rest dark", g: { kind: "product", place: "full", label: "Who gets the rest?", note: "Sample figures", parts: [{ name: "The seller", value: "≈ $2", share: 20, key: true, now: true }, { share: 80, open: true, now: true }] } },
  { id: "price", what: "Price tag: it swings in and the price ticks up (red) or down (green)", g: { kind: "price", place: "corner", from: "$3.49", value: "$5.69", label: "A gallon of gas", note: "Sample figures" } },
  { id: "arrow", what: "Arrow: a big stock-chart arrow drawing itself up or down, the change landing at its head", g: { kind: "arrow", place: "over", direction: "down", value: "-62%", label: "Mall visits since 2019", note: "Sample figures" } },
  { id: "counter-then", what: "Counter, then and now: an old sum, then the same in today's dollars", g: { kind: "counter", place: "side", value: "$4,000", then: "≈ $98,000 TODAY", label: "A sum from 1870", note: "Sample figures" } },
  { id: "streams", what: "Money streams: one sum splitting into streams, each as thick as its share", g: { kind: "streams", place: "full", seconds: 2.2, value: "$10M", label: "Where a tax break went", note: "Sample figures", items: [{ name: "The company", value: "$6.1M", key: true }, { name: "Road work", value: "$2.2M" }, { name: "Schools", value: "$1.1M" }, { name: "Fees", value: "$0.6M" }] } },
  { id: "redact", what: "Redaction reveal: the black bar slides off a document's hidden words", g: { kind: "redact", place: "full", seconds: 2.2, label: "What the filing kept quiet", source: "Sample filing, made up", text: "Under the agreement, the company expects the campus to draw [[about 300 megawatts]] from the grid once it is built out, a figure it asked the state to keep confidential." } },
  { id: "web", what: "Ownership web: a chain of names, the line drawing to the real owner", g: { kind: "web", place: "full", seconds: 2.4, label: "Who bought the land, sample names", items: [{ name: "Project Falcon LLC", role: "Bought the land", link: "owned by" }, { name: "A Delaware holding company", role: "Registered 2023", link: "set up on behalf of" }, { name: "The real buyer", role: "Named in 2024", key: true }] } },
  { id: "web-hub", what: "Ownership web, hub: one owner in the middle, the companies around it", g: { kind: "web", place: "side", shape: "hub", seconds: 2.2, label: "One owner, four shells", items: [{ name: "Parent company", role: "Sample names", key: true }, { name: "Shell company A" }, { name: "Shell company B" }, { name: "Shell company C" }, { name: "Shell company D" }] } },
  { id: "gauge", what: "Gauge: a needle swinging to the level, a red mark at the limit", g: { kind: "gauge", place: "corner", value: "68 MW", of: 100, limit: 50, limitLabel: "Permit cap", label: "Power the campus draws", note: "Sample figures" } },
  { id: "checklist", what: "Checklist: promises ticked as kept or crossed as broken", g: { kind: "checklist", place: "side", label: "The 2009 agreement", seconds: 2.4, items: [{ text: "No likelihood of confusion", kept: true }, { text: "Either may expand anywhere", kept: true }, { text: "2017: Buc-ee's sues anyway", kept: false }] } },
  { id: "checklist-open", what: "Checklist, not confirmed: an amber open circle for a promise neither kept nor broken", g: { kind: "checklist", place: "side", label: "Promised, sample items", seconds: 2.4, items: [{ text: "One account per person", kept: true }, { text: "IDs for resale sellers", kept: false }, { text: "Broker tool shut down", kept: null }] } },
  { id: "manifest", what: "Manifest: an inventory of what was left behind, each line tagged with where it went", g: { kind: "manifest", place: "full", label: "What the airline left, sample lines", items: [{ name: "Leased jets", to: "Back to their owners" }, { name: "Owned jets", to: "Its lenders", how: "At auction" }, { name: "Headquarters", to: "An investment firm", how: "At auction" }, { name: "Airport slots", to: "A rival airline" }, { name: "Emails and files", to: "Won, not delivered", open: true }, { name: "Loyalty points", to: "No taker", open: true }] } },
  { id: "manifest-blank", what: "Manifest, first time: every line still blank", g: { kind: "manifest", place: "side", label: "What the airline left", items: [{ name: "Leased jets" }, { name: "Owned jets" }, { name: "Headquarters" }, { name: "Airport slots" }, { name: "Emails and files" }, { name: "Loyalty points" }], note: "Sample lines" } },
  { id: "manifest-back", what: "Manifest, coming back: the earlier lines filled in, the new one landing", g: { kind: "manifest", place: "side", label: "What the airline left", items: [{ name: "Leased jets", to: "Back to their owners" }, { name: "Owned jets", to: "Its lenders" }, { name: "Headquarters", to: "An investment firm", now: true }, { name: "Airport slots" }, { name: "Emails and files" }, { name: "Loyalty points" }], note: "Sample lines" } },
  { id: "queue", what: "Queue: who's served first, front to back, the one that matters circled at the back", g: { kind: "queue", place: "full", label: "Who gets paid first, sample line", items: [{ name: "Plane's owner", icon: "company", gets: "Takes it back", served: true }, { name: "Secured lender", icon: "bank", gets: "Paid when it sells", served: true }, { name: "Points holders", icon: "person", gets: "Nothing yet", key: true, gap: true }] } },
  { id: "record", what: "Record: a file's holder struck through and rewritten, then stamped", g: { kind: "record", place: "full", title: "Loan file", label: "Your loan, sold", fields: [{ name: "Borrower", value: "You" }, { name: "Lender", value: "First bank", to: "Second bank" }, { name: "Payment due", value: "Every month" }], stamp: "Transferred", note: "Sample names" } },
  { id: "record-two", what: "Record, held twice: the same file landing in two places", g: { kind: "record", place: "full", title: "Loan file", label: "One loan, two lenders", fields: [{ name: "Borrower", value: "You" }, { name: "Lender", value: "First bank", holder: true }], second: { value: "Second bank" }, note: "Sample names" } },
  { id: "radius", what: "Radius: rings of distance from a closed place, each with its share, the far one dashed in amber", g: { kind: "radius", place: "full", label: "How far to the next branch, sample figures", center: "The closed branch", rings: [{ distance: "1 mile", value: "40%", what: "within 1 mile" }, { distance: "2 miles", value: "65%", what: "within 2 miles" }, { distance: "15 miles", value: "14 BRANCHES", what: "more than 15 miles away", key: true, beyond: true }] } },
];
