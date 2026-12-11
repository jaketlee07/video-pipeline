// The library: every kind of graphic by name, as remotion/graphics/Graphic.jsx
// draws it. A new kind is a component here, and an entry and a sample in
// src/graphics-catalog.mjs (npm test checks they agree).
import { Calendar, Clock, Timeline } from "./time.jsx";
import { Checklist, Icons, Stamp, Versus } from "./compare.jsx";
import { Arrow, Counter, Gauge, Money, Share, Trend } from "./numbers.jsx";
import { Streams, Web } from "./links.jsx";
import { Dollar, Price, Quote, Redact, Sum } from "./cards.jsx";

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
  quote: Quote,
  sum: Sum,
  dollar: Dollar,
  price: Price,
  arrow: Arrow,
  gauge: Gauge,
  streams: Streams,
  web: Web,
  redact: Redact,
};
