// Official data for charts, so a chart's figures come from the agency that
// publishes them rather than from the research brief:
// - FRED (Federal Reserve Bank of St. Louis): about 800,000 series, among them
//   BLS jobs, unemployment and prices, retail sales, and county population back
//   to 1970. Needs FRED_API_KEY in .env (free).
// - The Census Bureau: a town's, county's or state's population at each census
//   (2000, 2010, 2020) and, between them, the American Community Survey's
//   five-year estimates (2009 on). Needs CENSUS_API_KEY in .env (free).
//
// A chart scene with `data` (src/scenes.mjs) is filled from here; where the
// brief's own figures differ by more than rounding, the official ones are used and
// the difference is reported, since the narration may need the same correction.
import { fileURLToPath } from "node:url";
import { cached } from "./commons.mjs";
import { loadEnv } from "./env.mjs";

const CACHE_DIR = fileURLToPath(new URL("../media/.cache/data/", import.meta.url));
const FRED = "https://api.stlouisfed.org/fred";
const CENSUS = "https://api.census.gov/data";
const FIPS = {
  Alabama: "01", Alaska: "02", Arizona: "04", Arkansas: "05", California: "06", Colorado: "08", Connecticut: "09", Delaware: "10", "District of Columbia": "11",
  Florida: "12", Georgia: "13", Hawaii: "15", Idaho: "16", Illinois: "17", Indiana: "18", Iowa: "19", Kansas: "20", Kentucky: "21", Louisiana: "22", Maine: "23",
  Maryland: "24", Massachusetts: "25", Michigan: "26", Minnesota: "27", Mississippi: "28", Missouri: "29", Montana: "30", Nebraska: "31", Nevada: "32",
  "New Hampshire": "33", "New Jersey": "34", "New Mexico": "35", "New York": "36", "North Carolina": "37", "North Dakota": "38", Ohio: "39", Oklahoma: "40",
  Oregon: "41", Pennsylvania: "42", "Rhode Island": "44", "South Carolina": "45", "South Dakota": "46", Tennessee: "47", Texas: "48", Utah: "49", Vermont: "50",
  Virginia: "51", Washington: "53", "West Virginia": "54", Wisconsin: "55", Wyoming: "56",
};
// The census itself in census years; the ACS five-year estimate in the others.
const DECENNIAL = { 2000: ["2000/dec/sf1", "P001001"], 2010: ["2010/dec/sf1", "P001001"], 2020: ["2020/dec/pl", "P1_001N"] };
const ACS = (year) => [`${year}/acs/acs5`, "B01003_001E"];

async function getJSON(url, what) {
  const cache = cached(CACHE_DIR, what, url.replace(/api_key=[^&]+|key=[^&]+/g, ""));
  if (cache.results) return cache.results;
  const res = await fetch(url, { signal: AbortSignal.timeout(60000), redirect: "manual" }).catch((err) => ({ ok: false, status: err.message }));
  if (!res.ok) throw new Error(`${what} answered ${res.status}${res.status === 302 ? " (the key is missing or wrong)" : ""}`);
  return cache.save(await res.json());
}

const words = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 2 && !["the", "and", "for", "all", "total"].includes(w));

/**
 * A FRED series found by `search` (words from its title, like 'retail sales
 * department stores'), as yearly values for `years` (or every year from `from` to
 * `to`): { title, units, id, points: [{ label, value }] }, or null.
 */
export async function fredSeries({ search, years = null, from = null, to = null }) {
  const key = loadEnv().FRED_API_KEY;
  if (!key) {
    console.log("  Official data: add FRED_API_KEY to .env (free at fred.stlouisfed.org) for FRED series.");
    return null;
  }
  const found = await getJSON(`${FRED}/series/search?${new URLSearchParams({ search_text: search, api_key: key, file_type: "json", limit: "25", order_by: "search_rank" })}`, "fred search");
  // The series whose title has the most of the search's words, then the most popular.
  const want = words(search);
  const score = (s) => want.filter((w) => words(s.title).includes(w)).length * 1000 + (s.popularity ?? 0);
  // FRED also carries some series a company owns (an index, a survey), marked by a
  // copyright notice; only the agencies' own public figures are used.
  const series = [...(found.seriess ?? [])].filter((s) => !/discontinued/i.test(s.title) && !/copyright|©/i.test(s.notes ?? "")).sort((a, b) => score(b) - score(a))[0];
  if (!series) return null;
  const span = years?.length ? [Math.min(...years), Math.max(...years)] : [from ?? 1950, to ?? new Date().getFullYear()];
  const obs = await getJSON(
    `${FRED}/series/observations?${new URLSearchParams({ series_id: series.id, api_key: key, file_type: "json", observation_start: `${span[0]}-01-01`, observation_end: `${span[1]}-12-31`, frequency: "a", aggregation_method: "avg" })}`,
    "fred observations",
  );
  const byYear = new Map((obs.observations ?? []).filter((o) => o.value !== ".").map((o) => [Number(o.date.slice(0, 4)), Number(o.value)]));
  const wanted = years?.length ? years : [...byYear.keys()];
  const points = wanted.filter((y) => byYear.has(y)).map((y) => ({ label: String(y), value: byYear.get(y) }));
  return points.length ? { title: series.title, units: series.units, id: series.id, points, source: `FRED, Federal Reserve Bank of St. Louis (${series.id})` } : null;
}

/**
 * A place's population ('Fairfield, Alabama', 'Jefferson County, Alabama' or
 * 'Alabama') in each of `years` from 2000 on: the census in 2000, 2010 and 2020,
 * the ACS five-year estimate in the years between (2009 on). Returns
 * { title, points, source } or null.
 */
export async function censusPopulation({ place, years }) {
  const key = loadEnv().CENSUS_API_KEY;
  if (!key) {
    console.log("  Official data: add CENSUS_API_KEY to .env (free at api.census.gov/data/key_signup.html) for town populations.");
    return null;
  }
  const [name, stateName] = place.includes(",") ? place.split(",").map((s) => s.trim()) : [null, place.trim()];
  const state = FIPS[stateName];
  if (!state) return null;
  const level = !name ? "state" : /\bcounty|parish|borough\b/i.test(name) ? "county" : "place";
  const points = [];
  for (const year of [...new Set(years)].filter((y) => y >= 2000).sort()) {
    const [dataset, variable] = DECENNIAL[year] ?? (year >= 2009 ? ACS(year) : []);
    if (!dataset) continue;
    const geo = level === "state" ? { for: `state:${state}` } : { for: `${level}:*`, in: `state:${state}` };
    const rows = await getJSON(`${CENSUS}/${dataset}?${new URLSearchParams({ get: `NAME,${variable}`, ...geo, key })}`, "census").catch((err) => {
      console.log(`  Census ${year}: ${err.message}`);
      return null;
    });
    if (!rows) continue;
    // "Fairfield city, Alabama", "Jefferson County, Alabama": the name before its kind.
    const plain = (s) => s.toLowerCase().replace(/,.*$/, "").replace(/\s+(city|town|village|borough|cdp|municipality)$/, "").trim();
    const row = level === "state" ? rows[1] : rows.slice(1).find((r) => plain(r[0]) === plain(name));
    if (row) points.push({ label: String(year), value: Number(row[1]) });
  }
  return points.length ? { title: `Population of ${place}`, points, source: "U.S. Census Bureau" } : null;
}

/**
 * Fills a planned chart from its `data` (see src/scenes.mjs), returning the chart
 * with official points and source, and notes on where the brief's figures differ;
 * or the chart as it was, when nothing was found.
 */
export async function officialChart(chart) {
  const d = chart?.data;
  if (!d) return { chart, notes: [] };
  const years = (chart.points ?? []).map((p) => Number(p.label.match(/\b(19|20)\d\d\b/)?.[0])).filter(Boolean);
  const got =
    d.source === "census" && d.place
      ? await censusPopulation({ place: d.place, years: d.years?.length ? d.years : years })
      : d.source === "fred" && d.search
        ? await fredSeries({ search: d.search, years: d.years?.length ? d.years : years.length ? years : null })
        : null;
  if (!got) return { chart, notes: [] };
  // FRED gives some series in thousands or millions; the chart keeps the brief's scale when they're about the same.
  const scale = (() => {
    const pairs = got.points.map((p) => [p.value, chart.points.find((q) => q.label.includes(p.label))?.value]).filter(([, b]) => b);
    if (!pairs.length) return 1;
    const ratio = pairs.reduce((s, [a, b]) => s + b / a, 0) / pairs.length;
    return [1, 1e-3, 1e-6, 1e-9, 1e3, 1e6].sort((x, y) => Math.abs(Math.log(ratio / x)) - Math.abs(Math.log(ratio / y)))[0];
  })();
  const notes = [];
  for (const p of got.points) {
    const theirs = chart.points.find((q) => q.label.includes(p.label));
    const value = Math.round(p.value * scale * 100) / 100;
    if (theirs && Math.abs(theirs.value - value) > Math.max(0.03 * Math.abs(value), 0.5)) notes.push(`${p.label}: the brief has ${theirs.value}, ${got.source} has ${value}`);
  }
  const points = got.points.map((p) => ({ label: p.label, value: Math.round(p.value * scale * 100) / 100, display: null }));
  return { chart: { ...chart, points, source: got.source, data: { ...d, title: got.title } }, notes };
}
