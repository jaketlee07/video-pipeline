// Scene list from the approved script (guide stage 4): which visual goes with
// each stretch of narration. Writes media/<slug>/scenes.json and narration.txt.
//
//   npm run scenes                     the row with Status "Approved"
//   npm run scenes -- walmart          the row with "walmart" in its title
//   npm run scenes -- walmart --force  even if its Status isn't "Approved"
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, modelFor, prompt, totalSpent } from "./claude.mjs";
import { cleanEdits } from "./cleanup.mjs";
import { directionFor, makeDirection } from "./direction.mjs";
import { APPROVED, findVideo, getMarkdown, pageSection, unescapeMarkdown } from "./notion.mjs";
import { officialChart } from "./officialdata.mjs";
import { videoDir, workingTitle } from "./paths.mjs";
import { planPhotos } from "./photos.mjs";
import { WORDS_PER_SECOND, bracketNotes, fitToSentences, parseScript, splitSentences } from "./script.mjs";

const args = process.argv.slice(2);
const force = args.includes("--force");
const query = args.filter((a) => a !== "--force").join(" ") || undefined;

const Scene = z.object({
  first: z.number().int().describe("Number of the first sentence in this scene"),
  last: z.number().int().describe("Number of the last sentence in this scene"),
  type: z.enum(["stock", "flow", "document", "website", "chart", "number", "map", "aerial", "title", "image", "compare"]),
  visual: z.string().describe("What's on screen, in one sentence; for a number, the real shot it goes over"),
  search: z.array(z.string()).describe("Two or three Pixabay video queries for fallback b-roll"),
  text: z
    .string()
    .nullable()
    .describe("On-screen words for number and title scenes; for a stock, image, website or aerial scene, the key line shown over it, or null; otherwise null"),
  textCue: z
    .string()
    .nullable()
    .describe("For a key line on an aerial scene, two to four words copied exactly from the scene's narration where the line should come in; otherwise null"),
  place: z.string().nullable().describe("For map and aerial scenes, the real place (e.g. 'Kimball, West Virginia'), otherwise null"),
  chart: z
    .object({
      kind: z
        .enum(["bar", "line", "ladder"])
        .describe("ladder: credit ratings against the line where junk begins; each point is an agency, value is how many notches above junk it rates the debt (BBB-/Baa3 is 1, BB+/Ba1 is 0, lower is negative), display is its rating as the brief gives it"),
      headline: z.string().describe("One or two words naming what the data shows, like 'BURNOUT'"),
      title: z.string().describe("What's plotted, plainly"),
      unit: z.string(),
      points: z.array(
        z.object({
          label: z.string(),
          value: z.number(),
          display: z.string().nullable().describe("How to show a value the brief gives as an estimate or bound, the way it says it, like '~30%' or 'No rise'; null for an exact value"),
        }),
      ),
      source: z.string(),
      data: z
        .object({
          source: z.enum(["census", "fred"]).describe("census: a town's, county's or state's population (census years back to the place's first, ACS estimates between them from 2009); fred: a series the Federal Reserve's FRED database holds, like retail sales, jobs, unemployment, prices, or a county's population back to 1970"),
          place: z.string().nullable().describe("census: 'Fairfield, Alabama', 'Jefferson County, Alabama' or 'Alabama'; fred: null"),
          search: z.string().nullable().describe("fred: the words of the series' title, every one of which must be in it, like 'unemployment rate Jefferson County Alabama' or 'advance retail sales department stores'; census: null"),
          series: z.string().nullable().describe("fred: the series' FRED id when you know it for certain, like 'UNRATE' or 'RSDSELD' (it's checked against `search`); otherwise null. census: null"),
        })
        .nullable()
        .describe("When the chart's figures are a series an agency publishes, where to fetch them, so the chart shows the official numbers; null for anything else (a company's own figures, a budget, a survey)"),
    })
    .nullable()
    .describe("For chart scenes only, otherwise null"),
  flow: z
    .object({
      title: z.string().describe("A short heading for the diagram, like 'Where the sales tax goes'"),
      parties: z
        .array(
          z.object({
            id: z.string().describe("A short key, like 'city'"),
            label: z.string().describe("Its name on screen, at most about 22 characters, like 'Fairfield City Hall'"),
            icon: z.enum(["person", "household", "store", "government", "bank", "company", "investor", "factory", "building", "truck"]),
            note: z.string().nullable().describe("A short detail under the name, like 'pop. 11,000', or null"),
            brand: z
              .string()
              .nullable()
              .describe("For one real, named company, agency, school district or city (or a site of one, like 'Amazon's Manteca center'), its English Wikipedia article title, like 'Amazon (company)' or 'Eastvale, California', so its logo or seal can be shown; null for a group or a stand-in, like 'shoppers' or 'other cities'"),
          }),
        )
        .describe("Two to five parties, in the order they should sit left to right"),
      moves: z
        .array(
          z.object({
            from: z.string().describe("A party id"),
            to: z.string().describe("A party id"),
            kind: z.enum(["money", "goods", "people", "blocked"]).describe("blocked: a flow that stops or is barred"),
            label: z.string().describe("What moves, in two to four words, like 'sales tax'"),
            amount: z.string().nullable().describe("Like '$105K a month', only when the brief gives it, otherwise null"),
            cue: z
              .string()
              .nullable()
              .describe("Two to four words copied exactly from this scene's narration, where it starts talking about this move, so the arrow draws as they're said; null if the narration doesn't mention it"),
          }),
        )
        .describe("One to six moves, in the order the narration mentions them"),
    })
    .nullable()
    .describe("For flow scenes only, otherwise null"),
  document: z
    .object({
      kind: z.enum(["news", "court", "filing", "statement", "study", "law", "deed", "letter"]),
      source: z.string().describe("Who published it, like 'WBRC' or 'U.S. Bankruptcy Court, N.D. Alabama'"),
      date: z.string().describe("As precise as the brief gives it, like 'January 15, 2016' or '2018'"),
      heading: z
        .string()
        .describe("The source's own title exactly as the brief's Sources list gives it; only for a record with no title there (a docket, deed or law), what it is in plain words, like 'Chapter 9 petition, City of Fairfield'"),
      quote: z.string().nullable().describe("Exact words the brief shows in quotation marks from this source, or null"),
      highlight: z.string().nullable().describe("A few words copied exactly from the quote to highlight, or null"),
      speaker: z.string().nullable().describe("Who said or wrote the quote, with their role, or null"),
      url: z.string().nullable().describe("The source's link from the brief, or null"),
      trail: z
        .boolean()
        .describe("True when this record follows from ones shown before it, as a paper trail: it swings forward out of the earlier records, which float behind it. Use it whenever three or more records in a row follow from one another in one case, deal or decision (an application, then the agreement, then the suit, then the ruling; the deal, then the bond, then the filing), marking each one after the first, so the viewer sees the chain grow. Also when the narration ties one record to earlier ones. Otherwise false"),
    })
    .nullable()
    .describe("For document scenes only, otherwise null"),
  change: z
    .object({
      before: z.number().int().describe("The last year before the change: the year before work started, or before it closed or emptied"),
      after: z.number().int().nullable().describe("A year after the change, or null for the latest photos"),
      was: z.string().nullable().describe("What the site was in the before year, when that was something else with a name (\"Randall Park Mall\" before the Amazon warehouse); shown as the label until the wipe. Otherwise null"),
      gone: z.number().int().nullable().describe("With `was`: the first year the old buildings were gone (torn down, the ground cleared), from the brief; a photo from then on is labelled as the former site. Null if they still stand or the brief doesn't say"),
      opened: z.number().int().nullable().describe("The first year the new building stood there (built or opened), from the brief; only a photo from then on carries its name. Null if the brief doesn't say"),
      hidden: z.boolean().describe("True when the narration only reveals later what the site became (who moved in), so this scene must not name it yet: the after side reads as the former site. Otherwise false"),
      build: z
        .enum(["rise", "sink", "ghost"])
        .nullable()
        .describe("To show the change in 3D instead of the wipe: \"rise\" (a big new building on cleared or empty land rises out of the ground), \"sink\" (a building torn down sinks into the ground), \"ghost\" (a building that was proposed and never built rises as a see-through frame over the site as it is today). Only for the change the story turns on, at most one a video, in a scene of five seconds or more. Otherwise null"),
    })
    .nullable()
    .describe("For aerial scenes about what got built, torn down or emptied at the site, otherwise null"),
  compare: z
    .object({
      panels: z
        .array(
          z.object({
            place: z.string().describe("A town an earlier aerial scene showed, as that scene's place names it, like 'Eastvale, California'"),
            label: z.string().describe("What the narration says about it, at most about 28 characters, like 'Collects tens of millions'"),
          }),
        )
        .describe("Two or three, in the order the narration names them"),
    })
    .nullable()
    .describe("For compare scenes only, otherwise null"),
  map: z
    .object({
      style: z
        .enum(["tally", "lines", "bars", "relief", "then", "sanborn"])
        .describe("tally: a US map with a dot for every place in a set; lines: the boundaries around a site; bars: a bar rising from each place, its height the place's number; relief: the land around a place raised in 3D from its real heights; then: the place on an old USGS map, wiping to today's aerial photo; sanborn: a block as an old fire insurance map drew it, building by building"),
      title: z.string().nullable().describe("tally: what's counted, two to four words, like 'local ballot measures'; bars: what the bars measure, two to five words, like 'sales tax a year'; relief: the land's name as the narration says it, like 'the Cuyahoga Valley', or null; then: the place's name, or null; sanborn: the city, like 'Akron'; lines: null"),
      state: z.string().nullable().describe("lines, relief, then and sanborn: the state, like 'North Dakota'; tally and bars: null"),
      spot: z.string().nullable().describe("sanborn: the corner, block or building to find, by its streets as a map of the time would name them, like 'Main and Market streets' or 'the Union Depot on Market Street'. Others: null"),
      years: z
        .array(z.number().int())
        .nullable()
        .describe("then: one to three years the narration looks back to, oldest first, like [1958] or [1940, 1975]; each shows the old map's nearest edition, wiping to the next and then to today. Empty for the oldest detailed one. sanborn: the one year the narration looks back to. Others: null"),
      cues: z
        .array(z.string())
        .nullable()
        .describe("then: for each change, two to four words copied exactly from the narration where it comes in: one per year after the first, then one where the narration turns to today. Others: null"),
      places: z
        .array(
          z.object({
            label: z.string().describe("The place's name, like 'Harwood'"),
            state: z.string().describe("Its state, spelled out"),
            query: z.string().nullable().describe("A place to look up, like 'Saline Township, Washtenaw County, Michigan', or null when lat and lon are given"),
            lat: z.number().nullable(),
            lon: z.number().nullable(),
            result: z.enum(["against", "for", "pending"]).describe("How it went, as the brief gives it"),
          }),
        )
        .nullable()
        .describe("tally: every place the brief lists, none left out and none added; lines: null"),
      countCue: z.string().nullable().describe("tally: two to four words copied exactly from the narration where it gives the total; the dots light up then"),
      oneCue: z.string().nullable().describe("tally: two to four words copied exactly from the narration where it singles out the odd one, or null"),
      restCue: z.string().nullable().describe("tally, when the map comes back: words where the narration turns to all the others, or null"),
      zoomOut: z.boolean().describe("tally: true when the next scene shows the odd one out, so the map closes in on it at the end"),
      countAs: z.string().nullable().describe("tally: the total as the narration rounds it, like '40+' for 'more than 40', so the screen matches what's said; null when the narration gives the exact count"),
      points: z
        .array(
          z.object({
            label: z.string().describe("Short, like 'Data center site' or 'Harwood Elementary'"),
            query: z.string().nullable().describe("A place to look up, or null when lat and lon are given"),
            lat: z.number().nullable().describe("Only from the brief, never guessed"),
            lon: z.number().nullable(),
            note: z.string().nullable().describe("What the narration says it gets, at most 8 characters, like '$0' or '$4.4M/yr', or null"),
            noteCue: z.string().nullable().describe("Two to four words copied exactly from the narration where the note is said, or null"),
            tone: z.enum(["accent", "danger", "green", "plain"]).describe("accent for the one that matters, danger for one that loses out"),
          }),
        )
        .nullable()
        .describe("lines: the site and one or two nearby points the narration names; relief: the place and up to three features the narration names (a river, a ridge, a dam, a neighbouring town), each pinned on the land; then: the place and up to two others the narration names nearby; tally and bars: null"),
      areas: z
        .array(
          z.object({
            layer: z.enum(["school", "city"]).describe("A school district or a city's limits"),
            at: z.string().describe("The label of the point that sits in it"),
            label: z.string().nullable().describe("Its name as the narration says it, like 'Fargo Public Schools', or null for the Census name"),
            tone: z.enum(["accent", "danger", "green", "plain"]),
          }),
        )
        .nullable()
        .describe("lines: the districts or city limits the story turns on; tally: null"),
      bars: z
        .array(
          z.object({
            label: z.string().describe("The place's name, like 'Eastvale'"),
            state: z.string().describe("Its state, spelled out"),
            query: z.string().nullable().describe("A place to look up, or null when lat and lon are given"),
            lat: z.number().nullable(),
            lon: z.number().nullable(),
            value: z.number().describe("The number the bar stands for, in one unit for every bar (dollars, people, percent)"),
            display: z.string().describe("How it's shown on the bar, as the narration says it, at most 8 characters, like '$4.4M' or '12%'"),
            cue: z.string().nullable().describe("Two to four words copied exactly from the narration where this place's number is said, so its bar rises then; or null"),
            tone: z.enum(["accent", "danger", "plain"]).describe("accent for the one that matters, danger for one that loses out, plain for the rest"),
          }),
        )
        .nullable()
        .describe("bars: two to twelve places, every number from the brief and in the same unit; tally and lines: null"),
    })
    .nullable()
    .describe("For map scenes that are a tally, lines or bar map, otherwise null"),
  website: z
    .object({
      url: z.string().describe("The page: a company's homepage like 'https://www.amazon.com/', or a link from the brief's Sources"),
      date: z.string().nullable().describe("YYYY-MM-DD to show the page as it looked that day, for a story in the past; null for how it looks today"),
      dates: z
        .array(z.string())
        .nullable()
        .describe("For a page whose change is the point: two or three dates, YYYY-MM-DD, oldest first ('today' for how it looks now), to wipe from one to the next; otherwise null"),
      highlight: z.string().nullable().describe("A few words that appear on that page to circle, or null"),
    })
    .nullable()
    .describe("For website scenes only, otherwise null"),
});
// Planned in two calls, since one schema for everything compiles to more than the
// API's structured output allows: the scenes first, then the diagrams, charts
// and documents among them.
const Plan = z.object({ scenes: z.array(Scene.omit({ flow: true, chart: true, document: true, map: true })) });
const withScene = (field) => z.object({ scene: z.number().int().describe("The scene's number") }).extend(Scene.shape[field].unwrap().shape);
// Tally and lines maps get a call of their own, for the same reason.
export const MapDetails = z.object({ maps: z.array(withScene("map")) });
// The diagrams, charts and documents get a call per kind: since the chart and
// document fields grew (2026-12-09), the three together compile to more than the
// API allows ("compiled grammar is too large", 2026-12-10).
export const DETAIL_KINDS = [
  ["flow", "flows"],
  ["chart", "charts"],
  ["document", "documents"],
];
export const detailSchema = (key, plural) => z.object({ [plural]: z.array(withScene(key)) });

// A scene whose details never came is shown as a picture instead.
const Pictures = z.object({
  pictures: z.array(
    z.object({
      scene: z.number().int().describe("The scene's number"),
      visual: z.string().describe("The real place, thing, event or person the photo shows, in one sentence"),
      search: z.array(z.string()).describe("Two or three Pixabay video queries for fallback b-roll"),
    }),
  ),
});

const MAX_PLAN_CALLS = 4;

/**
 * Whether a diagram, chart or document scene has enough to draw: a move between
 * two parties, two points (one agency is enough for a ratings ladder), a heading.
 * Scenes of other types always pass.
 */
export function drawable(scene) {
  if (scene.type === "flow") {
    const ids = new Set(scene.flow?.parties?.map((p) => p.id));
    return Boolean(scene.flow?.moves?.some((m) => m.from !== m.to && ids.has(m.from) && ids.has(m.to)));
  }
  if (scene.type === "chart") return (scene.chart?.points?.length ?? 0) >= (scene.chart?.kind === "ladder" ? 1 : 2);
  if (scene.type === "document") return Boolean(scene.document?.heading?.trim());
  return true;
}

/**
 * Turns a scene with nothing to draw into an image scene of `picture` ({ visual,
 * search }). Without one, it asks for a picture of what the narration says, so
 * the footage step still looks for something.
 */
export function asPicture(scene, picture, narration) {
  return Object.assign(scene, {
    type: "image",
    visual: picture?.visual?.trim() || `The real place, thing or person this is about: "${narration}"`,
    search: picture?.search?.length ? picture.search : scene.search,
    flow: null,
    chart: null,
    document: null,
  });
}

// The scenes left with no figures, parties or source used to keep their type and
// reach the render empty, where they repeated the shot before (1 to 3 of them in
// five of the first eight plans). Returns their numbers.
export async function pictureEmptyScenes({ title, scenes, sentences, brief, direction }) {
  const empty = scenes.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => !drawable(s));
  if (!empty.length) return [];
  const said = (s) => sentences.slice(s.first - 1, s.last).map((x) => x.text).join(" ");
  const beside = (n) => scenes[n - 1]?.visual ?? "(none)";
  const list = empty.map(({ s, n }) => `[${n}] ${s.type}: ${s.visual}\nNarration: ${said(s)}\nBefore it: ${beside(n - 1)}\nAfter it: ${beside(n + 1)}`).join("\n\n");
  // One small call shouldn't lose a plan that's otherwise done.
  const pictures = await ask({
    label: "scene pictures",
    system: prompt("channel"),
    user: prompt("scene-picture", { title, brief, direction, scenes: list }),
    format: betaZodOutputFormat(Pictures),
  })
    .then((reply) => new Map(Pictures.parse(JSON.parse(reply)).pictures.map((p) => [p.scene, p])))
    .catch((err) => {
      console.log(`  Couldn't plan pictures for the empty scenes (${err.message}), so the footage step searches by their narration.`);
      return new Map();
    });
  for (const { s, n } of empty) asPicture(s, pictures.get(n), said(s));
  return empty.map(({ n }) => n);
}

// What a follow-up call is told about the scenes already planned, so the mix and
// the map limits hold across the whole video.
function earlierScenes(plan, from) {
  const lines = plan.map((s, i) => `${i + 1}. sentences ${s.first}–${s.last}: ${s.type}${s.place ? ` (${s.place})` : ""}`);
  return `Sentences 1 to ${from - 1} are already planned, as these scenes:\n${lines.join("\n")}\n\nPlan only the sentences below, starting at sentence ${from}, continuing on from those scenes: keep the mix across the whole video, don't repeat the last scene's type, and count the maps above toward each place's limit.\n\n`;
}

// Quotes shown on screen must appear word for word in the brief. Drops any that
// don't (the document keeps its heading) and returns those scenes' numbers.
const comparable = (text) =>
  text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
function checkQuotes(scenes, brief) {
  const source = comparable(brief);
  const dropped = [];
  for (const [i, scene] of scenes.entries()) {
    const doc = scene.document;
    if (!doc?.quote) continue;
    const quote = comparable(doc.quote).replace(/^["']|["']$/g, "").replace(/^\.{3}|\.{3}$|…/g, "").trim();
    if (!source.includes(quote)) {
      Object.assign(doc, { quote: null, highlight: null, speaker: null });
      dropped.push(i + 1);
    } else if (doc.highlight && !comparable(doc.quote).includes(comparable(doc.highlight))) {
      doc.highlight = null;
    }
  }
  return dropped;
}

// A document card looks like the real source, so its heading must be the source's
// real title: anyone searching for it should find it. Sets each heading to the
// title its link has in the brief's Sources list ("[Title — Publisher, Year](url)")
// and returns the scenes whose heading changed.
const linkKey = (url) => url.toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[/#?]+$/, "");
function useSourceTitles(scenes, brief) {
  const sources = brief.split(/^###\s+Sources\s*$/im)[1]?.split(/^###\s/m)[0] ?? "";
  const titles = new Map();
  for (const [, text, url] of sources.matchAll(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g)) {
    const parts = text.split(/\s+[—–]\s+/);
    // Only a real title: "Chicago Sun-Times, S&P CreditWatch, 2026" (publisher,
    // topic, year, with no " — ") is a placeholder, and on a card it looked made up
    // (fixes.md, 2026-12-04).
    if (parts.length > 1) titles.set(linkKey(url), parts.slice(0, -1).join(" — ").trim());
  }
  const retitled = [];
  for (const [i, scene] of scenes.entries()) {
    const doc = scene.document;
    const title = doc?.url && titles.get(linkKey(doc.url));
    if (title && title !== doc.heading) {
      doc.heading = title;
      retitled.push(i + 1);
    }
  }
  return retitled;
}

/**
 * The scene plan's first pass: Claude's scenes over the numbered sentences
 * ({ id, part, words, text }). A long script can come back planned only part of
 * the way (an 18-minute one stopped at sentence 60 of 146). The rest is planned
 * in further calls, each shown the scenes so far, instead of stretching the last
 * scene over it.
 */
export async function planScenes({ title, sentences, brief, direction }) {
  // The sentences from `from` on, under their part headings.
  const listing = (from) => {
    const lines = [];
    for (const s of sentences.slice(from - 1)) {
      if (s.id === from || s.part !== sentences[s.id - 2]?.part) lines.push(`\n[${s.part}]`);
      lines.push(`${s.id} (${s.words} words) ${s.text}`);
    }
    return lines.join("\n").trim();
  };
  const plan = [];
  let from = 1;
  for (let call = 1; from <= sentences.length; call++) {
    if (call > MAX_PLAN_CALLS) {
      throw new Error(`Claude planned scenes only up to sentence ${from - 1} of ${sentences.length} in ${MAX_PLAN_CALLS} tries. Run npm run scenes again.`);
    }
    if (call > 1) console.log(`  The plan stopped at sentence ${from - 1}; planning the rest from sentence ${from}...`);
    const reply = await ask({
      label: call === 1 ? "scenes" : `scenes from ${from}`,
      system: prompt("channel"),
      user: prompt("scenes", {
        title,
        first: String(from),
        count: String(sentences.length),
        brief,
        earlier: plan.length ? earlierScenes(plan, from) : "",
        sentences: listing(from),
        direction,
      }),
      format: betaZodOutputFormat(Plan),
    });
    plan.push(...Plan.parse(JSON.parse(reply)).scenes.filter((s) => s.last >= from));
    from = Math.max(from - 1, ...plan.map((s) => s.last)) + 1;
  }
  return plan;
}

async function main() {
  const video = await findVideo(query, "Approved");
  if (!APPROVED.includes(video.status) && !force) {
    throw new Error(`"${video.title}" is "${video.status}". Approve the script in Notion first, or add --force.`);
  }

  const markdown = await getMarkdown(video.id);
  const scriptMarkdown = pageSection(markdown, "Script");
  if (!scriptMarkdown) throw new Error(`"${video.title}" has no "## Script" section on its Notion page.`);
  const notes = bracketNotes(parseScript(scriptMarkdown));
  if (notes.length) {
    const list = notes.map((n) => `  - ${n.text}`).join("\n");
    throw new Error(`The script has [bracketed] notes the narrator would read aloud ([pause] only works at the start of a paragraph). Remove them first:\n${list}`);
  }
  const dir = videoDir(video.slug);
  const paragraphs = await cleanEdits(video, dir, parseScript(scriptMarkdown));
  const sentences = splitSentences(paragraphs);
  if (!sentences.length) throw new Error("The Script section has no narration.");
  // The creative director decides this video's look first (src/direction.mjs).
  if (!existsSync(join(dir, "direction.md"))) await makeDirection({ video, dir, markdown: await getMarkdown(video.id) });
  const direction = directionFor(video.slug, "scenes");

  const totalWords = sentences.reduce((sum, s) => sum + s.words, 0);
  console.log(`Planning scenes for "${video.title}" (${sentences.length} sentences, about ${(totalWords / WORDS_PER_SECOND / 60).toFixed(1)} min)...`);
  const brief = unescapeMarkdown(pageSection(markdown, "Brief") ?? "(no brief on the page)");
  const plan = await planScenes({ title: workingTitle(video), sentences, brief, direction });
  const { scenes, repaired } = fitToSentences(plan, sentences.length);

  // The diagrams, charts and documents, filled in from the narration and the brief.
  const detailed = scenes.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => ["flow", "chart", "document"].includes(s.type));
  for (const s of scenes) Object.assign(s, { flow: null, chart: null, document: null });
  if (detailed.length) {
    for (const [key, plural] of DETAIL_KINDS) {
      const these = detailed.filter(({ s }) => s.type === key);
      if (!these.length) continue;
      const list = these.map(({ s, n }) => `[${n}] ${s.type}: ${s.visual}\n${sentences.slice(s.first - 1, s.last).map((x) => x.text).join(" ")}`).join("\n\n");
      const schema = detailSchema(key, plural);
      const reply = await ask({
        label: "scene details",
        system: prompt("channel"),
        user: prompt("scene-details", { title: workingTitle(video), brief, scenes: list }),
        format: betaZodOutputFormat(schema),
      });
      for (const { scene, ...rest } of schema.parse(JSON.parse(reply))[plural]) if (scenes[scene - 1]?.type === key) scenes[scene - 1][key] = rest;
    }
    // Charts of a series an agency publishes take its official figures (src/officialdata.mjs).
    for (const { s, n } of detailed.filter(({ s }) => s.type === "chart" && s.chart?.data)) {
      const { chart, notes } = await officialChart(s.chart).catch((err) => ({ chart: s.chart, notes: [`couldn't fetch the official data (${err.message})`] }));
      if (chart !== s.chart) console.log(`  Scene ${n}'s chart: official figures from ${chart.source}${chart.data?.title ? ` (${chart.data.title})` : ""}.`);
      for (const note of notes) console.log(`  Scene ${n}'s chart: ${note}. Check the narration says the same.`);
      s.chart = chart;
    }
    const pictured = await pictureEmptyScenes({ title: workingTitle(video), scenes, sentences, brief, direction });
    if (pictured.length) console.log(`  Nothing in the brief to draw for scenes ${pictured.join(", ")}, so each shows a picture instead:\n${pictured.map((n) => `    ${n}: ${scenes[n - 1].visual}`).join("\n")}`);
  }
  // Map scenes that are a tally of places, the lines around a site, a bar map, a
  // relief map or a then-and-now map, filled in from the brief; the rest are
  // drawn from their place.
  for (const s of scenes) s.map = null;
  const maps = scenes.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => s.type === "map");
  if (maps.length) {
    const list = maps.map(({ s, n }) => `[${n}] map: ${s.visual}${s.place ? ` (place: ${s.place})` : ""}\n${sentences.slice(s.first - 1, s.last).map((x) => x.text).join(" ")}`).join("\n\n");
    const reply = await ask({
      label: "map details",
      system: prompt("channel"),
      user: prompt("map-details", { title: workingTitle(video), brief, scenes: list }),
      format: betaZodOutputFormat(MapDetails),
    });
    for (const { scene, ...rest } of MapDetails.parse(JSON.parse(reply)).maps) if (scenes[scene - 1]?.type === "map") scenes[scene - 1].map = rest;
    const filled = maps.filter(({ s }) => s.map).map(({ n }) => n);
    if (filled.length) console.log(`  Maps filled in from the brief: ${maps.filter(({ s }) => s.map).map(({ s, n }) => `${n} (${s.map.style})`).join(", ")}.`);
  }
  // Image and stock scenes shown as several real photos edited together
  // (src/photos.mjs): a named person, a pair, prints, or a quick sequence.
  for (const s of scenes) s.photos = null;
  const withText = scenes.map((s) => {
    const lines = sentences.slice(s.first - 1, s.last);
    return { ...s, narration: lines.map((x) => x.text).join(" "), estSeconds: lines.reduce((sum, x) => sum + x.words, 0) / WORDS_PER_SECOND };
  });
  const sets = await planPhotos({ title: workingTitle(video), brief, scenes: withText });
  for (const [n, set] of sets) scenes[n - 1].photos = set;
  if (sets.size) console.log(`  Photo sets: scenes ${[...sets.keys()].join(", ")}.`);
  const unquoted = checkQuotes(scenes, brief);
  const retitled = useSourceTitles(scenes, brief);
  // Headings that still read like "Outlet, topic, 2026" rather than a real title.
  const PLACEHOLDER = /^[^—–:"]{2,60},\s*([^,]{2,60},\s*)?(19|20)\d\d$/;
  // A full date ("Feb. 25, 2026") marks a speaker-and-date heading, which is fine.
  const DATED = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},\s*(19|20)\d\d$/;
  const placeholders = scenes.flatMap((s, i) => (s.document && PLACEHOLDER.test(s.document.heading.trim()) && !DATED.test(s.document.heading.trim()) ? [`${i + 1} ("${s.document.heading}")`] : []));

  const planned = scenes.map((scene, i) => {
    const lines = sentences.slice(scene.first - 1, scene.last);
    const words = lines.reduce((sum, s) => sum + s.words, 0);
    const { first, last, ...visual } = scene;
    return {
      id: i + 1,
      sentences: [first, last],
      part: lines[0].part,
      narration: lines.map((s) => s.text).join(" "),
      estSeconds: Math.round((words / WORDS_PER_SECOND) * 10) / 10,
      ...visual,
    };
  });

  writeFileSync(join(dir, "narration.txt"), `${paragraphs.map((p) => p.text).join("\n\n")}\n`);
  writeFileSync(
    join(dir, "scenes.json"),
    `${JSON.stringify(
      {
        title: video.title,
        slug: video.slug,
        notionUrl: video.url,
        plannedAt: new Date().toISOString(),
        model: modelFor("scenes"),
        sentences: sentences.map(({ id, part, text }) => ({ id, part, text })),
        scenes: planned,
      },
      null,
      2,
    )}\n`,
  );

  // Share of screen time by scene type.
  const totalSeconds = planned.reduce((sum, s) => sum + s.estSeconds, 0);
  const share = (types) =>
    Math.round((100 * planned.filter((s) => types.includes(s.type)).reduce((sum, s) => sum + s.estSeconds, 0)) / totalSeconds);
  const count = (type) => planned.filter((s) => s.type === type).length;
  const long = planned.filter((s) => s.estSeconds > 10);

  console.log(`
Done: ${planned.length} scenes, about ${(totalSeconds / planned.length).toFixed(1)} seconds each.
  Screen time: flows, documents and web pages ${share(["flow", "document", "website"])}%, other graphics ${share(["chart", "number", "map", "title", "compare"])}%, stock ${share(["stock"])}%, aerial ${share(["aerial"])}%, real imagery ${share(["image"])}%
  Flows: ${count("flow")}, documents: ${count("document")}, web pages: ${count("website")} (${planned.filter((s) => s.website?.dates?.length > 1).length} over time), charts: ${count("chart")}, numbers: ${count("number")}, title cards: ${count("title")}, side by sides: ${count("compare")}, maps and aerials: ${count("map") + count("aerial")} (${planned.filter((s) => s.change).length} before and after)${
    long.length ? `\n  Longer than 10 seconds: scenes ${long.map((s) => s.id).join(", ")}` : ""
  }${repaired ? `\n  Fixed ${repaired} scene boundaries so every sentence is covered once.` : ""}${
    unquoted.length ? `\n  Dropped quotes not found word for word in the brief: scenes ${unquoted.join(", ")}` : ""
  }${retitled.length ? `\n  Document headings set to the source's real title: scenes ${retitled.join(", ")}` : ""}${
    placeholders.length ? `\n  ! Headings that aren't a real title (put the article's own headline, or the speaker and date, in scenes.json): scenes ${placeholders.join(", ")}` : ""
  }
  Claude cost: about $${totalSpent().toFixed(2)}
  Saved: media/${video.slug}/scenes.json and narration.txt`);
}

// Run as a stage; imported (src/model-test.mjs) it only lends planScenes.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
