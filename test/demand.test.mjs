// The demand check's scoring, with no network calls (src/demand.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { demandLines, onSubject, scoreDemand, subjectWords } from "../src/demand.mjs";

const now = Date.parse("2026-12-28");
const video = (views, subscribers = 1_000_000, published = "2026-12-01") => ({ title: "t", channel: "c", views, subscribers, published });

test("a search's subject is its naming words", () => {
  assert.deepEqual(subjectWords("Rite Aid Died. Who Got Your Prescriptions?"), ["rite", "aid", "prescriptions"]);
  assert.deepEqual(subjectWords("Who Got Spirit Airlines' Leftovers?"), ["spirit", "airlines", "leftovers"]);
});

test("a video counts when its title is on the subject", () => {
  assert.ok(onSubject("What Happened to Rite Aid?", "rite aid prescriptions"));
  assert.ok(!onSubject("Prescription Prices, Explained", "rite aid prescriptions"));
  assert.ok(!onSubject("First Aid for Beginners", "rite aid"));
});

test("strong needs enough videos, by the median or by small channels breaking out", () => {
  assert.equal(scoreDemand(Array(5).fill(video(60_000)), { now }).verdict, "strong");
  assert.equal(scoreDemand(Array(4).fill(video(60_000)), { now }).verdict, "some");
  const breakouts = [video(90_000, 2_000), video(40_000, 10_000), ...Array(3).fill(video(500))];
  assert.equal(scoreDemand(breakouts, { now }).verdict, "strong");
});

test("thin is too few videos, or few views and no breakout", () => {
  assert.equal(scoreDemand([], { now }).verdict, "thin");
  assert.equal(scoreDemand(Array(2).fill(video(900_000)), { now }).verdict, "thin");
  assert.equal(scoreDemand(Array(8).fill(video(1_000)), { now }).verdict, "thin");
  assert.equal(scoreDemand([video(30_000, 5_000), ...Array(7).fill(video(1_000))], { now }).verdict, "some");
});

test("the small-channel list leaves out big and hidden counts, best multiple first", () => {
  const d = scoreDemand([video(10_000, 5_000), video(90_000, 3_000), video(1e6, 60_000), video(1e6, null)], { now });
  assert.deepEqual(d.small.map((v) => v.multiple), [30, 2]);
  assert.equal(d.breakouts, 1);
});

test("recent is counted from the day it's judged from", () => {
  const d = scoreDemand([video(1, 1, "2026-12-01"), video(1, 1, "2026-06-01")], { now });
  assert.equal(d.recent, 1);
  assert.match(demandLines({ ...d, queries: ["x"] })[0], /not a forecast/);
});
