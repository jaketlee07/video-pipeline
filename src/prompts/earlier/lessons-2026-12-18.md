Last updated 2026-12-16 by the channel review, from the 2026-12-16 snapshot: seven public videos, four retention curves (Walmart, the data center video, Chicago, the mall). Changed: 1, 2, 4, 6, 7, 14, 15, 17, 21, 22, 24, 25 and 26. Merged: 23 into 2. Retired: 10 (the style guide and `script.md` already say it). Dropped as contradicted: "no 'Which … First?' series" (22) and "let row 1 be a statement" (21). The previous version is `earlier/lessons-2026-12-16.md`. The channel review rewrites this file before each new video.

These lessons guide; they aren't a checklist. A video can break one when its story has a good reason, and the review judges whether it paid off. Only the accuracy lessons (17 and 25) are firm.

Each lesson is marked:
- **measured:** seen in YouTube's numbers for our own videos;
- **hypothesis:** a guess, from a review, the fix log, the competitor watch or the niche study, not yet tested on our numbers.

Each curve rests on a few dozen viewers, so one person moves it by about three points. "Measured" means "seen in the numbers", not "proven", and most differences between our videos are still chance. A lesson keeps its number across versions, and a retired number isn't reused.

Retired numbers:
- 2026-12-03: (12) into (8), (13) into (7), (16) into (4), (20) into (11), and (18) and (19) into (15).
- 2026-12-07: (3) into (23), (11) into (4), and (9), which is now in `script.md`.
- 2026-12-08: (5) into (4).
- 2026-12-12: (8), which is now in `map-details.md`.
- 2026-12-16: (23) into (2), and (10), which is in the style guide's Voice section and `script.md`.

Each stage reads only its own sections (`src/lessons.mjs`):
- Topic: ideas, the pitch and the brief;
- Research: the pitch material and the brief;
- Hook: the pitch, the hook options and their critic, the brief, the script, the scenes and the beats;
- Script: the brief, the script and the scenes;
- Visuals: the pitch material, the brief, the scenes and their details, maps, photo sets, graphics and beats;
- Sound: clips and music;
- Packaging: the pitch, the hook critic, and the package;
- Shorts: the new-short skill, before each Short's script. Lessons from Shorts go only there, and lessons from full videos don't.

Footage picks read no lessons, so a rule they must follow also needs `src/prompts/footage.md` or `src/footage.mjs`. "Evidence so far" and "To check at the next review" are for the reviewer only.

## Evidence so far

As of the 2026-12-16 snapshot. Amazon and Buc-ee's have too few viewers for a curve, and Six Flags (up 2026-12-15) has no numbers yet. Exact figures stay in `media/channel/performance/`, out of git, since this repo is public.

- **A view isn't a viewer.** YouTube counts a view the moment a video starts to play, and works out average view time only from people who stayed past the first seconds ([its help page](https://support.google.com/youtube/answer/12220281)). On the mall and Buc-ee's, most views never got that far. **Measured.**
  - So compare engaged views, minutes watched, launch-day clicks and curves, never views.
  - This corrects the 2026-12-12 review: the mall has the most views, but the data center video and Chicago have the most watch time.
  - Buc-ee's long average view rests on a handful of people.
- **The opening holds, then a fifth to half leave by 0:30.** **Measured, on all four curves.**
  - At most about one viewer in ten had left by 0:10, over four different openings. From 0:10 to 0:30 every curve falls fastest.
  - The mall asked its question earliest of the four (0:22) and lost the most, much of it after the question, as the story turned to a tax waiver.
  - Still open: facts and names piling up (2), weaker second pictures (1), or the narrator's voice, which is the same in every video.
- **Over a third of those left at 0:30 are gone by 2:00; after that the loss slows.** **Measured, on all four.** It doesn't stop: between a third and nearly all of those left at 2:00 leave by the end, spread over many minutes. Chicago's steepest later loss came in its pension-law explainer, with a court, a governor, an actuary's estimate and several dollar figures in about a minute.
- **Suggested videos bring people who stay, and they come late.** **Measured, on a few dozen people.** The data center video and Chicago each got a second wave from suggested videos a week or so after launch, with longer viewing and better click rates than at launch. Both are stories already in the feed (AI and data centers, cities going broke). We can't see which videos suggested them.
- **Three cards showing a place people shop clicked best on launch day.** **Measured; the reading is a hypothesis.**
  - Walmart, the mall and Buc-ee's clicked about two and a half times as often on launch day as Amazon, the data center video and Chicago.
  - A famous name alone isn't the reason: Amazon's title had one, over a grey aerial, and it clicked worst.
  - That looks like more than chance only with Chicago's unusually wide launch counted. Over each video's whole life, the two groups click about the same.
  - The first three launched with one card and the other three with a split test, so topic, card and launch style still can't be told apart.
- **What hasn't explained the curves:** pace, the kind of opening picture, length, or the share of flat screens. The data center video was flatter than the mall and held better.
- **Clips with an argument lost nobody; a roll call did.** Parts without music lost almost nobody. **Measured, on a few people each.**
- **Comments:** one from a viewer in seven videos. **Measured.**
- **Competitor watch, 2026-12-16** (public numbers, so topic and packaging only). AI and its bubble still fill over a third of the hits. New ones: layoffs, Bitcoin's fall, and the world's smallest city with a subway.
- **Niche study, 2026-12-13** (`media/channel/research/2026-12-13-viral/findings.md`: about 1,800 videos on 20 established channels, and 25 small-channel breakouts). It's the niche's evidence, not ours.
  - One channel's hits and flops share a style and a title formula; the subject is what differs.
  - Most small-channel breakouts look bought with ads, including the all-inclusive resorts video that earlier lessons leaned on.

## Topic

**(22) Pick the subject for its pull, then find our one real case inside it.**

- The subject is something many people already feel or are watching: a famous brand or product (most of all one in trouble), a big city, or a national story already in the feed. The proof is one real case: a store, a product, a deal, a court case, a document or a place. A small town is the proof inside the story, not the hook.
- The best bet carries both things our numbers hint at: a famous name shown as something people know by sight (its store, its sign, its mascot), which clicked on launch day, and a story people are already watching, which YouTube kept suggesting later.
- Tell a current story through what's hidden, who loses or what it costs the viewer, not through its plumbing.
- Vary the lane. Five of our videos follow a town's or city's money, and the latest three follow a company in court or in debt. How a famous company or product makes its money, shown through its own filings and its real stores or products, is still untested here. *Owner's call to vary, 2026-12-10.*
- A famous name isn't enough: the case needs enough pictures of its own to carry the video (7, 21).

*Hypothesis (2026-12-03; updated 2026-12-16).* On our numbers, weakly: the three familiar stores clicked best on launch day (Amazon, as famous but shown from above, clicked worst), and the two stories already in the feed got the late suggested traffic and the most watch time. In the niche study, the same formula hit on one subject and flopped on another, and the AI story flopped when told as infrastructure.

## Research

**(17) Read the primary document itself before the script, and say nothing it doesn't hold.**

- Every number, cause, comparison and conversion in the script is in the brief, with its source. The script adds no invented reason, no "about the size of", no rule stated more broadly than its source, and no role (buyer, owner, tenant) the source doesn't give.
- For a lawsuit, read the complaint and the orders. For a company, read the filing and the call transcript. A news story, a law firm's article or a case summary only points to them.
- Check who each fact is about: two filings can describe the same broker, store or deal in different words.
- When a fact is corrected or added, the brief gets it, with its source; otherwise every later check flags it again.

*Hypothesis (2026-12-02; updated 2026-12-16), from the fix logs of the last four videos:*
- the mall script invented a cause and called a tenant the buyer;
- Buc-ee's took a ruling's date from a case-law summary;
- Six Flags' own filings contradicted four lines of its draft;
- the latest video, about a lawsuit, took two lines from news and a law firm's article that the complaint didn't support, and both were re-voiced after the render.

**(14) Name the real people, and find their recordings.**

When the narration turns on what an official, executive, resident or researcher did or said, the brief:
- names them, with their role and a source for their photo, or says that none was found;
- links any official recording: a meeting, a hearing, an earnings call. A sound-only call counts;
- marks the moment in it where they say something that matters (an argument, a promise, a refusal), not only the vote.

*Hypothesis (2026-12-02; updated 2026-12-16):* the data center video lost viewers around a roll-call clip, while Chicago's argument clip lost nobody (15). Six Flags carries the first sound-only clip, and it isn't measured yet.

## Hook

**(1) Open on the story's most eye-catching real picture, and keep the next ones as strong.**

- Frame one is the muted feed preview: a place, a map that's already marked, the place changing, or the store, product or person at the center. It's never a web page, document or text card. Feed previews start far more plays than clicks do, so it has to say what the video is about with the sound off.
- It shows what the first sentence is about, and within seconds the viewer sees what the title and thumbnail promised. There's no fixed device.
- The pictures from about 0:10 to 0:30 are as strong as the first: the case's other striking pictures, not a chart, a page, a blank wall or an empty lot.
- Every picture in the first minute is the main case itself, never stock or another branch, and each place gets one overhead zoom.

*Measured (2026-12-08; four curves by 2026-12-16):* at most about one viewer in ten left in the first ten seconds, over four different openings. *Hypothesis (2026-12-12)* that the weaker second pictures cost viewers: in all four, the 0:10–0:30 pictures were weaker than the opening (the mall went from a dead mall turning into a warehouse to a blank wall, a line chart and a parking lot).

**(2) The stake and the question come first; the facts answer them.**

- The first sentence is short (about 12 to 15 words), says the conflict or the stake, and doesn't open with a date. A few words of scene the viewer has lived can come first when they lead straight to the stake.
- The question the video answers comes within the first two or three sentences, by about 0:10. When the opening picture already answers the title, the question asks what the title didn't: why, how, or who pays.
- Until then, hold the details: populations, vote counts, distances, dates, ratings jargon and tax mechanics. After it, usually one new name and one fact per sentence, and no fact on two cards or tags.
- What follows the question stays on the question. Don't turn to a side issue, a mechanism or a new place in the next breath.

*Measured (2026-12-08, updated 2026-12-16):* all four curves fell fastest between about 0:10 and 0:30, over a stack of facts and new names. Three asked at about 0:28; the mall asked at 0:22 and lost the most. So an earlier question alone isn't enough. *Hypothesis* that a question by 0:10, with the details held back, keeps more people: Buc-ee's and the latest video ask at about 0:06 and Six Flags at about 0:16, and none of them has a curve yet.

**(26) After the question, land a first answer by about 1:30.**

- Tell it forward from where the conflict begins, not from where the place or company began.
- The first answer can be part of the answer, a document line that surprises, or a number that reframes the stake. The title's full answer waits for the payoff (6).
- No roadmap ("before we get to…, let's…"), no general mechanism before anything has paid off, and no setup the next line doesn't pay: a "telling detail" has to be telling.

*Measured (2026-12-12, updated 2026-12-16):* between about a quarter and a half of the viewers left at 0:30 were gone by 2:00, on every curve. *Hypothesis* that setup before payoff is why: what played then was a roadmap over another city's supermarket (Walmart), annexation dates (the data center), a forecast chart (Chicago) and a 1976 opening (the mall). The three newest videos land their first answer at about 1:45 to 2:00, later than this asks.

## Script

**(6) Stay with the main case, and save the answer for the payoff.**

- The main case (a place, company, product or person) is on screen about 70% of the time, and rarely more than about 2 minutes away. The draft is checked for this.
- A side case gets 45 seconds or less, and ends on its tie back to the main case. A case another of our videos already told gets a line, not a section.
- A payoff lands near the halfway mark, and the title's answer isn't given before it. The line after the payoff opens the next question, so the answer doesn't sound like the end.
- An explainer brings in its names and figures one at a time: two or three in a minute, not six.

*Measured direction (2026-12-01; updated 2026-12-16), on a few people each:* Walmart left its town for 4 to 5 minutes at a time and kept losing viewers to the end. Chicago's steepest later loss came in its densest explainer, and the mall lost a few just after its answer landed. *Hypothesis* on the causes.

**(17) Say nothing the brief doesn't hold.**

The script adds no number, cause, comparison, conversion or role the brief doesn't hold with a source, and it follows the primary document over any summary of it. An allegation stays one ("the agency says") every time it's said. *Hypothesis (2026-12-02; updated 2026-12-16):* see (17) under Research for the evidence.

## Visuals

**(4) Keep the video moving, on real things.**

- **Pace:** something new on screen every 2 to 3 seconds: a cut, a number tag, a label, an outline or a count-up. A picture that would hold longer than about 8 seconds becomes several.
- **Flat screens** (pages, document cards, charts, diagrams and title cards) take about a third of the runtime or less. A company or court story drifts to paper, so plan its stores, products, places and people first, and put numbers and key lines over them.
- **Diagrams:** one that comes back shows something new each time. The same boxes and arrows again read as a repeat.
- **No empty graphics:** a chart, diagram or number scene without its data or its picture becomes a picture of the case while it's still a plan.
- **Pages:** a filing opens on the page and line being read, never its cover or the lawyers' contact details. The marked line fits the frame and reads on a phone. No cookie banners, player boxes, ads or near-blank captures.
- **Tags aren't only numbers.** When a story has few, tag its outcomes as they're said, in the narration's exact strength: SUED, DISMISSED, SETTLED.

*Hypothesis (2026-12-01; updated 2026-12-16), from the fix log and the review's measurements.* Our numbers don't show that pace or flat screens decide who stays.
- About a third of the mall, Chicago and Buc-ee's was flat, against about half of Six Flags and over two thirds of the latest video, whose one diagram came back about twenty times.
- Scenes planned with no data or no picture were fixed by hand in all of the last five videos.
- Filings opened on their cover or the lawyers' details in two review rounds of the latest video.

**(7) Show the real case or nothing.**

- **Own pictures first:** the case's storefronts, products, signs, aerials, photo sets, documents and people, listed by the brief and gathered before scenes are planned. A logo needs the owner's yes, and is never a full-frame photo.
- **Name pictures so they can be found.** The footage search reads a photo's title, not what's in it or what it's filed under. For an event, a year or a person the narration names, the brief gives the photo's own file name or category, and lists anything the video must never show.
- **Right event, right year:** a named show, crash or opening gets a picture of that one, or a picture that names no other. A similar photo from another year or city is a stand-in.
- **Never another place, branch or rival under a line about a named one.** Land, signs and climate match. A branch labelled as itself can stand for the chain.
- **Stock** only for an action with no place in it, such as a receipt printing. Never ask for "a mall", "shoppers", "a school", "a handshake", "a signing", "a microphone" or "a construction site".
- **Flyovers:** at most two of the same site.

*Hypothesis (2026-12-01; updated 2026-12-16), from the fix log:* every video so far needed wrong or missing pictures fixed by hand, though the plan review now catches most before the render. The newest kinds are a water park in India under a Georgia park's line, a ride the direction said never to show (its photos' titles didn't name it), and a concert photo from the wrong year and country.

**(14) Show the real people the story turns on.** That's their photo with their name and role, a news clipping with their photo, or them speaking. With no photo, quote them on a card that names them, never over a stranger or a stock microphone. *Hypothesis (2026-12-02; updated 2026-12-16).*

**(25) On screen, nothing is untrue of the picture, ahead of the narration, or stronger than it.**

- **Strength:** a tag, key line, chart title or diagram label claims no more than the narration. An allegation keeps its source ("FTC SAYS"), a forecast reads as projected, an estimate keeps its "about", and a card credits the person or agency that said it.
- **Aerials:** circle a site, or show it built, open or closed, only in a year that shows it. When the newest aerial is older than the event, use a ground photo instead.
- **Labels and years:** a label names what's in the picture's year (RANDALL PARK MALL, then FORMER … SITE). A year on screen is the picture's year; a building's opening year reads OPENED 1954.
- **Order:** nothing is named on screen before the narration names it, above all the twist. Page and print headlines count.
- **Placement:** a tag sits on what it's about, and never covers a face, a sign, a pin, a label or a page's words. One label a shot, and no time phrases ("5 DAYS LATER"). When a line is cut, its tag goes with it.

*Hypothesis (2026-12-08; updated 2026-12-16), from the fix log, in every video that has one (six):*
- the dead mall labelled as the warehouse that replaced it;
- a circled store that was still a field, and a stadium shown under construction for a show held there;
- in the latest video, about a dozen key lines, tags and diagrams that stated an allegation as fact or went further than the narration.

## Sound

**(15) Let them speak: lines with stakes, clean and spread out.**

- **What to play:** one to three short clips of the real people, from an official recording. Each carries a line that matters: an argument, a promise, a refusal, or a number said by the person responsible. A sound-only call can run over a picture that moves.
- **What not to play:** a motion read out, or a roll call. Show the vote's result on screen instead.
- **Clean edges:** each clip starts in the quiet between words and runs about 0.8 seconds past the last word, with no whoosh going out. Any dropout is cut out, and it plays at the narration's loudness. A caption never joins two sentences where the clip was cut.
- **Who's named:** residents are named only by their role.
- **Spacing:** one clip per chapter that has a recording.
- **Music and silence:** no drums or percussion, and well under the voice (*owner's call, 2026-12-11,* after a listening test; the music stage enforces it). A part with no music has cost almost nobody.

*Measured direction (2026-12-02; updated 2026-12-16), on a few people each:* the data center video's first viewers left around its roll-call clip. Nobody left during Chicago's argument clip or the mall's silent takeaway, and only one during Chicago's silent chapter.

## Packaging

**(21) The brand big, one picture, very few words.**

- **The picture:** it says the subject at a glance at 360 px, even with the words covered: the store with its sign, the mascot, the product, the skyline, the person, or one plain contrast of two. A doorway, a close-up of a facade or a grey survey image from straight above doesn't. An aerial with the area outlined and labelled works for a place.
- **The words:** for a famous company, its name or logo is the biggest thing after the picture, with two to four words or one huge number. No kicker line.
- **Three different pictures.** The three ideas for a test are three different pictures, not one layout reworded, and one of them is the director's own idea when its claim holds up.
- **True of the whole video:** the words can't clear someone the video blames, or the other way round.
- **The title:** it adds the twist about the same subject. What matters is the gap, not the form: questions did no better or worse than statements across the niche. An extreme, a contradiction or a famous name in trouble goes with hits; a subtitle goes with flops.
- **The check:** look at every card in the phone-size mock feed, in dark mode too, where a dark card can sink.

*Measured direction (2026-12-03; updated 2026-12-16):* on launch day the cards with a famous storefront, dead mall or mascot clicked best, and grey aerials and a City Hall doorway worst, within chance once Chicago's wide launch is left out. *Hypothesis,* from the niche study and the fix log: the owner replaced the package's own cards by hand for each of the last three videos, asking for a bigger brand name, fewer words and pictures that differ more.

**(24) Rank the pairs, make row 1 the card we'd launch alone, and record what went up when.**

- The package ranks its title-and-thumbnail pairs, best first. Row 1 has the most recognizable picture and the plainest title.
- Whether a video launches with one pair or a split test is the owner's call.
- A test with no winner keeps row 1, and at our current reach that's the likely result. So row 1 is the real choice, not a placeholder.
- Record which card and title went up, the launch time, and any change after launch with its time.
- Judge a launch by its launch-day click rate against our earlier launches, and later by minutes watched, never by views.

*Measured (2026-12-12, updated 2026-12-16):* the three single-card launches clicked about two and a half times as often on launch day as the three split ones, but the gap rests on Chicago's wide launch and disappears over each video's whole life. *Hypothesis* that one strong card beats a split: all three single launches also showed a place people shop. Six Flags is a familiar place launched as a split, so it's the first that can start to tell the two apart. *Measured (2026-12-16):* the first two split tests to finish (Walmart and Amazon) both ended with too few impressions to name a winner, and YouTube kept row 1.

## Shorts

None yet.

## To check at the next review

- **The first eight Shorts** (one a day, 2026-12-16 to 2026-12-23): the share who stayed, then where the rest left. They go out a day apart in a holiday week, probably on few views, so expect hints, not answers. What to compare:
  - the first line: a fight (Buc-ee's, the data center), a contradiction (Chicago, Six Flags), the viewer's own money (Amazon, Ticketmaster) or a place then and now (the mall, Walmart);
  - whether drops fall on long shots, on-screen text, or a second example after the point is made;
  - whether the last line holds people or the final seconds lose them.

- **Six Flags** (up 2026-12-15) and **the video after it** (due out 2026-12-16):
  - launch-day click rates beside the single-card and split launches (24). Both are famous names launched as splits: if they click like the familiar stores did, the subject and picture matter more than the single card;
  - they went out a day apart, so read each other's launch as a confound;
  - curves at 0:30 (2) and from 0:30 to 2:00 (26). With Buc-ee's, pool the videos that ask in the first two or three sentences;
  - whether the latest video's flat share (4) shows up as a loss.
- **Buc-ee's** at 7 days (Dec 18): a curve, if one comes, for the storefront opening and the lineup's middle. The title changed the day after launch, so later clicks mix two titles.
- **Test & Compare** (only the owner's Studio shows it): the data center ends about Dec 16, Chicago about Dec 19, and Six Flags runs past its first week. Chicago has had by far the most impressions, so if it names no winner either, three-way tests can't decide anything for us yet.
- **The second waves:** whether the data center video and Chicago keep getting suggested, and whether the mall, also a feed story, gets one.
- **28-day grades:** Amazon's hook (Dec 28), the data center's clips (Dec 30), the mall's silent takeaway (Jan 5), Buc-ee's lineup and drum-free music (Jan 8).
- **The voice:** if the early-question videos still lose a third or more by 0:30, the narrator becomes the leading suspect. First have three to five people who don't know the channel watch a first minute; only then test the voice's settings on one video.
- **Measurement:** the report has engaged views and minutes watched since 2026-12-16. It should still leave rewatch blips out of its drops and name the videos that suggested ours. The review's main-place measure should read `main-place.txt`.
