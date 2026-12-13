Last updated 2026-12-12 by the channel review, from the 2026-12-12 snapshot: six videos, four retention curves. New: lesson 26 (pay something off between the question and 2:00); lesson 8 retired into `map-details.md`; the "Which … First?" series idea dropped; lessons 1, 2, 4, 7, 14, 15, 17, 21, 22, 24 and 25 updated, and the evidence under 6, 10 and 23. The previous version (with the 2026-12-10 hand edits) is `earlier/lessons-2026-12-12.md`; the last channel review's before that is `earlier/lessons-2026-12-08.md`. The channel review rewrites this file before each new video.

These lessons guide; they aren't a checklist. A video can break one when its story has a good reason, and the review judges whether it paid off. Only the accuracy lessons (nothing said or shown that the brief doesn't hold, labels true of their year) are firm.

Each lesson is marked **measured** (seen in YouTube's numbers for our own videos) or **hypothesis** (a guess from a review, the fix log or the competitor watch, not yet tested on our own numbers). Each curve so far rests on a few dozen viewers at most, so one person moves it by several points: "measured" means "seen in the numbers", not "proven", and most differences between our videos are still chance. A lesson keeps its number across versions, and a retired number isn't reused.

Retired numbers:
- 2026-12-03: (12) into (8), (13) into (7), (16) into (4), (20) into (11), and (18) and (19) into (15).
- 2026-12-07: (3) into (23), (11) into (4), and (9), which is now in `script.md`.
- 2026-12-08: (5) into (4).
- 2026-12-12: (8), which is now in `map-details.md` (name both sides of the line, with what each gets).

Each stage reads only its own sections (`src/lessons.mjs`):
- Topic: ideas, the pitch and the brief;
- Research: the pitch material and the brief;
- Hook: the pitch, the hook options and their critic, the brief, the script, the scenes and the beats;
- Script: the brief, the script and the scenes;
- Visuals: the pitch material, the brief, the scenes and their details, maps, photo sets, graphics and beats;
- Sound: clips and music;
- Packaging: the pitch, the hook critic, the package and Shorts.

Footage picks read no lessons, so a rule they must follow also needs `src/prompts/footage.md` or `src/footage.mjs`. "Evidence so far" and "To check at the next review" are for the reviewer only.

## Evidence so far

As of the 2026-12-12 snapshot: six videos, four retention curves (Walmart, the data center video, Chicago, the mall). Amazon has never had enough viewers for a curve. Buc-ee's went up on 2026-12-11 and its numbers aren't in yet. Exact figures stay in `media/channel/performance/`, out of git, since this repo is public.

- **The opening holds; then a fifth to nearly half leave between about 0:10 and 0:30.** **Measured, on all four curves.**
  - At most about one viewer in ten had left by 0:10 in any of them, over four different openings: a store photo, a tally map, a ratings map and a before-and-after wipe.
  - In all four, the 0:10–0:30 stretch carried supporting facts and new names, and its pictures were weaker than the opening: another state's Walmart, look-alike farmland, a white news page and a ratings ladder, a blank wall, a line chart and an empty parking lot.
  - The mall asked its question at about 0:22, earlier than the other three (about 0:28), and lost as much, on both sides of the question.
  - Three explanations are still open: facts before the question (2, 23), weaker second pictures (1), or the narrator's voice, which is the same in every video. Buc-ee's, the first video to ask its question in the second sentence, is the next test.
- **Most of the loss is over by 2:00.** **Measured, on all four.** By 2:00 the four kept between about a quarter and a half of their viewers. After that, the three later videos lost only a few more. Walmart, which left its town for long side cases, kept losing to the end (6).
- **Where viewers come from changes the curve.** **Measured, on a few people; the reading is a hypothesis.**
  - Since the last review, the data center video got a second wave of viewers, mostly from suggested videos. Nearly all of them stayed past 2:00 and most watched to the end, far beyond any other group we've had. It now has the best 0:30, 1:00 and average view share of the six, roughly twice the others' average share. It could be people who came for the topic, or a few plays by people who know the channel; until that's known, don't lean on it.
  - Which videos suggested it isn't measured. The competitor hits are full of AI and data-center stories at the same time.
  - Chicago's later wave came from home feeds, around the day the mall launched, and watched well under a minute on average (inferred from minutes watched), which pulled its average down.
  - So a curve reflects its traffic as well as its video. YouTube can't split a curve by source, but it can give minutes watched per source, which the report should show.
  - This is the second time a handful of long views has moved the data center video's average a lot.
- **Reach: most launches burst for a day; the mall kept going.** **Measured.** Walmart, Amazon, the data center and Chicago got most of their impressions on launch day. The mall kept getting home-feed impressions through its first three days, clicking best on the third, and after four days it's the most-viewed of the six, almost all from home feeds.
- **Launch-day click rates.** **Measured.**
  - The two single-card launches (Walmart, the mall) clicked about two and a half times as often on launch day as the three split launches taken together. Pooled, that looks like more than chance, but it rests mostly on Chicago: leave it out and the gap is within chance, and over the first three days the data center's split launch clicked about as well as the two singles.
  - Chicago, the widest launch, clicked among the lowest. YouTube notes that a wide home-feed launch naturally clicks lower.
  - Both single launches were retail stories and all three split launches town or city money, so the card, the launch and the topic all moved together.
  - Three of the five launch days sit below the 2–10% band where YouTube says half of all channels fall; Walmart's and the mall's sit at its bottom.
- **Clips with an argument lost nobody; a roll call did.** **Measured, on a few people each.** The data center's second wave sat through all its clips. Silence (Chicago's silent chapter, the mall's silent takeaway) lost nobody among the few who reached it.
- **Comments and likes.** Still one viewer comment in six videos (Chicago). The first likes came on the mall and Buc-ee's. **Measured.**
- **Competitor watch, 2026-12-12.** Public numbers, so they speak to topic and packaging only.
  - AI-bubble and data-center stories dominate the hits, on big and mid-sized channels alike.
  - The biggest small-channel risers are still business mechanics: how a business makes money when it looks like it shouldn't (all-inclusive resorts, SpaceX), and why a chain failed (an Indian buffet chain). Buffets show up twice, with Modern MBA's.
  - The Invisible Map keeps hitting with a state or city plus an extreme ("America's newest mega city", "the opposite of every U.S. state"), over an aerial with the region outlined and one word.
  - A small channel hit with a city council fight titled by its state, not its city, plus a big number.
  - Titles: only three of the 28 hits end in a question mark, while all six of ours do.
  - Thumbnails: one object or one contrast, one to four words, often a company logo. Many small risers use illustrated art; our real-pictures rule doesn't.
  - The "Which American City Goes Broke First?" original has stalled, and our echo of its title drew few clicks.

## Topic

**(22) Pick a subject the viewer already knows by name, ideally one already in their feed, and tell it through one real case.**

- The main subject is a famous brand or product, a big city, a national institution, or a national story already in the feed (AI and data centers, dead malls, cities going broke). The proof is one real case: a store, a product, a deal, a court case, a document or a place. When the case is a small town, the town is the proof inside the story, not the hook.
- Vary the lane. Five of the six videos are about a town's or city's money; the sixth (Buc-ee's) is a company's legal fights. City money stays open, but an idea there needs a clearly stronger case than one in a lane the channel hasn't tried. *Owner's call, 2026-12-10.*
- Business mechanics (how a famous company or product makes its money, or why a famous chain failed, shown through one real store, product or filing) is still the lane with the biggest small-channel risers, and it's untested here. Test it with our visual method (the store with its logo, its filings, real places from above), so the result speaks to the topic, not a new look.
- A famous name isn't enough on its own: the picture has to carry it too (21).
- No "Which … First?" series: Chicago's suggested views stopped growing after its first days, and the original it echoed has stalled.

*Hypothesis (2026-12-03; evidence added 2026-12-07, 2026-12-08 and 2026-12-12):* the competitor hits and risers. On our own numbers, weakly: the two retail stories (Walmart, the mall) clicked best at launch and the mall kept its home-feed reach past day 3; the data center video, on a story the hits keep returning to, drew a second wave of long watching from suggested videos, though who they were isn't known; the two city-budget stories (Amazon, Chicago) clicked lowest. Topic, card and launch moved together in every video, so none of this separates them.

## Research

**(14) Name the real people, and find their recordings.**

When the narration turns on what an official, executive, resident or researcher did or said, the brief:
- names them, with their role and a source for their photo;
- links any official recording of the meeting, hearing or statement, for side cases too;
- marks the moment in it where they say something that matters (an argument, a promise, a refusal), not only the vote.

In a company story, they're its executives, lawyers and rivals, and their recordings are hearings, earnings calls and official statements.

*Hypothesis (2026-12-02; evidence added 2026-12-07 and 2026-12-08):* the data center video lost viewers around a roll-call clip; Chicago's argument clips lost nobody (15).

**(17) Nothing is said or shown that the brief doesn't hold.**

- Every number, cause, comparison and conversion in the script is in the brief, with its source. The script adds no colour of its own: no invented reason, no "about the size of" comparison, no rule stated more broadly than its source, no role (buyer, owner, tenant) the source doesn't give.
- Read the primary document, not a summary of it: the court order, not a case-law site's digest; the filing, not the article about it.
- When a fact is corrected or added, the brief gets it, with its source; otherwise every later check flags it again.

*Hypothesis (2026-12-02; evidence added 2026-12-07, 2026-12-08 and 2026-12-12), from the fix log:*
- the mall script invented a cause, a comparison with wrong math and a wrong Ohio tax rule, and called Amazon the buyer of a building it leases; two were fixed after voicing;
- Buc-ee's research took a ruling's date from a case-law summary (the order came three weeks later), and its draft paraphrased claims no source gave. The script review's truth pass caught both before voicing (2026-12-10).

## Hook

**(1) Open on the story's most eye-catching real picture, readable with the sound off, and keep the next pictures as strong.**

- Frame one is the muted feed preview: a place, a map that's already marked, the place changing, or the store, product or person at the center. Never a web page, document or text card.
- It shows what the first sentence is about, and within seconds the viewer sees what the title and thumbnail promised. There's no fixed device: use the most striking picture this story has.
- The pictures from about 0:10 to 0:30 are as strong as the first: the case's other striking pictures, not a chart, a page, a blank wall or an empty lot.

*Measured (2026-12-08; four curves by 2026-12-12):* at most about one viewer in ten left in the first ten seconds, over four different openings. *Hypothesis (2026-12-12):* in all four, the 0:10–0:30 pictures, where the loss comes, were weaker than the opening (the mall went from its dead mall becoming a warehouse to a blank wall, a line chart and an empty parking lot).

**(2) The stake and the question come first; the facts answer them.**

- The first sentence is short (about 12 to 15 words), says the conflict or the stake, and doesn't open with a date.
- The question the video answers is asked by about 0:10, within the first two or three sentences, before any supporting facts. What follows answers or sharpens it.
- When the opening picture already answers the title (Chicago's map named the city at once), the question asks what the title didn't: why, how, or who pays.
- The turn into the backstory doesn't open on a date either: "It started in secret, in July 2025", not "The story starts in early July 2025".

*Measured (2026-12-08 and 2026-12-12):* all four curves lost the most between about 0:10 and 0:30. Three asked at about 0:28; the mall asked at about 0:22 and lost as much. *Hypothesis:* that asking by 0:10 keeps them. Buc-ee's (2026-12-11) asks at about 0:06 and is the first real test, though it's also the first at the narrator's natural pace.

**(7) No stand-ins in the first minute.**

Every shot in the first minute shows the main case: its place or map, its stores or products, its people or its documents. That rules out stock, and it rules out another branch of the same chain passed off as this one.

*Hypothesis (2026-12-03):* Walmart's biggest drop came over Walmarts from other states. See (7) under Visuals.

**(23) Hold the details until the question is open.**

- Before the question, say the conflict and the stake in plain words. Populations, vote counts, distances, dates, square footage, ratings jargon and tax mechanics wait until after it.
- Usually one new name (a person, a town, an agency) per hook sentence at most. When the story narrows from a national pattern to one small place, the sentence that names the place also says what's at stake there.
- A hook sentence usually carries one fact and lands on its own shot. No fact appears on two cards or tags.
- Use one overhead zoom per place in the hook. After it, show the place's other faces: ground photos, its people, the flyover, the thing that changed.

*Hypothesis (2026-12-07; evidence added 2026-12-08 and 2026-12-12):* all four curves lost the most in the same stretch, and what was said there was a stack of facts and new names: a population and a tax share; a vote count; a finance chief, S&P and "two steps above junk"; a closing year, an online-sales share, then a tax waiver drawn on district lines.

**(26) After the question, pay something off before 2:00.**

- From the question to about 2:00, every curve loses a big further share of its viewers. Don't spend it on a roadmap, a general mechanism, or a timeline that starts before the conflict does.
- Tell it forward from where the conflict begins, not from where the place or company began, and land a first answer by about 1:30: part of the answer, a document line that surprises, or a number that reframes the stake. The title's full answer still waits for the payoff (6).
- A setup promises only what the next line delivers: a "telling detail" has to be telling.

*Measured (2026-12-12):* every curve lost between about a third and a half of its 0:30 viewers by 2:00, and little after. *Hypothesis,* from what played then: Walmart's roadmap ("Before we get to the closures, let's follow one shopping trip") over another city's supermarket and stock; the data center's annexation dates and a press page; Chicago's forecast-year chart; the mall's 1976 opening, a "telling detail" that fell flat, and escalator stock.

## Script

**(6) Stay with the main case, and save the answer for the payoff.**

- The main case (a place, company, product or person) is on screen about 70% of the time, and rarely more than about 2 minutes away. The draft is checked for this.
- A side case gets 45 seconds or less, and it ends on its tie back to the main case.
- A case that another of our videos already told gets a line, not a section.
- A payoff lands near the halfway mark. The title's answer isn't given before the payoff.

*Hypothesis (2026-12-01; evidence added 2026-12-03, 2026-12-07, 2026-12-08 and 2026-12-12):*
- Walmart left its town for 4 to 5 minutes at a time and kept losing viewers to the end, on side cases and study cards. The three later videos lost only a few viewers after 2:00. **Measured direction,** on a handful of people.
- Chicago's first cut answered the title six minutes before its payoff; that part was cut by hand.

**(10) Narration pace and wording.**

These describe the feel; they aren't targets to count against.
- About 145 words a minute, at the narrator's own pace (take B, chosen 2026-12-09; until then the narration was sped up).
- Sentences mostly short to medium, around 14 words, with a short one now and then.
- Spoken hedges are rare.
- New names come no faster than a viewer can hold them, and not three in a row in the hook (23).

*Hypothesis (2026-12-01),* from the comparison with The Invisible Map. Buc-ee's (2026-12-11) is the first video voiced at the natural pace; its curve is the first look.

**(17) Nothing is said or shown that the brief doesn't hold.**

The script adds no number, cause, comparison, conversion or role that the brief doesn't hold with a source, and it follows the primary document over any summary of it. See (17) under Research.

*Hypothesis (2026-12-02; evidence added 2026-12-08 and 2026-12-12):* the mall script's invented details, fixed by hand; Buc-ee's summary date and unsourced paraphrases, caught before voicing.

**(26) After the question, pay something off before 2:00.**

Start the backstory at the conflict, not the founding, and land a first answer by about 1:30. No roadmap ("before we get to…, let's…"), and no setup the next line doesn't pay. See (26) under Hook. *Measured (2026-12-12)* that the losses after 0:30 come before 2:00; *hypothesis* that setup before payoff is why.

## Visuals

**(4) Keep the whole video moving, with no dead screens.**

- **Pace:** something new on screen every 2 to 3 seconds: a cut, a number tag, a label, an outline or a count-up. No picture holds longer than about 8 seconds; a longer stretch becomes several pictures.
- **Tags aren't only numbers.** When a story has few numbers (a lawsuit, a decision, a rivalry), tag its outcomes and turns as they're said, in the narration's exact strength: SUED, DISMISSED, SETTLED, BANNED, STILL ONGOING.
- **Flat screens** (pages, document cards, charts, diagrams and title cards) take at most about 30% of the runtime. Put numbers over the real place instead of on a card.
- **Charts and pages:** a chart shows all its bars from the start, and a line chart draws the real series, never a straight line between two points. A page is clean: no player boxes, chat bubbles, cookie banners, tickers, sidebars, or near-blank captures.
- **No placeholders:** no empty slot for more than about half a second, and no card that only names a section or a place.
- **Pace is craft, not the cure.** What the pictures show and what's said matter more than how often they change.

*Hypothesis (2026-12-01; evidence added 2026-12-03, 2026-12-07, 2026-12-08 and 2026-12-12):*
- Walmart's 16 seconds without a change sat inside its biggest drop, but the 3-second hooks of the data center and Chicago held no better at 0:30 on their first viewers.
- Holds over 12 seconds, section-name cards and two-point charts were fixed by hand in the mall and Buc-ee's.
- Buc-ee's first render planned only 11 tags, so its lawsuit scorecard read as nothing with the sound off; the outcome stamps were added by hand (2026-12-10).

**(7) Show the real case or nothing.**

- **Own pictures first:** when the story has its own pictures (the site's aerial years, its photo set, its documents), plan those. Ask for stock only for an action with no place in it, such as a receipt printing. Never ask for stock of "a mall", "shoppers", "a truck", "a school", "a handshake", "a signing" or "a construction site".
- **A company story's own pictures** are its storefronts, products, signs and logos (a logo needs the owner's yes), its filings and its people, listed by the brief and gathered before scenes are planned.
- **Never another country or region:** no foreign plates, signs, scripts or vehicles, no European streets or malls, no masked crowds in a story that isn't about 2020. Land and climate match the place.
- **Never another branch or rival under a line about a named one:** a Tennessee store under a line about Ohio, or one chain's store under another chain's name, is a stand-in. A branch labelled as itself can stand for the chain.
- **Numbers:** a number about a named project goes on that project's aerial, map or page.
- **Logos and insignia:** a logo is never a full-frame photo. Never show another city's or another agency's insignia.
- **Flyovers:** at most two of the same site.

*Hypothesis (2026-12-01; evidence added 2026-12-03, 2026-12-07, 2026-12-08 and 2026-12-12), from the fix log:* all six videos needed wrong or missing pictures fixed by hand: about a dozen stand-ins in the mall (a Russian mall, a European truck in the takeaway); in Buc-ee's, 28 empty scenes and stock at the payoff (a handshake, a wild moose, a Buc-ee's under a Mickey's line), pinned to the photo library by hand before the render.

**(14) Show the real people the story turns on.**

That's their photo with their name and role, a news clipping with their photo, or them speaking in a meeting clip.

*Hypothesis (2026-12-02).*

**(23) In the hook, use one overhead zoom per place.**

After it, show the place's other faces. See (23) under Hook.

*Hypothesis (2026-12-07):* the data center hook showed the same farmland zoom four times in 30 seconds, during its biggest drop.

**(25) Every label, tag and logo is true of the picture, and never ahead of the narration.**

- **A label names what's in the picture's year.** On a before-and-after, the before side names what stood there (RANDALL PARK MALL), cleared ground reads FORMER … SITE, and the new building's name appears only on a year that shows it.
- **An aerial circles a site only in a year that shows it built.** When the newest aerial predates the building, use a ground photo of it instead.
- **A year on screen is the picture's year.** A building's opening year reads OPENED 1954, never a bare year over today's photo. An archive photo shows its own year.
- **Nothing is named on screen before the narration names it,** above all the twist: no logo, label, tag, or page or print headline ahead of its words.
- **A tag sits on the place it's about,** and never over a circle, outline, pin, label or a page's words. Tags carry quantities and outcomes, never time phrases like "5 DAYS LATER". When a line is cut, its tag goes with it.
- **A side-by-side panel shows the site the narration names,** not another place in the same town.

*Hypothesis (2026-12-08; evidence added 2026-12-12), from the fix log, in five of six videos:* the mall's dead mall and bare ground labelled AMAZON FULFILLMENT CENTER, and Amazon named 40 seconds early; Chicago's 1973 photo shown as today; tags over text or labels in Chicago, the data center and the mall; in Buc-ee's, a circled "Buc-ee's" that was a green field in the aerial's year (as with the data center's site), and a print whose headline gave away the verdict three times before the narration.

## Sound

**(15) Let them speak: lines with stakes, clean and spread out.**

- **What to play:** one to three short clips of the real people, from an official recording. Each carries a line that matters: an argument, a promise, a refusal, or a number said by the person responsible.
- **What not to play:** a motion read out, or a roll call. Show the vote's result on screen instead.
- **Clean edges:**
  - each clip starts in the quiet between words;
  - it runs about 0.8 seconds past the last word, with no whoosh going out;
  - any dropout inside it is cut out;
  - it plays at the narration's loudness.
- **Who's named:** residents are named only by their role.
- **Spacing:** the clips are spread out, one per chapter that has a recording.
- **Music and silence:** the music has no drums or percussion and sits well under the voice (*owner's call, 2026-12-11,* after a listening test; the music stage enforces it). Dropping the music for one part, voice only, has cost nothing measurable.

*Hypothesis (2026-12-02; evidence added 2026-12-07, 2026-12-08 and 2026-12-12):* half of the data center video's first viewers left around its roll-call clip, while its second wave sat through every clip. Nobody left during Chicago's first clip (the mayor making her case), its silent chapter, or the mall's silent takeaway. **Measured direction,** on a few people each.

## Packaging

**(21) A picture they recognize without the words, a few words, one story.**

- **The picture:** it names the subject at a glance at 360 px, even with the words covered: the store with its logo, the company's mascot, the skyline, the dead mall, the product, the person. Or one plain contrast of two such pictures, like two mascots face to face. A doorway, a close-up of a facade, or a grey survey image from straight above doesn't. It's bright and saturated.
- **For a place story,** an aerial with the area outlined and labelled, under one or two words, is a ready option: our aerials already draw the outline.
- **The words:** one headline of two to four words naming the subject, in plain words. Add one callout that says what the headline doesn't, and never repeat the same number. No kicker line. Add a caption only when the number would mislead without it.
- **The title:** it adds the twist about the same subject. Most hits are statements, not questions, and all six of ours have been questions, so let row 1 be a statement when one is as strong. Patterns winning in the watch now: a contradiction with a number ("Bars Have 90% Margins. Most Still Go Broke."), the real reason ("…(It's Not Rockets)"), an extreme about a known place ("America's Newest Mega City"), and a fight with a big number, titled by its state rather than its town.
- **The check:** look at every card in the phone-size mock feed, beside the competitor hits.

*Hypothesis (2026-12-03; evidence added 2026-12-07, 2026-12-08 and 2026-12-12):*
- The two best-clicking launch cards showed something known at a glance (Walmart's storefront candidates, the mall's dead-mall interior with three words). Amazon's grey aerials clicked worst, and Chicago's City Hall doorway among the lowest despite naming the city.
- Buc-ee's is the first face-off card (the beaver sign against the moose logo, a red SUED stamp); Gemini noticed it first in two of three mock feeds. Its launch rate is the next result.
- The competitor hits carry one recognizable object or one contrast, one to four words, often a logo.

**(24) Rank the pairs, make row 1 the card we'd launch alone, and record what went up when.**

- The package ranks its title-and-thumbnail pairs, best first. Row 1 is the one we'd put up alone: the most recognizable picture and the plainest title.
- Whether a video launches with one pair or with Studio's A/B test is the owner's call. The last two launched with one.
- Record which card and title went up, the launch time, and any change after launch, with its time: the mall's headline and Buc-ee's title both changed after launch, which mixes their later click rates.
- Judge a launch by its launch-day click rate against the channel's earlier launches.

*Measured (2026-12-12):* on launch day the two single-card launches clicked about two and a half times as often as the three split launches together, but most of that gap is Chicago's wide launch, and over three days the data center's split launch kept up with them. *Hypothesis:* that one strong card beats a split. The topic (retail against town money) and the weaker split rows explain it as well.

## To check at the next review

- **The 2026-12-13 viral research** (`media/channel/research/2026-12-13-viral/findings.md`): hits against flops on 20 established channels, 25 small-channel breakouts, and what the feed is watching now. Fold what holds into Topic (22), Packaging (21) and the evidence, and mark it as the niche's evidence, not ours.

- **Buc-ee's** (up 2026-12-11):
  - its launch-day click rate (the Pacific Dec 11 reach row) beside the mall's, Walmart's and the split launches'. From Dec 12 the title changed, so read the 7-day rate as the new title's (21, 24);
  - when a curve comes: 0:30 with the question at about 0:06 (2) and the narrator at natural pace (10), the stretch to 2:00 (26), and the lineup's middle (the director's test).
- **The data center's second wave:** which videos suggested it (the report still can't show it), whether it continues, and whether any of the long plays were the owner's.
- **The mall at 7 days (Dec 15):** whether home-feed reach keeps up, and the 7-day grades for its cold open, single launch and silent takeaway.
- **Test & Compare:** Walmart and Amazon about Dec 14, the data center about Dec 16, Chicago about Dec 19, with each row's watch-time share even when inconclusive.
- **Amazon** at 28 days (Dec 28) and the **data center's clips** at 28 days (Dec 30).
- **The narrator:** if Buc-ee's hook doesn't lift 0:30, the voice becomes the leading suspect. A cold-viewer check (three to five people who don't know the channel watch the first 60 seconds) comes first; then a test of the voice or its settings on one video, within the owner's rule of an ElevenLabs narrator.
- **Measurement:** the report should say how many viewers each curve rests on, leave rewatch blips out of its drops, map drops with the cut narration (the mall's drop text quotes a line cut before render), and show minutes watched per traffic source; the review's main-place measure should read the video's main case (it measured a town for Buc-ee's).
