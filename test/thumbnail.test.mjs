// The bold thumbnail devices: a claim the narration doesn't make comes off, ideas
// that won't fit are settled, and the layout keeps the corner YouTube covers clear.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LENGTH_BADGE, boxes, checkClaims, layout, loose, settle } from "../src/thumbnail.mjs";

const photo = { kind: "photo", file: "footage/store.jpg", width: 4000, height: 3000 };
const logo = { kind: "logo", file: "photos/rival-logo.png", width: 400, height: 420, cutout: true, light: false };
const images = [photo, logo];
const charts = [{ n: 1, scene: 7, kind: "line", headline: "SLIDE", title: "Sales", unit: "$M", points: [{ label: "2019", value: 40 }, { label: "2022", value: 31 }, { label: "2025", value: 9, display: "$9M" }] }];
const narration = "In 2018 the chain sued a rival over its moose. The judge said it was “not even close.” It lost, and paid four hundred thousand dollars.";

const idea = (extra = {}) => ({
  kicker: "",
  headline: "SUED OVER A MOOSE",
  accent: "MOOSE",
  style: "top",
  pictures: [{ image: 1, file: photo.file, subject: { x: 0.4, y: 0.5 }, label: null }],
  versus: false,
  logo: null,
  stamp: null,
  strike: null,
  arrow: null,
  number: null,
  chart: null,
  quote: null,
  heat: false,
  receipt: null,
  why: "",
  ...extra,
});

test("a quote stays only when it's word for word in the narration", () => {
  const kept = idea({ quote: { words: "Not even close", who: "The judge" } });
  assert.deepEqual(checkClaims(kept, narration), []);
  assert.ok(kept.quote);
  const made = idea({ quote: { words: "Not remotely close", who: "The judge" } });
  assert.equal(checkClaims(made, narration).length, 1);
  assert.equal(made.quote, null);
});

test("a stamp, strike or big number needs the narration's own words behind it", () => {
  const t = idea({
    stamp: { word: "SUED", on: "first", backing: "the chain sued a rival" },
    strike: { shape: "ban", on: "first", backing: "the rival was banned" },
    number: { text: "$400K", small: "", tone: "red", trend: "none", backing: "paid four hundred thousand dollars" },
  });
  const notes = checkClaims(t, narration);
  assert.ok(t.stamp && t.number);
  assert.equal(t.strike, null);
  assert.match(notes.join(), /ban circle dropped/);
});

test("words compare loosely: case, curly quotes and dashes aside", () => {
  assert.equal(loose("“Not even close.”"), loose('"not even close"'));
  assert.equal(loose("forty-two stores"), "forty two stores");
});

test("two pictures with a logo among them face off, with no room for tags", () => {
  const t = idea({ pictures: [{ image: 1, file: photo.file, subject: { x: 0.5, y: 0.4 }, label: { big: "10+", small: "", tone: "amber" } }, { image: 2, file: logo.file, subject: { x: 0.5, y: 0.5 }, label: null }] });
  const notes = settle(t, images, charts);
  assert.equal(t.versus, true);
  assert.equal(t.pictures[0].label, null);
  assert.match(notes.join(), /label dropped/);
});

test("one callout on the open side, and the extra marks past three go", () => {
  const t = idea({
    logo: { image: 2, file: logo.file },
    number: { text: "-97%", small: "", tone: "red", trend: "down", backing: "x" },
    stamp: { word: "SUED", on: "logo", backing: "x" },
    strike: { shape: "x", on: "first", backing: "x" },
    arrow: { on: "first", x: 0.5, y: 0.5, words: "" },
  });
  settle(t, images, charts);
  assert.ok(t.logo);
  assert.equal(t.number, null);
  assert.ok(t.stamp && t.strike);
  assert.equal(t.arrow, null);
});

test("a mark on a picture that isn't there moves to one that is", () => {
  const t = idea({ stamp: { word: "CLOSED", on: "second", backing: "x" } });
  settle(t, images, charts);
  assert.equal(t.stamp.on, "first");
});

test("the face-off's stamp lands on the card, clear of the video's length", () => {
  const t = idea({
    pictures: [{ image: 1, file: photo.file, subject: { x: 0.3, y: 0.4 }, label: null }, { image: 2, file: logo.file, subject: { x: 0.5, y: 0.5 }, label: null }],
    versus: true,
    stamp: { word: "SUED", on: "second", backing: "x" },
  });
  settle(t, images, charts);
  const props = layout(t, images, charts);
  assert.equal(props.cards.length, 1);
  assert.ok(props.versus);
  const card = props.cards[0];
  assert.ok(Math.abs(props.stamp.at[0] - card.at[0]) < 60, "the stamp sits on the card");
  for (const style of ["top", "none"]) {
    for (const extra of [
      { versus: true, stamp: { word: "BANKRUPT", on: "second", backing: "x" } },
      { number: { text: "-$400K", small: "PAID IN FEES", tone: "red", trend: "down", backing: "x" } },
      { chart: { chart: 1, point: 3, tone: "red" } },
      { logo: { image: 2, file: logo.file }, stamp: { word: "DENIED", on: "logo", backing: "x" } },
    ]) {
      const u = idea({ style, ...extra, pictures: extra.versus ? t.pictures : idea().pictures });
      settle(u, images, charts);
      const [bx, by] = LENGTH_BADGE;
      for (const { what, box } of boxes(layout(u, images, charts))) {
        const [x, y, w, h] = box;
        assert.ok(!(x + w > bx + 20 && y + h > by + 20), `${what} reaches the length badge (style ${style}, ${Object.keys(extra).join("+")})`);
      }
    }
  }
});

test("a big number over a wordmark: the stamp goes under the name, all of it in the frame", () => {
  const wordmark = { kind: "logo", file: "footage/wordmark.png", width: 640, height: 91, cutout: true, light: false };
  const t = idea({
    style: "none",
    pictures: [{ image: 1, file: wordmark.file, subject: { x: 0.5, y: 0.5 }, label: null }],
    number: { text: "$3.7B", small: "IN FEES", tone: "red", trend: "none", backing: "x" },
    stamp: { word: "SUED", on: "first", backing: "x" },
  });
  settle(t, [wordmark], charts);
  const props = layout(t, [wordmark], charts);
  const [card] = props.cards;
  assert.equal(props.ground, "night");
  assert.ok(card.at[1] - card.h / 2 > 300, "the name is below the number");
  assert.ok(props.stamp.at[1] > card.at[1] + card.h / 2 + 40, "the stamp leaves the name readable");
  assert.ok(props.stamp.at[1] + 110 < 720, "the stamp isn't cut off at the bottom");
});

test("the trend draws the chosen chart, its point tagged", () => {
  const t = idea({ chart: { chart: 1, point: 3, tone: "red" } });
  settle(t, images, charts);
  const props = layout(t, images, charts);
  assert.equal(props.chart.kind, "line");
  assert.equal(props.chart.highlight, 2);
  assert.equal(props.chart.last, "2025");
});

const cut = { kind: "cutout", file: "cutouts/mayor-50-30.png", width: 800, height: 1100, cutout: true, light: false };

test("a cut-out stands on the frame's bottom beside the subject, and may pass under the length badge", () => {
  const t = idea({ cutout: { image: 3, x: 0.5, y: 0.3, file: "photos/mayor.jpg", cut: cut.file }, stamp: { word: "VETOED", on: "logo", backing: "x" } });
  settle(t, [...images, cut], charts);
  const props = layout(t, [...images, cut], charts);
  const c = props.cards[0];
  assert.equal(c.look, "sticker");
  assert.ok(c.bottom && c.at[1] + c.h / 2 >= 720, "it stands on the bottom");
  assert.ok(props.stamp.at[1] < 720 - 60, "its stamp stays on screen");
  assert.ok(!boxes(props).some((b) => b.what === "card"), "a standing cut-out isn't held to the badge");
});

test("a cut-out that couldn't be lifted comes off, and a lifted picture makes a face-off", () => {
  const t = idea({ cutout: { image: 3, x: 0.5, y: 0.5, file: "photos/street.jpg" } });
  assert.match(settle(t, images, charts).join(), /cutout dropped/);
  const u = idea({ pictures: [{ image: 1, file: photo.file, subject: { x: 0.5, y: 0.4 }, label: null }, { image: 3, file: "photos/mayor.jpg", cut: cut.file, subject: { x: 0.5, y: 0.3 }, label: null, lift: true }] });
  settle(u, [...images, cut], charts);
  assert.equal(u.versus, true);
});
