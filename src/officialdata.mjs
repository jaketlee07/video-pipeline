// Official data for charts, so a chart's figures come from the agency that
// publishes them rather than from the research brief:
// - FRED (Federal Reserve Bank of St. Louis): about 800,000 series, among them
//   BLS jobs, unemployment and prices, retail sales, and county population back
//   to 1970. Needs FRED_API_KEY in .env (free).
// - The Census Bureau: a town's, county's or state's population at each census
//   (2000, 2010, 2020) and, between them, the American Community Survey's
//   five-year estimates (2009 on). Needs CENSUS_API_KEY in .env (free). Before
//   2000, the census counts in the place's Wikipedia article, when its 2000–2020
//   counts are exactly the Bureau's.
//
// A chart scene with `data` (src/scenes.mjs) is filled from here, when the series
// found is the same measure as the brief's (officialChart): then any year the
// brief has wrong takes the official figure and is reported, since the narration
// may need the same correction. A series that doesn't match leaves the chart as
// the brief has it, with a note to check.
import { fileURLToPath } from "node:url";
import { AGENT, cached } from "./commons.mjs";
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

const POSTAL = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE", "District of Columbia": "DC",
  Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME",
  Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV",
  "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK",
  Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT",
  Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY",
};
// FRED titles a county's series "Summit County, OH": a state's name in a search is
// matched as its postal code (longest names first, so "West Virginia" isn't "Virginia").
const STATE_NAME = new RegExp(`\\b(${Object.keys(POSTAL).sort((a, b) => b.length - a.length).join("|")})\\b`, "gi");
const CODES = new Set(Object.values(POSTAL).map((c) => c.toLowerCase()));
const byCode = (s) => s.replace(STATE_NAME, (m) => POSTAL[Object.keys(POSTAL).find((k) => k.toLowerCase() === m.toLowerCase())]);
const words = (s) => (byCode(s).toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => (w.length > 2 || CODES.has(w)) && !["the", "and", "for", "all", "total"].includes(w));
// Words are compared by their first five letters, so "store" finds "Stores".
const stem = (w) => w.slice(0, 5);
const hasWords = (title, want) => {
  const have = new Set(words(title).map(stem));
  return want.filter((w) => have.has(stem(w))).length;
};

/**
 * A FRED series as yearly values for `years`: the one `id` names, when its title
 * matches `search`, or else the most popular series whose title has every word of
 * `search` (FRED's own ranking puts "Average Price: Ground Beef" first for
 * "department stores", so the words are checked here). `aggregation` is how a
 * monthly or quarterly series becomes yearly: "avg" (a rate, a price, a count of
 * jobs) or "sum" (a year's sales). Returns { title, units, id, frequency, points:
 * [{ label, value }], source }, or null.
 */
export async function fredSeries({ search, id = null, years = null, from = null, to = null, aggregation = "avg" }) {
  const key = loadEnv().FRED_API_KEY;
  if (!key) {
    console.log("  Official data: add FRED_API_KEY to .env (free at fred.stlouisfed.org) for FRED series.");
    return null;
  }
  const want = words(search ?? "");
  // A company's own series (an index, a survey) carries a copyright notice; only
  // the agencies' own public figures are used.
  const usable = (s) => !/discontinued/i.test(s.title) && !/copyright|©/i.test(s.notes ?? "");
  let series = null;
  if (id) {
    const named = (await getJSON(`${FRED}/series?${new URLSearchParams({ series_id: id, api_key: key, file_type: "json" })}`, "fred series").catch(() => null))?.seriess?.[0];
    // A remembered id is only trusted when its title says the same thing.
    if (named && usable(named) && (!want.length || hasWords(named.title, want) >= Math.ceil(want.length * 0.6))) series = named;
    else if (named) console.log(`  FRED ${id} is "${named.title}", not ${search}; searching instead.`);
  }
  if (!series && want.length) {
    const found = await getJSON(`${FRED}/series/search?${new URLSearchParams({ search_text: search, api_key: key, file_type: "json", limit: "1000", order_by: "search_rank" })}`, "fred search");
    series = (found.seriess ?? []).filter((s) => usable(s) && hasWords(s.title, want) === want.length).sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))[0] ?? null;
    if (!series) console.log(`  FRED has no series titled with all of: ${want.join(", ")}.`);
  }
  if (!series) return null;
  const span = years?.length ? [Math.min(...years), Math.max(...years)] : [from ?? 1950, to ?? new Date().getFullYear()];
  const obs = await getJSON(
    `${FRED}/series/observations?${new URLSearchParams({ series_id: series.id, api_key: key, file_type: "json", observation_start: `${span[0]}-01-01`, observation_end: `${span[1]}-12-31`, frequency: "a", aggregation_method: aggregation })}`,
    "fred observations",
  );
  const byYear = new Map((obs.observations ?? []).filter((o) => o.value !== ".").map((o) => [Number(o.date.slice(0, 4)), Number(o.value)]));
  const wanted = years?.length ? years : [...byYear.keys()];
  const points = wanted.filter((y) => byYear.has(y)).map((y) => ({ label: String(y), value: byYear.get(y) }));
  const units = `${series.units}${series.frequency_short !== "A" ? (aggregation === "sum" ? ", a year's total" : ", the year's average") : ""}`;
  return points.length ? { title: series.title, units, id: series.id, frequency: series.frequency_short, points, source: `FRED, Federal Reserve Bank of St. Louis (${series.id})` } : null;
}

// A count from the Census Bureau's API: a place's, county's or state's population
// in a census year, or its ACS five-year estimate (2009 on); null when it has none.
async function apiCount(level, state, name, year, key) {
  const [dataset, variable] = DECENNIAL[year] ?? (year >= 2009 ? ACS(year) : []);
  if (!dataset) return null;
  const geo = level === "state" ? { for: `state:${state}` } : { for: `${level}:*`, in: `state:${state}` };
  const rows = await getJSON(`${CENSUS}/${dataset}?${new URLSearchParams({ get: `NAME,${variable}`, ...geo, key })}`, "census").catch((err) => {
    console.log(`  Census ${year}: ${err.message}`);
    return null;
  });
  if (!rows) return null;
  // "Fairfield city, Alabama", "Jefferson County, Alabama": the name before its kind.
  const plain = (s) => s.toLowerCase().replace(/,.*$/, "").replace(/\s+(city|town|village|borough|cdp|municipality)$/, "").trim();
  const row = level === "state" ? rows[1] : rows.slice(1).find((r) => plain(r[0]) === plain(name));
  return row ? Number(row[1]) : null;
}

// The census counts in the place's Wikipedia article ("US Census population" or
// "Historical populations"), as year → count: the Census Bureau's own figures for
// the years its API doesn't reach (1990 and before), as the article tables them.
async function censusTable(place) {
  const title = place.trim();
  const url = `https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: "parse", page: title, prop: "wikitext", redirects: "1", format: "json", formatversion: "2" })}`;
  const cache = cached(CACHE_DIR, "census table", url);
  let text = cache.results;
  if (!text) {
    const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(60000) }).catch(() => null);
    text = cache.save((await res?.json().catch(() => null))?.parse?.wikitext ?? "");
  }
  const counts = new Map();
  const us = text.match(/\{\{\s*US Census population[\s\S]*?\n\s*\}\}/i)?.[0];
  if (us) for (const m of us.matchAll(/\|\s*(1[789]\d0|20[0-2]0)\s*=\s*([\d,]+)/g)) counts.set(Number(m[1]), Number(m[2].replace(/,/g, "")));
  const hist = !counts.size && text.match(/\{\{\s*Historical populations[\s\S]*?\n\s*\}\}/i)?.[0];
  if (hist) for (const m of hist.matchAll(/\|\s*(1[789]\d0|20[0-2]0)\s*\|\s*([\d,]+)/g)) counts.set(Number(m[1]), Number(m[2].replace(/,/g, "")));
  return counts;
}

/**
 * A place's population ('Fairfield, Alabama', 'Jefferson County, Alabama' or
 * 'Alabama') in each of `years`: from 2000 on, the Census Bureau's API (the census
 * in 2000, 2010 and 2020, the ACS five-year estimate between, 2009 on); before
 * 2000, the census counts its Wikipedia article tables, used only when that
 * table's 2000, 2010 and 2020 counts are exactly the API's, so it's a faithful
 * copy. Returns { title, points, source } or null.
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
  const wanted = [...new Set(years)].sort();
  const points = [];
  for (const year of wanted.filter((y) => y >= 2000)) {
    const value = await apiCount(level, state, name, year, key);
    if (value != null) points.push({ label: String(year), value });
  }
  let older = false;
  const before = wanted.filter((y) => y < 2000 && y % 10 === 0);
  if (before.length) {
    const table = await censusTable(place);
    const checks = [2000, 2010, 2020].filter((y) => table.has(y));
    const official = await Promise.all(checks.map((y) => apiCount(level, state, name, y, key)));
    const faithful = checks.length >= 2 && checks.every((y, i) => official[i] === table.get(y));
    if (faithful) {
      for (const y of before) if (table.has(y)) points.push({ label: String(y), value: table.get(y) });
      older = true;
    } else {
      console.log(`  Census before 2000: ${place}'s Wikipedia census table ${table.size ? "doesn't match the Census Bureau's own 2000–2020 counts" : "wasn't found"}, so the years before 2000 come from the brief.`);
    }
  }
  points.sort((a, b) => Number(a.label) - Number(b.label));
  return points.length ? { title: `Population of ${place}`, points, source: "U.S. Census Bureau", ...(older ? { note: "counts before 2000 as tabled in the place's Wikipedia article, checked against the Census Bureau's 2000–2020 counts" } : {}) } : null;
}

const yearOf = (label) => Number(String(label).match(/\b(1[89]|20)\d\d\b/)?.[0]) || null;
const SCALES = [1, 1e-3, 1e-6, 1e-9, 1e3, 1e6, 1e9];
// The brief's own rounding: 8.7 allows 0.05 either way, 199,000 allows 500.
function rounding(b) {
  if (!b) return 0.5;
  const text = String(b);
  if (text.includes(".")) return 10 ** -text.split(".")[1].length / 2;
  return 10 ** text.match(/0*$/)[0].length / 2;
}
// The same figure, as the brief rounded it.
const exact = (a, b) => Math.abs(a - b) <= Math.max(rounding(b), 0.005 * Math.abs(b));
// Near enough to be the same measure (a rough "about 200,000" included).
const near = (a, b) => Math.abs(a - b) <= 0.1 * Math.abs(b) + rounding(b);

// How official figures line up with the brief's: the power of a thousand that
// brings them to the brief's scale (FRED gives some in millions), and how many agree.
function lineUp(official, brief) {
  const pairs = official.map((p) => [p.value, brief.find((q) => yearOf(q.label) === Number(p.label))?.value]).filter(([, b]) => b != null);
  let best = { scale: 1, agree: 0, pairs: pairs.length };
  for (const scale of SCALES) {
    const agree = pairs.filter(([a, b]) => near(a * scale, b)).length;
    if (agree > best.agree) best = { scale, agree, pairs: pairs.length };
  }
  return best;
}

/**
 * Fills a planned chart from its `data` (see src/scenes.mjs): each point whose
 * label has a year takes the official figure for that year. The official series
 * is only used when it's the same measure as the brief's, so at least half the
 * years are within a tenth of it; then any year that differs by more than the
 * brief's own rounding is noted, as the narration may say it too. A series that agrees nowhere measures something else (another area, a
 * year's total against a monthly average), so the chart keeps the brief's figures
 * and the note says to check. Returns { chart, notes }.
 */
export async function officialChart(chart) {
  const d = chart?.data;
  if (!d) return { chart, notes: [] };
  const years = (chart.points ?? []).map((p) => yearOf(p.label)).filter(Boolean);
  if (!years.length) return { chart, notes: ["its points have no years to fetch official figures for"] };
  // A monthly or quarterly series could mean the year's average or its total; the brief's figures say which.
  const tries =
    d.source === "census" && d.place
      ? [await censusPopulation({ place: d.place, years })]
      : d.source === "fred" && (d.search || d.series)
        ? await (async () => {
            const avg = await fredSeries({ search: d.search, id: d.series ?? null, years });
            return avg && ["M", "Q", "W", "BW", "D"].includes(avg.frequency) ? [avg, await fredSeries({ search: d.search, id: avg.id, years, aggregation: "sum" })] : [avg];
          })()
        : [];
  const found = tries.filter(Boolean).map((got) => ({ got, fit: lineUp(got.points, chart.points) }));
  if (!found.length) return { chart, notes: [] };
  const { got, fit } = found.sort((a, b) => b.fit.agree - a.fit.agree)[0];
  if (fit.agree * 2 < fit.pairs || !fit.agree) {
    const first = got.points.find((p) => years.includes(Number(p.label)));
    const theirs = chart.points.find((q) => yearOf(q.label) === Number(first?.label));
    return { chart, notes: [`${got.source}, "${got.title}" (${got.units}), doesn't match the brief (${first?.label}: ${first?.value} against ${theirs?.value}), so the chart keeps the brief's figures; check which is right`] };
  }
  const notes = [];
  const official = new Map(got.points.map((p) => [Number(p.label), Math.round(p.value * fit.scale * 1000) / 1000]));
  const points = chart.points.map((p) => {
    const value = official.get(yearOf(p.label));
    if (value == null) return p;
    if (exact(value, p.value)) return { ...p, value };
    notes.push(`${p.label}: the brief has ${p.value}, ${got.source} has ${value}`);
    return { ...p, value, display: null };
  });
  return { chart: { ...chart, points, source: got.source, data: { ...d, title: got.title, units: got.units, ...(got.note ? { note: got.note } : {}) } }, notes };
}
