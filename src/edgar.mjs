// SEC EDGAR: public companies' own filings (10-K annual reports, 10-Q quarterly
// reports, 8-K current reports, proxy statements), public records. A document
// scene that quotes a filing is shown as the real filing, with the quote
// highlighted (src/website.mjs), found here by EDGAR's full-text search when the
// brief didn't give its link.
//
// SEC asks every automated client to name itself with a contact address, and
// refuses requests that don't: SEC_CONTACT in .env (sent only to sec.gov). Without
// it, nothing is looked up. SEC allows ten requests a second; this sends far fewer.
// Full-text search covers filings from 2001 on.
import { fileURLToPath } from "node:url";
import { cached } from "./commons.mjs";
import { loadEnv } from "./env.mjs";

const FTS = "https://efts.sec.gov/LATEST/search-index";
const CACHE_DIR = fileURLToPath(new URL("../media/.cache/edgar/", import.meta.url));
const FORMS = ["10-K", "10-Q", "8-K", "DEF 14A", "S-1", "20-F", "10-K405"];
let warned = false;

// The User-Agent SEC asks for, or null without a contact in .env.
export function secAgent() {
  const contact = loadEnv().SEC_CONTACT;
  if (contact) return `video-pipeline/0.1 ${contact}`;
  if (!warned) console.log("  SEC filings: add SEC_CONTACT=<email> to .env to find quoted filings on EDGAR (SEC asks automated clients for a contact).");
  warned = true;
  return null;
}

export const isSEC = (url) => {
  try {
    return /(^|\.)sec\.gov$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
};

// Does a document read as an SEC filing?
export const looksLikeFiling = (doc) =>
  doc?.kind === "filing" || /\b(SEC|Securities and Exchange|10-K|10-Q|8-K|annual report|proxy statement|form S-1|prospectus)\b/i.test(`${doc?.source ?? ""} ${doc?.heading ?? ""}`);

// The longest stretch of the quote between ellipses or brackets, at most 14 words:
// full-text search matches it as a phrase.
function phraseOf(quote) {
  const parts = String(quote)
    .replace(/[“”"]/g, "")
    .split(/\.\.\.|…|\[[^\]]*\]/)
    .map((p) => p.trim().replace(/[.,;:]+$/, ""))
    .filter(Boolean);
  const longest = parts.sort((a, b) => b.split(/\s+/).length - a.split(/\s+/).length)[0] ?? "";
  return longest.split(/\s+/).slice(0, 14).join(" ");
}

// "Walmart Inc. (WMT) (CIK 0000104169)" → "walmart inc"
const nameOf = (display = "") => display.replace(/\(.*$/, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
// The company's first word in a document's source ("Walmart Inc. Form 10-K" →
// "walmart"), past words that name the filing rather than the company.
const NOT_NAMES = new Set(["sec", "the", "form", "annual", "quarterly", "report", "filing", "filed", "securities", "exchange", "commission", "proxy", "statement", "prospectus", "fiscal"]);
const firstWord = (name = "") => nameOf(name).split(" ").find((w) => w.length > 2 && !NOT_NAMES.has(w) && !/^\d/.test(w)) ?? "";

// The form a document's source or heading names, to prefer among the filings
// that carry the same words (a 10-K's sentence is often in that day's press release too).
export function formOf(doc) {
  const text = `${doc?.source ?? ""} ${doc?.heading ?? ""}`;
  if (/10-K|annual report/i.test(text)) return "10-K";
  if (/10-Q|quarterly report/i.test(text)) return "10-Q";
  if (/8-K|current report/i.test(text)) return "8-K";
  if (/proxy/i.test(text)) return "DEF 14A";
  if (/S-1|prospectus|registration statement/i.test(text)) return "S-1";
  return null;
}

/**
 * The filing a quote comes from: { url, form, date, company } for the earliest
 * filing whose text has the quote, of `form` when there's one (a 10-K over the
 * 8-K press release that repeats it), by `company` when it's given (a word of its
 * name must match), or null. `year` narrows the search to that year and the next.
 */
export async function findFiling({ quote, company = null, year = null, form = null }) {
  const agent = secAgent();
  const phrase = phraseOf(quote ?? "");
  if (!agent || phrase.split(" ").length < 4) return null;
  const params = new URLSearchParams({ q: `"${phrase}"`, forms: FORMS.join(",") });
  if (year) {
    params.set("dateRange", "custom");
    params.set("startdt", `${year}-01-01`);
    params.set("enddt", `${Number(year) + 1}-12-31`);
  }
  const cache = cached(CACHE_DIR, "fts", params.toString());
  let hits = cache.results;
  if (!hits) {
    const res = await fetch(`${FTS}?${params}`, { headers: { "User-Agent": agent, Accept: "application/json" }, signal: AbortSignal.timeout(60000) }).catch(() => null);
    if (!res?.ok) {
      console.log(`  SEC full-text search answered ${res?.status ?? "nothing"} for "${phrase.slice(0, 50)}..."`);
      return null;
    }
    const json = await res.json().catch(() => null);
    hits = cache.save(
      (json?.hits?.hits ?? []).map((h) => {
        const [adsh, file] = String(h._id ?? "").split(":");
        const s = h._source ?? {};
        return { adsh, file, cik: String(s.ciks?.[0] ?? "").replace(/^0+/, ""), company: s.display_names?.[0] ?? "", form: s.form ?? s.root_forms?.[0] ?? "", date: s.file_date ?? "" };
      }),
    );
  }
  const word = company ? firstWord(company) : "";
  const fits = hits.filter((h) => h.adsh && h.file && h.cik && (!word || nameOf(h.company).includes(word)));
  const isForm = (h) => (form && h.form.replace(/\/A$/, "").startsWith(form) ? 0 : 1);
  const first = fits.sort((a, b) => isForm(a) - isForm(b) || a.date.localeCompare(b.date))[0];
  if (!first) return null;
  return {
    url: `https://www.sec.gov/Archives/edgar/data/${first.cik}/${first.adsh.replace(/-/g, "")}/${first.file}`,
    form: first.form,
    date: first.date,
    company: first.company.replace(/\s*\(CIK.*$/, ""),
  };
}
