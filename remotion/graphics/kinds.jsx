// The library: every kind of graphic by name, as remotion/graphics/Graphic.jsx
// draws it. A new kind is a component here, and an entry and a sample in
// src/graphics-catalog.mjs (npm test checks they agree).
import { Calendar, Clock, Timeline } from "./time.jsx";
import { Checklist, Icons, Stamp, Versus } from "./compare.jsx";
import { Arrow, Counter, Gauge, Money, Share, Trend } from "./numbers.jsx";
import { Streams, Web } from "./links.jsx";
import { Dollar, Fees, Price, Quote, Redact, Sum } from "./cards.jsx";
import { Ticket } from "./tickets.jsx";
import { Manifest, Queue } from "./estate.jsx";
import { Product } from "./product.jsx";
import { Radius, Record } from "./access.jsx";
import { Drawing } from "./drawing.jsx";

export const KINDS = {
  counter: Counter,
  trend: Trend,
  money: Money,
  share: Share,
  calendar: Calendar,
  clock: Clock,
  timeline: Timeline,
  versus: Versus,
  icons: Icons,
  stamp: Stamp,
  checklist: Checklist,
  manifest: Manifest,
  queue: Queue,
  quote: Quote,
  sum: Sum,
  fees: Fees,
  ticket: Ticket,
  dollar: Dollar,
  product: Product,
  record: Record,
  radius: Radius,
  price: Price,
  arrow: Arrow,
  gauge: Gauge,
  streams: Streams,
  web: Web,
  redact: Redact,
  drawing: Drawing,
};
