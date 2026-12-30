# YouTube Automation Guide Book

Oct 16, 2026 · @Jake

## Overview

The plan: one YouTube channel of case studies on how the world really works, built from free stock footage and code-driven motion graphics (no AI video), run as a 90-day test at about $22 to $50 a month and roughly 4 to 6 hours a week. Alternatives considered are recorded at the end for future use.

**Why this niche.** Business and economics explainers earn roughly $6 to $15 per 1,000 views, versus about $0.33 to $3 for Made for Kids content. The proven reference is "How A Single Costco Changes Its Local Economy" by Micro: a familiar place seen through an unexpected economic lens.

**The formula.** Familiar thing + unexpected economic lens = the hidden system behind ordinary life.

**Policy reality.** YouTube's inauthentic content policy (renamed July 2025, enforced at channel level since 2026) demonetizes mass-produced, templated content, AI or not. AI as a production tool is fine. What protects the channel:

- Every video genuinely researched and distinct
- Your own editorial voice and takes in every script
- One consistent ElevenLabs narrator voice reading scripts you shaped yourself
- Human judgment on every creative decision; automation only for grunt work

**Niches ruled out and why:** baby and kids content (low RPM, Made for Kids restrictions, heavy AI scrutiny), Reddit story narration (reading content you did not create is a named violation), AI music loops (primary enforcement target).

## Niche and Positioning

**Niche:** case studies on how the world really works: one real story (a company, a town, a product, a decision, an event) broken down from the record. Business, technology, cities, history and the news. The method and the look are the constant, not the subject.

**Pitch:** how the world really works, one case at a time.

**Audience:** curious adults 20 to 45, not business specialists. Anyone who has been to a Costco, a gas station or an airport, or has seen a headline and wondered what it really means.

**Sub-formats to rotate:**

| Sub-format | What it covers | Example title |
| --- | --- | --- |
| Local impact | What one store, factory or stadium does to a town | What Happens to a Town When Walmart Leaves |
| Economics of small things | Zoom in on one ordinary object or business | The Economics of a Single Vending Machine |
| What happens when | Follow one event as it ripples outward | What Happens When a Small Town Hospital Closes |
| Industry secrets | Hidden worlds most people never think about | The Secret World of Shipping Containers |
| Under the hood (occasional) | Tech systems explained with engineering authority | What Actually Happens When You Tap Your Card |
| Rise and fall | How a company, product, place or idea took off or fell apart | How Blockbuster Went From 9,000 Stores to One |
| Big decisions | One choice by a company, city or government, and everything it set off | The Highway That Split a City in Two |
| In the news | A current event explained: who gains, who loses, what usually happens next | What Happens to a Company When Its Founder CEO Leaves |

**Channel name: Everyday Case Study** (chosen November 18, 2026). Broad enough for every sub-format above, and it says what the videos are: a case study of something ordinary. On November 18 the YouTube handle @EverydayCaseStudy, everydaycasestudy.com and everydaycasestudy.co were all free; the TikTok and Instagram handles are confirmed at signup.

**About text** (YouTube Studio, Customization, Basic info, Description; rewritten December 11, 2026):

> The stories behind the companies, places and headlines you already know.
>
> Everyday Case Study takes one real case and breaks it down from the record: the filings, votes, court cases and budgets behind it. What happened, who paid, who decided, and what it shows about how the world really works.
>
> Comment with the story you want us to break down next.

It names no videos, by the owner's choice. The first version opened with the Walmart video's question and promised "the sources listed in every description", which the descriptions don't do (they credit photos and footage only). Add that promise back only if the descriptions start listing research sources.

Channel art: `npm run channel-art` renders the profile picture and banner. Thumbnails, titles and descriptions come from `npm run package`.

Earlier candidates, for the record: Spillover, Knock-On, Markup, Undercount, Tollbooth, Follow the Dollar, Why It Costs That, Who Pays For This, The Hidden Bill, The Receipt, Exit Ramp Economics, Small Town Big Money, Field Case Study (most of their YouTube handles turned out to be taken). Ruled out: Second Order, Ripple Economics.

## Account Setup

Use a dedicated Gmail for the channel, run the channel as a Brand Account, and lock security down on day one.

- [x] Pick the channel name: Everyday Case Study (YouTube handle and .com free on Nov 18, 2026)
- [ ] Create a new Gmail just for the channel
- [ ] Turn on 2-step verification with an authenticator app or security key (not SMS)
- [ ] Create the YouTube channel as a Brand Account under that Gmail
- [ ] Add your personal Gmail as an owner so you can switch in without logging out
- [ ] Sign up for a Pexels API key, ElevenLabs, Canva and socials with the channel Gmail
- [x] Claim @EverydayCaseStudy on YouTube (confirmed December 11, 2026: youtube.com/@everydaycasestudy is the channel)
- [ ] Grab everydaycasestudy on TikTok and Instagram for Shorts reposts
- [ ] Link to your existing AdSense account once eligible (AdSense is per person, not per channel; only one allowed)
- [ ] Use personal devices and accounts only
- [ ] Later: custom domain email via Google Workspace once sponsors reach out
- [ ] Later: LLC and an accountant once revenue is real

**Security note:** creator channels are often hijacked through fake sponsorship emails with malware attachments. Never download files from sponsor pitches.

## Tool Stack

The core stack is free apart from ElevenLabs for narration and an optional paid stock library.

| Job | Tool | Cost (USD/mo) | Notes |
| --- | --- | --- | --- |
| Research, scripts, scene list | Claude | Existing plan | Research briefs with sources, script drafts, scene JSON with stock search keywords |
| Stock b-roll | Pexels and Pixabay (free API) | Free | Pulled automatically by keyword per scene |
| Extra stock (optional) | Storyblocks or similar | Optional, verify price | Only if free libraries run thin |
| Aerials and maps | Google Earth Studio | Free | Real flyovers of actual towns; follow attribution rules |
| Real places and brands | Press kits, Wikimedia Commons | Free | Logos, storefronts, executives |
| Old photos, newspapers and maps | Library of Congress (photos with no known restrictions; Chronicling America newspapers to 1963; Sanborn fire insurance maps), Internet Archive film, USGS historical topographic maps | Free | The past, shown with its own pictures; credited in the description |
| Filings and official figures | SEC EDGAR (full-text search of company filings), Census Bureau, FRED (St. Louis Fed, carrying BLS series) | Free (EDGAR asks for a contact, `SEC_CONTACT`; Census and FRED keys are free) | A quote shown in the real filing; chart figures straight from the agency |
| Assembly and motion graphics | Remotion (React) | Free for individuals | Places clips on voice timing; animates charts, maps, numbers, captions; check license if you form a company with employees |
| Narration | ElevenLabs | About $22 (verify) | Pick one voice and use it in every video; API returns word timestamps for Remotion; paid tier needed for commercial rights |
| Music | YouTube Audio Library | Free | Epidemic Sound later |
| Thumbnails | Canva | Free tier | A/B test in YouTube Studio |
| Trends and analytics | Google Trends, vidIQ, YouTube Studio | Free tiers | Track CTR and retention |
| Orchestration | Notion or Airtable, n8n | Free tiers | Control panel and pipeline glue |

AI video (Higgsfield, Grok) is not in the core stack. Add it only for a scene that stock, Earth Studio and graphics genuinely can't cover; see Alternatives Considered.

## Video Format

Each long video runs 12 to 23 minutes (about 1,800 to 3,500 words of script, depending on how much the research supports) and spins off 2 to 3 Shorts. Reference channel: Modern MBA, which covers the same territory industry by industry with an on-camera host. This channel's edge is the ground-level view: one named town or store, on a map.

**Script structure:** a story, not a list. These are guides, not a template: since December 2026 the prompts say "usually" and "aim for" rather than exact counts and quotas, so each story can find its own shape. Only accuracy (nothing said or shown that the brief doesn't hold) is firm.

1. **Hook (about 30 to 45 s):** open on the stake at one real place, not on a date, move through what happened there in a few short turns, and end on the wider stake or the question, with a thread left open. Example opening: "When the Walmart in Fairfield, Alabama closed, it took a third of the city's sales tax with it."
2. **Straight into the story:** no separate setup. Why it matters to the viewer, and the argument in one sentence, come inside the first chapter.
3. **How the money works:** who pays whom, step by step, drawn as a flow diagram, the first time the story needs it.
4. **Chapters, usually 4 to 6:** in whatever shape the story takes (forward in time, one decision leading to the next, two places in parallel, following the money), each with named people or companies, a turn, and a reveal backed by a number, a case or a quoted document.
5. **Takeaway:** the non-obvious conclusion, then one question for viewers, ending on the strongest line. No tease of another video.

**Visual mix per video** (where the first videos started; there's no quota now, and the creative director sets each video's mix, with flat screens kept under about a third):

| Visual type | Share | Source |
| --- | --- | --- |
| Evidence and explanation: money-flow diagrams, source documents with the key line highlighted | \~20% | Remotion components, from the brief's money flows and exact quotes |
| Other graphics: charts with a one-word headline, maps, big numbers, text callouts | \~30% | Remotion components (your signature look) |
| Stock b-roll | \~20% | Pixabay via API, only for ordinary visible things, never as a metaphor |
| Aerials of real places | \~15% | Wikimedia Commons, or a map zoom |
| Real branded imagery | \~15% | Press kits, Wikimedia Commons |

**Rules of thumb:** a new visual every 8 to 12 seconds; narration at the narrator's own pace, about 145 words a minute. The channels this one is modelled on run 180 to 215, and until December 2026 the narration was sped up 1.12× to about 170, but in a voice test the owner heard that as rushed, dates and numbers most of all; so pace comes from pauses and variety rather than speed, numbers get room after them, the biggest reveals get a beat before them and chapters a longer gap. No burned-in captions on long videos, as none of those channels use them: upload the exact .srt instead. Burned-in, word-by-word captions without punctuation are for Shorts. Because every channel uses the same free stock, the brand lives in the graphics. It first lived in one palette, one font pair and one chart and map style, used in every video; after five videos that read as a template, so now each video wears a look picked for its story (`looks/`), and the brand (`brand.json`) is what every look keeps: the narrator, the channel's name on a tab at the top of every opening (as on the banner), amber for what matters (the pen circles and underlines, the highlighter, the number tags), numbers set in the condensed face of the channel's name and thumbnails, real sources on screen, the thumbnail style and the captions. A look changes the ground, the headings, the photo grade, how labels and tags are set and how it cuts, never those. Showing the actual sources on screen is also the channel's best answer to YouTube's inauthentic content policy, which judges whether a whole channel looks templated and mass-produced.

**Packaging (for the title, thumbnail and description stage):** titles use an attention pattern that's winning in the niche right now (a big number, an extreme, a fight, a contradiction, the real reason, or a question), in any form. Until 2026-12-10 they had to be questions; the owner dropped that rule because the winning titles take every form. They're clickbait, and every word must hold up against the narration. The thumbnail says what the video is about at a glance and makes the viewer need the answer: a hook headline across the top that still names the subject ("THIS CITY PAYS AMAZON"), a bright, real photo of the thing itself filling the frame (or two side by side, to set one side against the other), and one callout, a number tag or a receipt with the line that matters circled. Logos where they help. Since 2026-12-11 at least one of the three ideas is bold, after the owner's hand-made mascot face-off for the Buc-ee's video: a face-off of the two sides, a company's own logo or mascot, a red SUED or BANNED stamp, a ban circle, a huge red number, the video's own chart crashing. The top explainer channels' thumbnails give the glance a verdict or a fight, not just a subject, and ours looked quiet beside them in the mock feeds. Each device is a claim, so a stamp, strike or big number has to carry the narration's own words, and Gemini judges the mock feed before the owner picks. Descriptions retell the story in two or three short paragraphs naming the places and companies, then the chapters and the photo credits the licenses require; no source list. Optional: a simple illustrated mascot (static art animated in Remotion) that pops in to point at key numbers.

**Shorts:** each built around the single most surprising stat from the long video, ending with a pointer to it.

## Production and Automation Workflow

Code assembles the video; you only check the script and the final render. Two human checkpoints, no manual timeline editing, no auto-publishing.

| # | Stage | Tool | Automated | You |
| --- | --- | --- | --- | --- |
| 0 | Channel review | `npm run performance`, youtube-reviewer agent | YouTube Analytics snapshot; retention drops tied to what was on screen; `src/prompts/lessons.md` rewritten | Ask for the channel review before each new video |
| 1 | Topic pick | Notion/Airtable, Claude, Google Trends | 20 ideas a month, competitor scan | Mark the best one "Go" |
| 2 | Research brief | Claude with web search | Data, studies, case examples with sources | Fact-check key numbers |
| 3 | Script | Claude + script template | First draft in your structure | **Checkpoint 1:** rewrite hook, add your takes, approve |
| 4 | Scene JSON | Claude | Each narration chunk mapped to a scene type (flow, document, chart, map, number, title, stock) with search keywords and data | None |
| 5 | Voiceover | ElevenLabs API | Word-level timestamps generated | Listen through once; fix mispronunciations |
| 6 | Stock fetch | Script calling Pexels/Pixabay APIs | Top 3 clips per scene downloaded | None |
| 7 | Aerials | Google Earth Studio | Reusable flyover templates | Set the location (a few minutes) |
| 8 | Render | Remotion | Clips, charts, maps, captions and music placed on voice timing; long-form and vertical Shorts rendered from the same scene JSON | None |
| 9 | Review | `npm run review`, youtube-reviewer agent, you | Stills, contact sheets and measurements; an expert review with pass/fail checks and fixes | **Checkpoint 2:** read the review, watch once, swap bad clips in the scene JSON, re-render |
| 10 | Thumbnail and title | Canva, Claude | 10 title options, thumbnail template | Choose |
| 11 | Publish | YouTube Studio scheduler | Description template with sources | Upload, schedule, final check |

**n8n wiring:**

1. Row set to "Go" in Notion/Airtable triggers Claude: brief, script, scene JSON written back to the row.
2. You approve the script (checkpoint 1); status change triggers the stock fetch and asks for the voiceover.
3. Voice file lands in the project folder; transcription adds timestamps.
4. Remotion renders long-form plus Shorts into the folder; row moves to "Review".
5. After checkpoint 2, you upload and schedule.

**One-time build (1 to 2 weekends):** Remotion scene components (stock clip with Ken Burns motion, bar and line charts, map zoom, big number, title card, captions, intro/outro), a vertical Shorts template, the Pexels fetch script, and the n8n flow.

### The front of the pipeline: pitch, hook round, claims

Three checks come before any money is spent on a video.

- **The pitch, before Go** (`npm run pitch`). Most views are won or lost on the title and thumbnail, and Walmart's click-through rate said that's where ours lose them. So the package comes first: the best title and thumbnail as one pair, two or three alternative pairs and the first 15 seconds, judged against what's working for competitors right now. They come as pairs because the viewer sees them together, so each pair is judged as one (the owner's call, 2026-12-28). With them comes a check of the real material: meeting recordings, documents, photos of the people and the places from above. The data center video worked because Fargo's recordings existed, and stock footage of somewhere else, the reviewer's most frequent complaint, fills in when real material is thin. A topic that can't produce a strong package or real material isn't made.
- **The hook round, inside the draft.** Four openings, each a different way in, are ranked by a separate critic. A writer picking its own favourite is the weakest judge. The critic holds each hook to the pitch's promise, the brief and what our own retention curves taught (the Hook lessons).
- **The claims log, before voicing** (`npm run claims`). Every number, quote and stated decision in the script is matched to its source in the brief. The data center video's 326-versus-325 count and Fargo's half-annexation were caught after voicing, which cost credits and made the cuts workaround necessary. Voicing now stops while any claim doesn't match the brief or has no source there.

### The creative director

Every video was planned from the same rules: the same mix of scene types, the same opening, the same music arc. So they started to look templated. Once the script is approved, a creative director (`npm run direction`, run by `npm run scenes` when there's none) reads the script, the pitch, the catalog of what the renderer can draw, and what the last two videos did. It then writes `direction.md`:
- this video's on-screen structure and its opening;
- one signature visual that comes back and pays off;
- which kinds of scene to lean on;
- how its tags work, and its music arc;
- how it ends: on the takeaway's strongest image, or back on the opening image, changed by the story, when the case earns it (a mall's empty lot that opened the video, now a warehouse). That's a choice for each story, not a rule;
- what it won't repeat;
- one or two tests;
- any new visual device worth building.

The scene planner, the beats and the music each read their part of it. Some things are fixed on purpose so the channel stays recognizable, and every look keeps them (`brand.json`): the narrator, the name tab, a dark ground with light text, one type family (Barlow Condensed in capitals for headings and numbers, Inter for captions), the amber that marks what matters, real sources on screen, the thumbnail style and the captions. Each video wears a look from `looks/`, picked by the director for the story, and a look changes only what sits inside that: the ground's tint and texture, the second colour, a light photo tint, how labels and number tags are set, a few layouts (a photo as a taped print, a number as a till receipt or set beside its label), and how it cuts. Every video in one look, with the same push-and-blur on nearly every cut, read as a template (an audit of the first five renders, December 2026), and YouTube's policy on inauthentic content looks at exactly that. The first looks went further (light paper grounds, other typefaces, black-and-white and blue-monotone photos) and read as different channels, so in December 2026 they were brought inside the brand: the variety now comes from the layouts, the cuts, the music and the story's own pictures. `npm run look` shows a video's moments in each look before the render.

The director can only choose from what the renderer can draw, so variety also means building one or two new devices per video, the first time a story needs one. The video review checks the render against the direction.

### Channel review (stage 0, before each new video)

Run `npm run performance`. It saves a snapshot of the channel in `media/channel/performance/<date>/`: for every upload, views, impressions and click-through rate, average view, subscribers, traffic sources and the retention curve, lined up against the video's own narration and scenes, so each big drop shows what was said and on screen at that moment. It needs a one-time Google sign-in (`npm run youtube:auth`); without it, only public views, likes and comments are read. Then ask Claude Code for the **youtube-reviewer** agent's channel review. It compares the videos, ties retention drops to their causes, and rewrites `src/prompts/lessons.md`: a short list of lessons, each with its evidence and date, marked as a hypothesis while the evidence is thin, with the old version kept in `src/prompts/earlier/`. `npm run draft` adds those lessons to the brief and script prompts, and won't start a new video without a review from the last 7 days that covers every published video (`--skip-review` overrides it). Exact numbers stay in `media/`, out of git, since the repo is public.

### Video review (after render, before checkpoint 2)

Run `npm run review`. It makes stills, contact sheets and measurements of the finished video in `media/<video>/review/` (no Claude calls, about 20 seconds). Then ask Claude Code for the **youtube-reviewer** agent. It's a separate agent, defined in `.claude/agents/youtube-reviewer.md`, that acts as a YouTube strategist and editor for faceless case-study explainers. It looks at the frames, reads the script and measurements, compares the video with the channel's earlier ones and with competitors (The Invisible Map, Modern MBA, Wendover, Micro and others), and writes `review/review.md`:
- a verdict;
- the first 60 seconds moment by moment;
- where attention sags;
- visuals and audio;
- competitors and channel-level factors;
- fixes split into before-upload and pipeline changes;
- a table of checks, each pass or fail with evidence (most are guides a video can miss for a reason its story gives, which the review notes rather than flags; wrong place, glitches, real people and the main place are firm): the first frame is a real place or map; the stake comes by 0:15; no repeated facts in the hook; flat screens are about a third or less; something changes every 3 s or so throughout; the main place is on screen 70% of the time; no wrong-place stock; no glitches; the comment question is at the end; it's readable at phone width; the narration check is cleared.

It can't hear audio, so it lists the clips to listen to. It only writes inside `review/`.

Gemini watches each render as a second reviewer (`npm run gemini-review`, run by the youtube-reviewer agent first). Gemini can see the video move and hear it, so it catches what stills miss: a cut on the wrong word, music over a clip's speech, a caption out of step. It makes two passes, the whole video and then the first minute at full resolution as a new viewer would see it, and writes `review/gemini.md` with each spot timed and tied to its scene. The agent checks every picture spot against a still before passing it on, since Gemini sometimes reports a number caught mid-count, or a date it thinks is in the future. It runs on Gemini's paid tier (billing on since 2026-12-09), where Google says what's sent isn't used to improve its products; the render is uploaded at 960 pixels and deleted from Gemini afterwards. Every Gemini call prints its rough cost from the list prices in `src/gemini.mjs`, and `npm run status` adds Gemini's spend to Claude's.

Gemini also listens to the music (`npm run music-check`, at the end of `npm run music`). Claude picks each part's mood from the words alone; Gemini hears the mix the viewer will hear and says, part by part, whether the mood fits and what would fit better, and where the music covers a word or a change jars. It's a second opinion, like the voice check: the owner listens to the spots it lists.

### Reviewers at each step, in parallel (added 2026-12-09)

The video review came only after the render, so a weak script line or a wrong shot was found when fixing it cost the most: a re-voice or another 20 to 30 minute render. Now each step has its own readers, each looking at one thing, run side by side:
- **Before checkpoint 1,** `/script-review`.
  - Three script-reviewer passes:
    - structure and retention: the beats, whether the ending pays off the hook, open questions, where viewers would leave;
    - delivery: does it sound like a person talking, or like AI writing;
    - truth: any line, picture or metaphor that claims more than the brief and the claims log hold, with searches for evidence against the central claims.
  - A cold viewer who reads only the narration and says what it took away. Its wrong answers show what isn't clear.
  - The techniques come from published Claude skills for script writing and AI-writing cleanup. Their rules that clash with this channel's (a next-video tease, a mid-video subscribe ask, invented colour) were left out.
- **Before the render,** `/plan-review`. Contact sheets of every pick (`npm run plan-sheet`), checked in stretches for wrong places, people, years and repeats, and every on-screen number checked against the brief.
- **After the render,** the review-fix workflow's review is five specialists at once (picture, sound, facts on screen, story and pacing, packaging). A merge step confirms each must-fix against a frame.
- **Weekly,** a scout agent looks for what the pipeline doesn't do yet and writes proposals to `media/channel/scout.md`.

These agents run in Claude Code on the owner's subscription, so they add nothing to a video's API bill. None of them changes the script, approves anything or spends credits: they write into `review/`, and the main session makes the fixes the owner wants.

### Which Claude model does what (2026-12-09)

Every API call used to run on Opus 5.5, the top model at $4 / $20 per million tokens in and out, even simple jobs like picking stock footage from stills. Sonnet 5.5 costs half that, and Haiku 5.5 a fortieth ($0.10 / $0.50, under 100,000 tokens a prompt).

`claude-models.json` sets the model for each kind of call, as data, so moving one is a one-line change. Every call is now logged with its tokens and cost (`npm run costs`). A call moves only after `npm run model-test` shows the cheaper model holds up on a finished video's own calls. The rule is to keep Opus where the writing or judgment is the product: the pitch, the brief, hooks, script, claims, direction and packaging.

Prompt caching was tested and left off (2026-12-09, $0.18). The one big shared input is the brief, about 16,000 tokens, sent to roughly ten calls a video. A cached brief is read back for under a cent instead of about 7 cents, but only by a call asking for the same answer format. A different structured-output schema starts a new cache, and each of those ten calls has its own. The repeats that do share a format (claims re-checks hours apart, a re-run stage) are too rare and too far apart to pay for the cache writes. Most of the bill is output and the footage candidates' pictures, which caching doesn't touch.

The first test (the mall video, 2026-12-09, about $2.30) kept both calls it tried on Opus.
- **Footage picks.** On 45 scenes with runners-up, Opus's picks matched the finished video's 60% of the time, Sonnet's and Haiku's 40%. Opus was right where the others weren't on ten or eleven scenes, against one or two the other way.
  - Haiku picked wrong places: a snowy forest road for the mall's last open stores, and a Florida mall for an Ohio one.
  - Sonnet left good scenes with nothing.
  - Most of the picking cost is the candidates' pictures going in, not the answer coming out.
- **The scene plan.** Haiku ran out of output before finishing. Sonnet's plan cost $0.47 and had good ideas, but it repeated the same warehouse shot where Opus varied the pictures, and it held each shot longer.

The results are noted in `claude-models.json` under `tested`. The next candidates are the small helper calls (search words, music moods, cleanup) and lower effort on Opus, each tested the same way. Fewer re-runs, now that the script and the plan are reviewed before the expensive steps, may save more than any model change.

### Maps that carry the story

Two map scenes are planned from the brief rather than from a place name (`src/prompts/map-details.md`):
- **Tally map:** a US map with a dot for every place in a set the narration counts (every local vote on the same question), coloured by how it went, lighting up as the total is said, with the odd one out singled out and named. It can come back later with the others pulsing, and close in on the odd one out to lead into its aerial.
- **Lines map:** the boundaries that decide who collects a site's taxes or who gets a vote (school districts, city limits), from the Census Bureau's TIGERweb (public domain, `src/tiger.mjs`), over a tilted satellite view, with the site and a nearby school or town pinned and what each gets ("$0") coming in as it's said.

Five more are drawn in 3D or from old maps:
- **Bar map:** a bar rising from each place on a tilted map, its height the place's number, as an alternative to a bar chart that keeps the places on the map. Every bar measures the same thing.
- **Relief map:** the aerial photo of the place, then the land rises into its real shape as the camera tilts, from USGS 3D Elevation Program heights (`src/relief.mjs`), with the place and nearby features pinned. Heights are raised a few times over, since true scale is nearly flat across a town, and the credit on screen says by how much. For a story where the land matters: a valley, a floodplain, a ridge, a river. It takes about 4 seconds a frame to draw, so it's rendered once by itself and kept (`src/prerender.mjs`, `render/prerendered/`); later renders play that clip unless the map, its length, the look or the renderer's code changed.
- **Then and now:** the place on the USGS topographic map of the year the story looks back to (every edition since 1884, through Esri's service of the USGS collection; `src/oldmap.mjs`), wiping across to today's aerial photo of the same ground as the narration turns to today. Given two or three years, it steps through each year's map first (1955, then 1980, then today), each wipe on the words that bring it in. Where two map sheets meet, their print colours can differ: they're the real maps.
- **Fire insurance map:** the block or corner the story is about on a Sanborn map from the Library of Congress (public domain, about 1870 to the 1960s; `src/sanborn.mjs`, `remotion/scenes/Sanborn.jsx`). The atlases aren't mapped to coordinates, so Claude finds the spot the way a person would: it reads the atlas's index sheet for the sheet that shows the named streets, then finds the corner on that sheet (two calls with images, about $0.10). The shot starts on the whole sheet and pushes in until the street names and the buildings around the spot fill the frame, then circles it. If the town has no atlas online, or the streets can't be read, the scene gets the regional map instead.
- **Paper trail:** a document scene where the earlier documents the video has shown float behind in depth, and the new one lands in front, for a story that builds a case document by document. Each earlier record floats as it was shown: its captured page, a newspaper clipping, or the typed sheet. A document shown as its real page keeps its trail too, with the trail floating alone for a moment before the page lands.

The brief lists every counted place and where the site sits, so these can be drawn. Aerial zooms over the sea fill the gaps in the imagery with the photo's own water colour, and city limits that run out over water are drawn only along the land.

### Real people, photos edited together, and real voices

A scene of real imagery can be several photos edited together instead of one held picture (`npm run photos`, which `npm run scenes` runs for every new plan; `remotion/scenes/Photos.jsx`):
- **Person:** a named person's photo lands as a print, with their name and role. Only someone the narration names, and only a photo that's plainly them: several people can share a name, so a Commons portrait has to say who this one is (the Fargo one, not the Florida one).
- **Pair:** two things side by side, the second wiping in as it's named.
- **Prints:** two or three photos landing like prints on a table as the narration names each.
- **Sequence:** two to four full-screen photos cutting on the narration's beats.

The photos come from Wikimedia Commons and from the video's own library (`npm run library`, from `photos/sources.json`):
- free-licensed photos (Commons, public-domain government portraits, press-kit headshots);
- clippings of news articles, with the photo inside the outlet's page and the outlet credited on screen. A paywall pop-up is never got around: that clipping is dropped.
- stills from official meeting recordings.

The footage search also looks in the Library of Congress (`src/loc.mjs`): old photos from its collections (the Farm Security Administration, the historic buildings surveys, John Margolies' roadside America and more), only those it marks "No known restrictions", credited to their collection; and, for a scene about a dated event before 1964, a page from Chronicling America cropped around the words of the story, which lands as a print like any clipping. Newspaper searches are slow (a minute or two each), so Claude plans them only for scenes where a paper of the time would have printed the event.

Old photos and film from the archives (Library of Congress, Internet Archive) carry their year in the corner when it's 15 or more years back, so the past is never mistaken for today; the footage prompt asks for them only under lines about that time.

Gemini watches every new video pick after the still check (`src/gemini-watch.mjs`): Claude chose it from stills, which can't show a clip that drifts somewhere else, a caption that fades in, a presenter turning to the camera, a road sign from another country or the warped shapes of AI footage. Each clip goes as a small silent copy of its first 15 seconds, six to a request, a few cents each (stock and archive footage is public). A clip it drops goes first among the scene's alternates, to swap back by hand if the call was wrong, as with the still check. In the first test it dropped three of six mall clips: a shoe shop on a European street (cobbles, a parked car outside) standing in for a mall, produce crates with Portuguese labels, and escalators running when the scene wanted them still.

Quotes from a public company's own reports are shown in the real filing (`src/edgar.mjs`): a document scene that cites a 10-K, 10-Q, 8-K, proxy or prospectus, and isn't already on sec.gov, is searched for in EDGAR's full-text search by the quote's longest run of words, and the filing it's in becomes the document's page, captured and highlighted like any other. Among the filings that carry the words, the form the document names comes first (a 10-K's sentence is often in that day's 8-K press release too). EDGAR asks automated tools to say who they are, so it needs `SEC_CONTACT` (an email) in `.env`; it's sent only to sec.gov. sec.gov turns away headless browsers even when they say who they are, so the filing and its pictures are fetched as plain requests carrying that contact, as SEC's access policy asks, and drawn by the browser; the filing's type is enlarged by 40% before the screenshot, since 10-point type across a whole page can't be read on screen.

A chart of a series an agency publishes (a town's population, a county's jobs or unemployment, prices, retail sales) gets its figures straight from the source (`src/officialdata.mjs`): the Census Bureau for a place's population (`CENSUS_API_KEY`): its API for 2000 on, and before that the census counts in the place's Wikipedia article, used only when that table's 2000, 2010 and 2020 counts are exactly the Bureau's, so it's a faithful copy (the credits say so); FRED for the rest (`FRED_API_KEY`), skipping FRED series a company owns. FRED's own search ranks badly ("department stores" brings up the price of ground beef first), so a series is taken only when its title has every word the planner gave, or when the id the planner remembers has a title that says the same. The official series is used only when it's the same measure as the brief's, so most years are within a tenth of it, trying both the year's average and the year's total for a monthly series (department store sales in a year, not a month), and in whatever thousands or millions the brief uses. Then any year that differs by more than the brief's own rounding (8.7% against the official 8.4%) takes the official figure and the run says so, since the narration may need the same fix. A series that matches nowhere leaves the chart as the brief has it, with a note to check which is right.

A caption only shows when the photo's own title supports it, so a stand-in is never labelled as the real place.

Real voices come from official meeting recordings (`npm run clips`):
- **Where they come from:** the city's or county's own download, or the town's YouTube channel when that's the only copy. If YouTube asks to confirm you're not a bot, stop rather than get around it.
- **Finding clips:** Whisper transcribes each recording on this Mac, and Claude suggests two to four clips that fit the script. A person checks them by ear.
- **In the render:**
  - The narration pauses for each clip, or skips its own reading of a quote the clip replaces.
  - Everything after a clip moves later, and the music ducks under it.
  - The clip shows where and when it was recorded, who's speaking (residents by role only) and captions.
  - `render/timing.json` holds the timing as rendered, for review, packaging and Shorts.
- **Clean edges:** a clip ends in the quiet between words, found in its sound; a dropout inside it can be skipped, and a roll call can carry hand-checked captions.
- **Checked by ear:** after cutting, Gemini watches and listens to each clip (`clips/check.json`): a start or end inside a word or a breath, the time from the last word to the narration (about 0.8 s, counting the render's own pause), caption words that differ from what's said, burned-in banners to crop, and sound trouble. It changes nothing; listen at the times it gives. On the data center video's clips it heard one ending on half a word ("al-") and found a disclaimer banner burned in, and it disagreed with some hand-checked roll call captions, which is why a person decides.
- **Cutting a sentence after voicing:** list it in `edits.json` (`cuts`). The render splices it out of the voiced narration and moves everything after it, so a claim that turns out wrong or unconfirmed can go without paying to voice the paragraph again. The script on Notion keeps the text, with a note saying it was cut. Cut the sentences that only set the claim up too.
- **Hand fixes in `scenes.json`:**
  - An aerial whose site isn't on OpenStreetMap yet (a campus still being built) takes `site: { label, lat, lon }`. The zoom then ends on those coordinates and circles them. Run `npm run footage -- <video> --redo=<id>`.
  - A chart bar whose number the narration rounds ("4.4 million" for 4.36) takes `cue`, words copied from the narration, so it lights when they're said.
- **Hand fixes to tags (`beats.json`):** edit its `raw` list (`shot`, `kind`, `text`, `note`, `cue`), never `beats`. Every render rebuilds `beats` from `raw`, checking and timing each tag against the narration. Claude plans `raw` again for each shot whose picture or narration changes (the others keep theirs), so make tag fixes after the scene and narration fixes. Photo sets take tags too (numbers, or a word on its cue like "NDA"), not labels, since each print is already named.
- **In the render:** a scene that ends with a clip cuts to the next one on the clip's last frame, so the picture behind the clip never flashes back. Side-by-side panels nobody names land together. A page's source tag sits in the bottom corner, and a push in on a page keeps the starts of the lines on screen.

### The learning loop

The channel should get better at what works, from evidence rather than guesses:
- **Our numbers:** `npm run performance` reads YouTube Analytics. It covers retention lined up with the narration, traffic sources, and impressions and click rate from the daily reach reports.
- **Competitors:** `npm run competitors` reads public numbers for channels like ours: what's beating its channel's usual right now, what's rising fast, and which smaller channels are breaking out on our kind of story. Public data shows reach, not retention, so it teaches topics and packaging. Pace is studied from videos the owner points at.
- **Tests:** each video carries one or two deliberate changes, listed in `media/channel/tests.md`. The checks after upload (`npm run checkup` at 48 hours, 7 days and 28 days) grade them, alongside the comments and YouTube's own A/B test.
- **Lessons by stage:** the channel review writes `src/prompts/lessons.md` in sections (Topic, Research, Hook, Script, Visuals, Sound, Packaging, Shorts), and each stage's prompt gets only its own (the `new-short` skill reads the Shorts one). A packaging lesson changes the next thumbnail, and a visual lesson changes the next scene plan.
- **Before upload:** `npm run feed` shows the thumbnails among real competitors' at phone and desktop size.

With a few dozen views a video, differences between our own videos are mostly chance. Until views grow, competitor hits and the A/B tests are the stronger evidence, and every lesson says whether it's measured or a hypothesis.

### Finding your way, and fixing at the source

- **Status:** `npm run status` says where each video is, what's next and who does it, and what it has cost. Every stage run is logged with its Claude and ElevenLabs spend (`runs.jsonl`).
- **Skills:** the how-to for the common jobs lives in `.claude/skills/` (`new-video`, `video-status`, `fix-video`, `add-clip`, `publish`, `channel-review`), where Claude Code reads it when doing the work. This guide keeps the why.
- **Fix log:** every fix made by hand gets one line in `media/<video>/fixes.md`, naming the stage that should have caught it. Both reviews read these logs. A fix that comes back is a pipeline bug: it becomes a prompt or code change, so the review loop doesn't just get faster at patching the same problems.
- **Disk space:** every version is kept while a video is being made, so a bad change can be undone. Once it's on YouTube the old cuts are only history, and a render is close to a gigabyte, so `npm run tidy -- --go` moves their video and audio to the Trash and keeps their text (scripts, scene plans, timing), the final render and what it was made from.
- **Tests:** `npm test` checks the timing code that broke quietly before (the flash after clips, tags landing on the wrong word, cuts), and `npm run test:render` compares 20 seconds of a real render frame by frame with a saved reference after any change to how things are drawn.
- **The review-and-fix loop:** a saved workflow runs one round per full render. The reviewer lists every fix and what it needs, a fixer applies the ones that need nothing from the owner, and an independent check confirms each one landed. What needs credits, ears, downloads or a decision comes back to the owner, so the loop never spends money or makes a call that's theirs.
- **One place to work:** a whole video can be made from Claude Code. `npm run show` prints the pitch, claims or script, a script can be edited in a file and put back as a new draft, `npm run hear` and `npm run watch` start the listening and watching, and the long stages run in the background with a notification when the owner is needed. The checkpoints stay the owner's: `npm run go` and `npm run approve` exist, but only the owner types them (with `!`), the same rule as in Notion. The upload and the comment replies stay in YouTube Studio by choice.
- **Commit check:** the repo is public, so a pre-commit hook (`npm run guard`) stops keys, private words and the channel's own analytics figures before they're committed.

**Never automate:** topic choice, fact-checking, the final script, the final review, or generate-and-publish without a human watching.

## Weekly Schedule and First 10 Videos

After the one-time Remotion build, one long video a week takes about 4 to 6 hours, almost all of it research, script and voice.

| Day | Task | Time |
| --- | --- | --- |
| Mon | Pick topic; fact-check the research brief | 1.5 hr |
| Tue | Rewrite and approve script (checkpoint 1) | 1.5 hr |
| Wed | Pipeline generates ElevenLabs voiceover, fetches stock and renders; quick listen | 0.5 to 1 hr |
| Sat | Watch render, swap bad clips, re-render (checkpoint 2) | 0.5 to 1 hr |
| Sun | Title, thumbnail, upload and schedule | 0.5 to 1 hr |

**First 10 videos:**

- [ ] 1\. What Happens to a Town When Walmart Leaves
- [ ] 2\. How a Single Amazon Warehouse Reshapes a City
- [ ] 3\. Why Every Highway Exit Has the Same 4 Restaurants
- [ ] 4\. The Economics of a Single Vending Machine
- [ ] 5\. Why Movie Theater Popcorn Costs $9
- [ ] 6\. What Happens When a Small Town Hospital Closes
- [ ] 7\. Why Dollar General Opens Stores 5 Miles Apart
- [ ] 8\. The Secret World of Shipping Containers
- [ ] 9\. What Actually Happens When You Tap Your Card
- [ ] 10\. What Happens to a City When Its Mall Dies

Backup ideas: how one Tesla Gigafactory changed rural Texas housing, what a Chick-fil-A does to the restaurants next to it, how one NFL stadium affects its city, the economics of a single gas station.

## Budget and Revenue Model

With no AI video, per-video production cost is close to zero, so the whole 90-day test costs about $70 to $150, mostly ElevenLabs.

**Monthly budget:**

| Item | USD/mo |
| --- | --- |
| Stock (Pexels, Pixabay), Earth Studio, Remotion, music, Canva | 0 |
| Voice: ElevenLabs (paid tier for commercial use) | About 22 (verify) |
| Paid stock library (optional) | 0, or verify current price |
| n8n (self-hosted) or Airtable free tier | 0 |
| **Total** | **\~22 to 50** |

No mic needed since narration is ElevenLabs. Breakeven once monetized is a few thousand views a month.

**Revenue at different view levels (approximate RPM ranges, US-heavy audience):**

| Monthly views | At $6 RPM | At $10 RPM | At $15 RPM |
| --- | --- | --- | --- |
| 10,000 | $60 | $100 | $150 |
| 50,000 | $300 | $500 | $750 |
| 250,000 | $1,500 | $2,500 | $3,750 |
| 1,000,000 | $6,000 | $10,000 | $15,000 |

RPMs are third-party estimates, not guarantees. Ad revenue starts only after joining the Partner Program (1,000 subscribers and 4,000 watch hours).

## Growth, Scaling and Monetization

Scale one channel deep before going wide; a second channel only when the audience is genuinely different.

**Phases:**

| Phase | Timing | Channels | Goal |
| --- | --- | --- | --- |
| Test | Months 1 to 3 | 1 | 12 videos, find what works |
| Build | Months 3 to 6 | 1 | Hit Partner Program threshold |
| Scale | Months 6 to 12 | 1 | 2 to 3 uploads a week, Shorts, first dubbed languages, first freelance hire |
| Expand | Year 2 | 2 to 3 | Second brand for a distinct audience (e.g. tech under the hood) on the proven pipeline |

**Scaling levers inside one channel:**

- Upload frequency: 1 a week, then 2 to 3 once the pipeline is smooth
- Shorts: 2 to 5 per long video to feed discovery
- Multi-language audio tracks with AI dubbing (Spanish, Portuguese, Hindi) instead of new channels
- Recurring series ("Economics of..." every Tuesday) to build habit
- A freelance editor or researcher so you direct instead of doing everything

**Monetization stack, in order:**

1. YouTube Partner Program ad revenue
2. Sponsors (finance apps, budgeting tools, newsletters), realistic from about 10K subscribers
3. Affiliate links for books, tools and apps mentioned in videos
4. A weekly "hidden economics" newsletter, an audience you own
5. Later: second channel, courses or a micro-SaaS spun out of the pipeline

**Multi-channel setup when the time comes:** Brand Accounts under one Google account, one AdSense account for all channels, separate tool workspaces so each brand keeps its own style and voice. Never run near-identical channels to multiply uploads; linked channels can be terminated together.

## Metrics, Decision Rules and Guardrails

Judge the test after 12 videos against three numbers, and fix packaging before changing the niche.

| Metric | Target | Where |
| --- | --- | --- |
| Click-through rate | 5%+ | YouTube Studio |
| Average view duration | 40%+ of video length | YouTube Studio |
| Views per video | Rising trend over 12 uploads | YouTube Studio |

**Decision rules:**

- After 12 videos, double down on the 2 to 3 best-performing sub-formats
- If views stay under about 1,000 per video, change titles and thumbnails before changing the niche
- No second channel until this one is monetized
- Add paid tools or AI video only when a specific gap appears, not before

**Guardrails:**

- Every video genuinely researched and distinct; no templated mass production
- Cite sources in every description
- Turn on YouTube's "altered or synthetic" disclosure when AI visuals could be mistaken for real footage
- No AI-generated fake brand imagery; real press assets for logos, storefronts and people
- Respect image rights: press kits, Wikimedia Commons, Earth Studio within Google's attribution rules
- Keep it a weekend project; consistency beats volume

## Alternatives Considered

Kept for future reference; none are in the current plan.

**Visual approaches:**

| Option | Cost (USD/mo) | Output | Why not now | Revisit when |
| --- | --- | --- | --- | --- |
| Full AI animation with a mascot (Higgsfield) | \~100 to 130 (Ultra, 3,000 credits) | \~7 videos/mo | Highest cost; \~1,400 credits per fully animated 12-min video | Channel earns and you want a stronger branded look |
| Hybrid: AI stills + Remotion motion + \~10 AI hero clips | \~50 to 80 (Plus, 1,200 credits) | \~3 videos/mo | Costs more than stock for a modest visual gain | Stock can't cover key scenes |
| Stock + motion graphics (chosen) | \~0 to 30 | Unlimited | Chosen |  |

**Higgsfield notes (if AI is added later):** Kling 3.0 about 8 credits per 5s at 1080p; Nano Banana Pro about 2 credits per image; Plus $47/mo (annual, 1,200 credits), Ultra $99/mo (annual, 3,000 credits); credits expire each cycle and re-rolls cost credits. Useful tools: Soul ID (trains a consistent mascot from 20+ reference images; set up before episode 1), Popcorn (4 to 8 frame storyboards before spending video credits), VibeVoice and Seed Audio (built-in narration and voice cloning, could replace ElevenLabs), Seed Speech (30+ languages for dubbing), Supercomputer Scheduled Tasks (scheduled posting; only after human review). Source: [Higgsfield faceless channel guide](https://higgsfield.ai/blog/start-faceless-channel-with-ai).

**Grok Imagine:** 720p video with sound, generated in under a minute; API about $0.05 per second; SuperGrok Lite $10/mo. Good for cheap bulk b-roll via API, weaker for hero shots.

**Render tools:** Creatomate (no-code JSON-to-video API, pay per render) as a faster-to-set-up alternative to Remotion.

**Niches:**

| Niche | Why not chosen |
| --- | --- |
| Baby/toddler songs and cartoons (Made for Kids) | RPM \~$0.33 to $3; comments and personalized ads disabled; YouTube Kids limits AI content; advocacy pressure for bans |
| Kids bedtime stories | Same Made for Kids problems |
| History and mythology docudramas | Good backup: \~$4 to $10 RPM, low competition, strong fit for AI visuals |
| Sleep history (1 to 6 hr) | Good backup: huge watch hours |
| Scary stories, true crime | Crowded; true crime needs care with real victims |
| Personal finance | Highest RPM but needs credibility |
| Tech under the hood | Strong personal edge; planned as an occasional episode and possible second channel |
| Reddit story narration, AI music loops, movie recaps | Policy or copyright risk |

**Automation styles reviewed:**

- Fully automated n8n + Airtable "Top 10" pipelines with daily auto-upload (Automation Tribe style): plumbing borrowed (control panel, scene JSON, render by API), strategy rejected (templated, no human input, high demonetization risk)
- "Lazy" faceless methods: outsourcing to freelancers is legitimate and the best future path to hands-off; compilations and AI slideshows with TTS are not

**Side hustles noted:** AI UGC ad creative for brands (legal only as labeled presenter/demo ads, never fake testimonials; FTC penalties up to $51,744 per violation), AI automation for small businesses, micro-SaaS, AI training/evaluation gigs.
