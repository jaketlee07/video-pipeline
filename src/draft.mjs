// Research brief + script draft for the video marked "Go" (guide stages 2 and 3).
// Writes both into the row's Notion page and moves it to "Script Ready".
//
//   npm run draft                          the row with Status "Go"
//   npm run draft -- walmart               the row with "walmart" in its title
//   npm run draft -- walmart --force       redo it even if not "Go" or the page has content
//   npm run draft -- "its mall" --script-only
//                                          write a new script from the brief on the page
//                                          (e.g. after correcting a fact); about $0.50
//   npm run draft -- walmart --from-file=edited.md
//                                          put a script edited outside Notion on the page
//                                          as a new draft (no Claude; keeps the brief and
//                                          the pinned comment)
//   npm run draft -- --skip-review         start a new video without a recent channel review
//
// A new video starts only after a recent channel review (npm run performance, then
// the youtube-reviewer agent's channel review; see src/performance.mjs), and the
// brief and script follow its lessons in src/prompts/lessons.md.
//
// The research reads the page's Pitch section (npm run pitch), so it backs the
// promise the titles and thumbnails make. Then the hook round (src/hooks.mjs):
// four openings, ranked by a separate critic, and the script is written around
// the winner. The script is checked for stretches of more than two minutes without
// its main place (lesson 6, src/script.mjs) and sent back once to fix them (about
// $0.50, only when it fails). Last, the claims log (src/claims.mjs): every number,
// quote and decision in the script checked against the brief, on the page for
// checkpoint 1.
//
// A new script never throws the old one away: the script on the page, with your
// edits and its pinned comment, moves to an "Earlier script, draft N" section at
// the bottom of the page. Only the section called "Script" is narrated.
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkClaims, claimsSection } from "./claims.mjs";
import { ask, extractTag, prompt, totalSpent } from "./claude.mjs";
import { hookRound } from "./hooks.mjs";
import { lessonsFor } from "./lessons.mjs";
import { findVideo, getMarkdown, pageSections, pitchForSteps, setMarkdown, unescapeMarkdown, updateVideo } from "./notion.mjs";
import { keepEarlier, videoDir, workingTitle } from "./paths.mjs";
import { channelReviewStatus } from "./performance.mjs";
import { PLACE_GAP_SECONDS, parseScript, placeGaps, wordCount, WORDS_PER_SECOND } from "./script.mjs";

const args = process.argv.slice(2);
const force = args.includes("--force");
const skipReview = args.includes("--skip-review");
const fromFile = args.find((a) => a.startsWith("--from-file="))?.slice("--from-file=".length);
const scriptOnly = args.includes("--script-only") || Boolean(fromFile);
const query = args.filter((a) => !a.startsWith("--")).join(" ") || undefined;

// Keep "## " headings for the page's own sections (Brief, Script, ...).
const demoteHeadings = (markdown) => markdown.replace(/^#{1,2}\s/gm, "### ");

const EARLIER = /^Earlier script, draft (\d+)$/i;
// Notes the pipeline writes, dropped when a script moves to an earlier draft.
const OWN_NOTE = /^>\s*(Checkpoint 1:|Not narrated:|Main place:)/;

const checkpointNote = (draft, hasEarlier) =>
  "> Checkpoint 1: fact-check the numbers in the brief's Fact-check list and read the script through, editing anything you like, including the question for viewers and the pinned comment at the end. Then set Status to Approved (or type ! npm run approve in Claude Code)." +
  (hasEarlier ? ` This is draft ${draft}; the earlier drafts are kept at the bottom of the page.` : "");

const quoted = (markdown) =>
  markdown
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => `> ${line.trim()}`)
    .join("\n");

// The page's current script as an earlier draft: kept word for word, edits and all.
function earlierSection(number, script, pinned, writtenOn) {
  const body = script
    .split("\n")
    .filter((line) => !OWN_NOTE.test(line.trim()))
    .join("\n")
    .trim();
  const note =
    `> Not narrated: only the section called Script is. This draft was written ${writtenOn}. ` +
    `To narrate it instead, rename this heading to "Script" and the current Script heading to "Earlier script, draft ${number + 1}".`;
  return [`## Earlier script, draft ${number}`, note, body, ...(pinned ? ["> Its pinned comment:", quoted(pinned)] : [])].join("\n\n");
}

// Moves the last draft file aside (script-draft-1.md, -2, ...) so the cleanup step
// still recognizes its lines as Claude's if you go back to that draft.
function keepDraftFile(dir) {
  const current = join(dir, "script-draft.md");
  if (!existsSync(current)) return;
  let n = 1;
  while (existsSync(join(dir, `script-draft-${n}.md`))) n++;
  renameSync(current, join(dir, `script-draft-${n}.md`));
}

const longDate = (date) => date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const opening = (text, words = 12) => {
  const all = text.split(/\s+/);
  return all.length > words ? `${all.slice(0, words).join(" ")}…` : text;
};
// A stretch without the main place, in words Jake (and Claude) can find in the script.
const describeGap = (g) =>
  `about ${clock(g.from)} to ${clock(g.to)} (${(g.seconds / 60).toFixed(1)} minutes${g.first.part === g.last.part ? `, in "${g.first.part}"` : `, "${g.first.part}" to "${g.last.part}"`}): from "${opening(g.first.text)}" to "${opening(g.last.text)}"`;

async function main() {
  const video = await findVideo(query, scriptOnly ? "Script Ready" : "Go");
  const dir = videoDir(video.slug);
  const markdown = await getMarkdown(video.id);
  const sections = pageSections(markdown);
  const section = (name) => sections.find((s) => s.name?.toLowerCase() === name)?.body ?? "";
  const pitch = section("pitch") ? pitchForSteps(unescapeMarkdown(section("pitch")), { material: true }) : "";
  const vars = {
    title: workingTitle(video),
    subFormat: video.subFormat ?? "not set; pick the best fit",
    notes: video.notes?.trim() || "none",
    pitch: pitch || "No pitch was made for this video (npm run pitch), so there's no package to back yet.",
  };
  const system = prompt("channel");
  let brief;
  let briefOnPage;

  if (scriptOnly) {
    if (!["Go", "Script Ready"].includes(video.status) && !force) {
      throw new Error(`"${video.title}" is "${video.status}". --script-only works on Go or Script Ready rows; add --force to override.`);
    }
    briefOnPage = section("brief");
    if (!briefOnPage) throw new Error(`"${video.title}" has no "## Brief" section to write from. Run npm run draft first.`);
    brief = unescapeMarkdown(briefOnPage);
    console.log(fromFile ? `Putting ${fromFile} on "${video.title}"'s page as a new draft...` : `Writing a new script for "${video.title}" from the brief on its page...`);
  } else {
    if (video.status !== "Go" && !force) {
      throw new Error(`"${video.title}" is "${video.status}", not "Go". Set it to Go in Notion, or add --force.`);
    }
    // Notion marks the empty line a fresh page gets as <empty-block/>.
    if (sections.some((s) => s.name?.toLowerCase() !== "pitch") && !force) {
      throw new Error(
        `"${video.title}" already has content on its Notion page. Add --force to redo the brief and script (the current script is kept on the page as an earlier draft), or use --script-only to keep the brief.`,
      );
    }
    // Each new video starts from a fresh look at how the last ones did.
    const review = await channelReviewStatus();
    if (!review.ok && !skipReview) throw new Error(`${review.message}\nOr add --skip-review to draft without it.`);
    const intro = `Drafting "${video.title}"\n  ${review.ok ? review.message : "Without a recent channel review (--skip-review)."}${lessonsFor("brief") ? " Following the lessons in src/prompts/lessons.md." : ""}`;
    // A draft that stopped after its research left the brief behind, with nothing on
    // the page yet: write from it instead of researching again (2026-12-28, after a
    // dropped connection cost a finished brief). --force researches again.
    const briefPath = join(dir, "brief.md");
    if (!force && !section("brief") && existsSync(briefPath)) {
      brief = briefOnPage = readFileSync(briefPath, "utf8").trim();
      console.log(`${intro}\n\n1/4 The brief: using the one an unfinished run saved on ${longDate(statSync(briefPath).mtime)} (media/${video.slug}/brief.md; --force to research again).`);
    } else {
      console.log(`${intro}\n\n1/4 Researching the brief (web search, a few minutes)${pitch ? ", backing the pitch" : ""}...`);
      const research = await ask({
        label: "brief",
        system,
        user: prompt("brief", vars),
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 20 }],
      });
      brief = briefOnPage = demoteHeadings(extractTag(research, "brief"));
      keepEarlier(briefPath);
      writeFileSync(briefPath, `${brief}\n`);
    }
  }

  let script;
  let pinned;
  // The five openings the draft wrote, for swapping in at checkpoint 1.
  let hooks = "";
  let hookChoice = "";
  if (fromFile) {
    script = demoteHeadings(readFileSync(fromFile, "utf8").trim());
    pinned = section("pinned comment");
    hooks = section("other hooks");
  } else {
    console.log("\n2/4 The hook round: four openings, ranked by a critic...");
    // The hooks need the promise, not the material notes under it.
    const round = await hookRound({ title: workingTitle(video), brief, pitch: pitchForSteps(pitch), system });
    hookChoice = round.choice;
    hooks = round.section;
    console.log("\n3/4 Writing the script around the chosen hook...");
    const reply = await ask({ label: "script", system, user: prompt("script", { ...vars, brief, hook: round.final }) });
    script = demoteHeadings(extractTag(reply, "script"));
    pinned = reply.includes("</pinned_comment>") ? extractTag(reply, "pinned_comment") : "";
    if (reply.includes("</main_place>")) writeFileSync(join(dir, "main-place.txt"), `${extractTag(reply, "main_place")}\n`);
  }

  // The main place, never more than two minutes away (lesson 6). A script from a
  // file is only checked; one Claude wrote goes back once to fix the stretches.
  const placePath = join(dir, "main-place.txt");
  const placeNames = existsSync(placePath) ? readFileSync(placePath, "utf8").split("|").map((n) => n.trim()).filter(Boolean) : [];
  let gaps = placeNames.length ? placeGaps(parseScript(script), placeNames) : [];
  if (gaps.length && !fromFile) {
    console.log(`  It goes more than ${PLACE_GAP_SECONDS / 60} minutes without ${placeNames[0]} ${gaps.length === 1 ? "once" : `${gaps.length} times`}; sending it back to fix ${gaps.length === 1 ? "that stretch" : "those stretches"}...`);
    const reply = await ask({
      label: "script, main place",
      system,
      user: prompt("script-place", { title: workingTitle(video), place: placeNames[0], gaps: gaps.map((g) => `- ${describeGap(g)}`).join("\n"), brief, script }, { lessons: false }),
    });
    script = demoteHeadings(extractTag(reply, "script"));
    gaps = placeGaps(parseScript(script), placeNames);
  }
  const placeNote = gaps.length
    ? `> Main place: the script still goes ${gaps.length === 1 ? "once" : `${gaps.length} times`} more than ${PLACE_GAP_SECONDS / 60} minutes without naming ${placeNames[0]}, which leaves it off screen too (lesson 6): ${gaps.map(describeGap).join("; ")}.`
    : "";

  // Every number, quote and decision in the script, against the brief.
  console.log("\n4/4 Checking every claim in the script against the brief...");
  const claims = await checkClaims({ dir, brief, paragraphs: parseScript(script), system });

  // The script already on the page becomes an earlier draft.
  const oldScript = section("script");
  const keepOld = parseScript(oldScript).length > 0;
  const lastEarlier = Math.max(0, ...sections.map((s) => Number(s.name?.match(EARLIER)?.[1] ?? 0)));
  const archived = keepOld ? lastEarlier + 1 : null;
  const draftNumber = (archived ?? lastEarlier) + 1;
  const draftPath = join(dir, "script-draft.md");
  const writtenOn = existsSync(draftPath) ? `on ${longDate(statSync(draftPath).mtime)}` : "before this one";
  keepDraftFile(dir);
  writeFileSync(draftPath, `${script}\n`);

  // Any other sections on the page (earlier drafts, your own notes) stay as they are.
  const ours = new Set(["brief", "script", "pinned comment", "claims", "other hooks"]);
  const others = sections.filter((s) => s.name !== null && !ours.has(s.name.toLowerCase())).map((s) => `## ${s.name}\n\n${s.body}`);
  const preamble = sections.find((s) => s.name === null)?.body;
  await setMarkdown(
    video.id,
    [
      ...(preamble ? [preamble] : []),
      "## Brief",
      briefOnPage,
      "## Script",
      checkpointNote(draftNumber, draftNumber > 1),
      ...(placeNote ? [placeNote] : []),
      script,
      ...(pinned ? ["## Pinned comment", pinned] : []),
      "## Claims",
      claimsSection(claims),
      ...(hooks ? ["## Other hooks", hooks] : []),
      ...others,
      ...(keepOld ? [earlierSection(archived, oldScript, section("pinned comment"), writtenOn)] : []),
    ].join("\n\n"),
  );

  const paragraphs = parseScript(script);
  const words = paragraphs.reduce((sum, p) => sum + wordCount(p.text), 0);
  const minutes = words / WORDS_PER_SECOND / 60;
  const viewerQuestion = paragraphs.find((p) => /\bcomments\b/i.test(p.text));
  const sources = [...new Set(brief.match(/https?:\/\/[^\s)\]>"]+/g) ?? [])];
  const angle = brief.match(/\*\*Angle:\*\*\s*(.+)/)?.[1].trim() ?? "";

  await updateVideo(video.id, {
    status: "Script Ready",
    text: {
      Brief: angle,
      Sources: sources.join("\n"),
      Script: `Draft ${draftNumber}: ${words.toLocaleString("en-US")} words, about ${minutes.toFixed(1)} min. Edit it on this page${draftNumber > 1 ? "; earlier drafts are at the bottom" : ""}.`,
    },
  });

  console.log(`
Done: "${video.title}" is now Script Ready.
  Script: draft ${draftNumber}, ${words.toLocaleString("en-US")} words, about ${minutes.toFixed(1)} minutes
  Hook: ${hookChoice || "one opening (no alternatives written)"}${hooks ? ", the others are under Other hooks" : ""}
  Main place: ${!placeNames.length ? "not named, so not checked" : gaps.length ? `${placeNames[0]}, still away more than ${PLACE_GAP_SECONDS / 60} minutes ${gaps.length === 1 ? "once" : `${gaps.length} times`} (the note under Script on the page says where)` : `${placeNames[0]}, never more than ${PLACE_GAP_SECONDS / 60} minutes away`}
  Claims: ${claims.paragraphs.reduce((n, p) => n + p.claims.length, 0)} checked against the brief, ${claims.paragraphs.flatMap((p) => p.claims).filter((c) => c.status !== "sourced").length} to look at first (Claims on the page)
  Question for viewers: ${viewerQuestion ? viewerQuestion.text : "none found; add one on the page if you want it"}
  Pinned comment: ${pinned ? "after the script" : "none written; add one on the page if you want it"}
  Earlier script: ${keepOld ? `kept at the bottom of the page as "Earlier script, draft ${archived}", edits and all` : "none"}
  Sources: ${sources.length}
  Claude cost: about $${totalSpent().toFixed(2)}
  Open it: ${video.url}`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
