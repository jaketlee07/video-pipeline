Last updated 2026-12-18 by the channel review, from the 2026-12-18 snapshot: ten public videos (the same four retention curves as before: Walmart, the data center video, Chicago, the mall) and the first three Shorts (one with a curve). Changed: 1, 2, 4, 7, 21, 22, 24 and 25. New: 27 and 28, the first Shorts lessons. Nothing dropped: the new numbers contradict no lesson. They add little about the full videos, since the four newest are too young to judge, but they add one strong finding about where viewers come from. The previous version is `earlier/lessons-2026-12-18.md`. The channel review rewrites this file before each new video.

These lessons guide; they aren't a checklist. A video can break one when its story has a good reason, and the review judges whether it paid off. Only the accuracy lessons (17 and 25) are firm.

Each lesson is marked:
- **measured:** seen in YouTube's numbers for our own videos;
- **hypothesis:** a guess, from a review, the fix log, the competitor watch or the niche study, not yet tested on our numbers.

Each full-video curve rests on a few dozen viewers, so one person moves it by about three points. "Measured" means "seen in the numbers", not "proven", and most differences between our videos are still chance. The one Short with a curve rests on several hundred viewers, but it is one Short. A lesson keeps its number across versions, and a retired number isn't reused.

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

As of the 2026-12-18 snapshot. Six Flags (up 2026-12-15), Ticketmaster (12-16), Spirit (12-17) and the Girl Scout cookie video (12-18) are too young to judge, and Amazon and Buc-ee's still have too few viewers for a curve. Exact figures stay in `media/channel/performance/`, out of git, since this repo is public.

- **A view isn't a viewer.** YouTube counts a view the moment a video starts to play, and works out average view time only from people who stayed past the first seconds ([its help page](https://support.google.com/youtube/answer/12220281)). **Measured.**
  - So compare engaged views, minutes watched, launch-day clicks and curves, never views.
  - The public view count also runs days ahead of Analytics. A jump in public views says nothing about who watched until the traffic sources catch up.
- **Where viewers come from decides how long they stay.** **Measured, in all six videos old enough to have traffic data.**
  - About four in five plays from suggested videos became engaged views, against about one in four from the home feed. Each engaged suggested viewer then watched about three times as long.
  - Suggested videos brought under a third of the plays, but over two thirds of all the minutes watched on our full videos.
  - The four curves' share still watching at 0:30 ranks in exactly the order of each video's share of suggested viewers: the data center video has the most, then Chicago, Walmart and the mall. So differences between our hooks are tangled with where their viewers came from. *Measured on four; that the mix causes it is a hypothesis.*
  - YouTube's retention report can't be split by traffic source. So judge a hook against videos with a similar mix, and by how many home-feed plays became engaged views.
- **The opening holds, then a fifth to half leave by 0:30.** **Measured, on all four curves.** The curves barely moved since 2026-12-16.
  - At most about one viewer in ten had left by 0:10, over four different openings. From 0:10 to 0:30 every curve falls fastest.
  - Still open: facts and names piling up (2), weaker second pictures (1), the narrator's voice, which is the same in every video, or simply how many of the viewers were cold home-feed viewers.
- **Over a third of those left at 0:30 are gone by 2:00; after that the loss slows but doesn't stop.** **Measured, on all four.** Chicago's steepest later loss came in its densest explainer.
- **The newest launches got far smaller first tests.** **Measured, on two launches; the cause is unknown.** Six Flags got a small fraction of the first-day impressions our first six videos each got, and Ticketmaster about a third. Six Flags went up four days after the video before it, so crowded launches don't explain it alone.
- **Single cards against split tests:** the single-card launches still click more on launch day, but only with Chicago's unusually wide launch counted. Over each video's life, the two groups click about the same. **Measured; inconclusive.**
- **What hasn't explained the curves:** pace, the kind of opening picture, length, or the share of flat screens. Traffic mix lines up with them better than any of these.
- **Clips with an argument lost nobody; a roll call did. Parts without music lost almost nobody.** **Measured, on a few people each.**
- **Comments:** one from a viewer across ten full videos. The dead mall Short drew a few on its first day.
- **Shorts** (judged only against each other; the lessons are in the Shorts section). One curve so far, the Buc-ee's moose.
  - About half its plays went past the swipe, and those who stayed watched most of it.
  - A Short loops, so the first ten seconds of its curve are mostly people watching the opening a second time. Read the opening by the share who stayed, and the drops only after about 0:10.
- **Competitor watch, 2026-12-18** (public numbers, so topic and packaging only).
  - The AI bubble and data centers still fill over a third of the hits.
  - The rest are famous companies in trouble (Temu, Bird, Waymo's junk bonds, Google's AI spending) or winning (A24, Mixue), "the economics of" a familiar business (bars, buffets), and a state or city framed as a mystery or a contradiction ("Something Strange Is Happening in Omaha", "Why Arkansas Is the Opposite of Every U.S. State"). The last keeps working for The Invisible Map, a small channel.
  - Titles are mostly statements, often with an extreme or a strange word. Thumbnails show one object or logo big with one to three words, or an outlined map with one region lit.
- **Niche study, 2026-12-13** (`media/channel/research/2026-12-13-viral/findings.md`: about 1,800 videos on 20 established channels, and 25 small-channel breakouts). It's the niche's evidence, not ours.
  - One channel's hits and flops share a style and a title formula; the subject is what differs.
  - Most small-channel breakouts look bought with ads.

## Topic

**(22) Pick the subject for its pull, then find our one real case inside it.**

- The subject is something many people already feel or are watching: a famous brand or product (most of all one in trouble), a big city or state, or a national story already in the feed. The proof is one real case: a store, a product, a deal, a court case, a document or a place. A small town is the proof inside the story, not the hook.
- **Sit next to what people already watch.** A story close to the niche's current hits can be suggested beside them, and suggested viewers stay far longer than home-feed viewers. Our two videos beside stories already in the feed (AI data centers, cities going broke) earned most of our watch time.
- Tell a current story through what's hidden, who loses or what it costs the viewer, not through its plumbing.
- A big place can carry a title when it's framed as a mystery or a contradiction. A small town's name stays inside the video.
- **Vary the lane.** The first five videos follow a town's or city's money. The last five follow famous companies: two in court, two in debt or collapse, and one on how a company makes its money. Both corners are now well used. Under the hood, small things and what happens when are still untried here. *Owner's call to vary, 2026-12-10.*
- A famous name isn't enough: the case needs enough pictures of its own to carry the video (7, 21).

*Measured (2026-12-18), on six videos:* suggested viewers became engaged far more often and watched about three times as long as home-feed viewers, and they brought most of our minutes. *Hypothesis (2026-12-03; updated 2026-12-18)* that nearness to the niche's hits is what earns the suggestions. The two videos that got them sit beside the niche's most-watched subjects, but we can't see which videos suggested ours.

## Research

**(17) Read the primary document itself before the script, and say nothing it doesn't hold.**

- Every number, cause, comparison and conversion in the script is in the brief, with its source. The script adds no invented reason, no "about the size of", no rule stated more broadly than its source, and no role (buyer, owner, tenant) the source doesn't give.
- For a lawsuit, read the complaint and the orders. For a company, read the filing and the call transcript. A news story, a law firm's article or a case summary only points to them.
- Check who each fact is about: two filings can describe the same broker, store or deal in different words.
- When a fact is corrected or added, the brief gets it, with its source; otherwise every later check flags it again.

*Hypothesis (2026-12-02; updated 2026-12-18), from the fix logs of seven of the eight videos that have one:*
- the mall script invented a cause and called a tenant the buyer;
- Buc-ee's took a ruling's date from a case-law summary;
- Six Flags' own filings contradicted four lines of its draft;
- Ticketmaster took two lines from news and a law firm's article that the complaint didn't support, and both were re-voiced after the render;
- the Girl Scout cookie video's map shaded counties its brief never sourced.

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

*Measured (2026-12-08; four curves by 2026-12-18):* at most about one viewer in ten left in the first ten seconds, over four different openings. *Measured (2026-12-18):* only about one in four home-feed plays became an engaged view, so the muted opening matters most for exactly the cold viewers the home feed sends. *Hypothesis (2026-12-12)* that the weaker second pictures cost viewers: in all four curves, the 0:10–0:30 pictures were weaker than the opening.

**(2) The stake and the question come first; the facts answer them.**

- The first sentence is short (about 12 to 15 words), says the conflict or the stake, and doesn't open with a date. A few words of scene the viewer has lived can come first when they lead straight to the stake.
- The question the video answers comes within the first two or three sentences, by about 0:10. When the opening picture already answers the title, the question asks what the title didn't: why, how, or who pays.
- Until then, hold the details: populations, vote counts, distances, dates, ratings jargon and tax mechanics. After it, usually one new name and one fact per sentence, and no fact on two cards or tags.
- What follows the question stays on the question. Don't turn to a side issue, a mechanism or a new place in the next breath.

*Measured (2026-12-08, updated 2026-12-18):* all four curves fell fastest between about 0:10 and 0:30, over a stack of facts and new names. The mall asked earliest of the four and lost the most, but it also had by far the fewest suggested viewers, so its hook and its audience can't be told apart. *Hypothesis* that a question by 0:10, with the details held back, keeps more people. The five newest videos all ask by about 0:16, and none has a curve yet. When their curves come, compare them with videos that had a similar share of suggested viewers.

**(26) After the question, land a first answer by about 1:30.**

- Tell it forward from where the conflict begins, not from where the place or company began.
- The first answer can be part of the answer, a document line that surprises, or a number that reframes the stake. The title's full answer waits for the payoff (6).
- No roadmap ("before we get to…, let's…"), no general mechanism before anything has paid off, and no setup the next line doesn't pay: a "telling detail" has to be telling.

*Measured (2026-12-12, updated 2026-12-16):* between about a quarter and a half of the viewers left at 0:30 were gone by 2:00, on every curve. *Hypothesis* that setup before payoff is why: what played then was a roadmap over another city's supermarket (Walmart), annexation dates (the data center), a forecast chart (Chicago) and a 1976 opening (the mall).

## Script

**(6) Stay with the main case, and save the answer for the payoff.**

- The main case (a place, company, product or person) is on screen about 70% of the time, and rarely more than about 2 minutes away. The draft is checked for this.
- A side case gets 45 seconds or less, and ends on its tie back to the main case. A case another of our videos already told gets a line, not a section.
- A payoff lands near the halfway mark, and the title's answer isn't given before it. The line after the payoff opens the next question, so the answer doesn't sound like the end.
- An explainer brings in its names and figures one at a time: two or three in a minute, not six.

*Measured direction (2026-12-01; updated 2026-12-16), on a few people each:* Walmart left its town for 4 to 5 minutes at a time and kept losing viewers to the end. Chicago's steepest later loss came in its densest explainer, and the mall lost a few just after its answer landed. *Hypothesis* on the causes.

**(17) Say nothing the brief doesn't hold.**

The script adds no number, cause, comparison, conversion or role the brief doesn't hold with a source, and it follows the primary document over any summary of it. An allegation stays one ("the agency says") every time it's said. *Hypothesis (2026-12-02; updated 2026-12-18):* see (17) under Research for the evidence.

## Visuals

**(4) Keep the video moving, on real things.**

- **Pace:** something new on screen every 2 to 3 seconds: a cut, a number tag, a label, an outline or a count-up. A picture that would hold longer than about 8 seconds becomes several.
- **Flat screens** (pages, document cards, charts, diagrams and title cards) take about a third of the runtime or less. A company or court story drifts to paper, so plan its stores, products, places and people first, and put numbers and key lines over them.
- **Diagrams:** one that comes back shows something new each time. The same boxes and arrows again read as a repeat.
- **No empty screens:** a chart, diagram or number scene without its data becomes a picture of the case while it's still a plan. A scene left without a picture takes another of the case's own photos, one not already used again and again, never a typed card or a long hold.
- **Planned graphics land:** a graphic the direction names goes on the shots it names, arrives with its shot and leaves with it.
- **Pages:** a filing opens on the page and line being read, never its cover or the lawyers' contact details. The marked line fits the frame and reads on a phone. No cookie banners, player boxes, ads or near-blank captures.
- **Tags aren't only numbers.** When a story has few, tag its outcomes as they're said, in the narration's exact strength: SUED, DISMISSED, SETTLED.

*Hypothesis (2026-12-01; updated 2026-12-18), from the fix log and the review's measurements.* Our numbers don't show that pace or flat screens decide who stays.
- Flat screens: about a third of the mall, Chicago, Buc-ee's and Spirit, about half of Six Flags and the Girl Scout cookie video, and over two thirds of Ticketmaster.
- Empty pictures were filled by hand in four of the last five videos: about twenty scenes in Spirit, where the picks reused the same few library photos, and ten typed cards in the Girl Scout cookie video.
- In both of the newest videos, the beats left out graphics the direction had planned, or let one leave before its shot ended.

**(7) Show the real case or nothing.**

- **Own pictures first:** the case's storefronts, products, signs, aerials, photo sets, documents and people, listed by the brief and gathered before scenes are planned. A logo needs the owner's yes, and is never a full-frame photo.
- **Name pictures so they can be found.** The footage search reads a photo's title, not what's in it or what it's filed under. For an event, a year or a person the narration names, the brief gives the photo's own file name or category, and lists anything the video must never show.
- **Right event, right year:** a named show, crash or opening gets a picture of that one, or a picture that names no other. A similar photo from another year or city is a stand-in.
- **Never another place, branch or rival under a line about a named one.** Land, signs and climate match. A branch labelled as itself can stand for the chain.
- **Stock** only for an action with no place in it, such as a receipt printing. Never ask for "a mall", "shoppers", "a school", "a handshake", "a signing", "a microphone", "money being counted" or "a construction site".
- **Flyovers:** at most two of the same site.

*Hypothesis (2026-12-01; updated 2026-12-18), from the fix log:* every video so far needed wrong or missing pictures fixed by hand, though the plan review now catches most before the render. The newest kinds: other jets passed off as the one jet the story follows (Spirit); a 2009 day camp under a 1948 line, another state's cookie booth under Washington, and sailors under "kid" (the Girl Scout cookie video). Since 2026-12-17 the automatic second picture comes only from the case's own photo library.

**(14) Show the real people the story turns on.** That's their photo with their name and role, a news clipping with their photo, or them speaking. With no photo, quote them on a card that names them, never over a stranger or a stock microphone. *Hypothesis (2026-12-02; updated 2026-12-16).*

**(25) On screen, nothing is untrue of the picture, ahead of the narration, or stronger than it.**

- **Strength:** a tag, key line, chart title or diagram label claims no more than the narration. An allegation keeps its source ("FTC SAYS"), a forecast reads as projected, an estimate keeps its "about", and a card credits the person or agency that said it.
- **Aerials:** circle a site, or show it built, open or closed, only in a year that shows it. When the newest aerial is older than the event, use a ground photo instead.
- **Labels and years:** a label names what's in the picture's year (RANDALL PARK MALL, then FORMER … SITE). A year on screen is the picture's year; a building's opening year reads OPENED 1954.
- **Where labels come from:** the narration's own words or a checked caption, never a photo's file title. A file title can name the wrong city, the wrong night or a train as if it were a ride.
- **Order:** nothing is named on screen before the narration names it, above all the twist. Page and print headlines count.
- **Placement:** a tag sits on what it's about, and never covers a face, a sign, a pin, a label or a page's words. One label a shot, and no time phrases ("5 DAYS LATER"). When a line is cut, its tag goes with it.

*Hypothesis (2026-12-08; updated 2026-12-18), from the fix log, in every video that has one:*
- the dead mall labelled as the warehouse that replaced it;
- a circled store that was still a field, and a stadium shown under construction for a show held there;
- about a dozen key lines, tags and diagrams in Ticketmaster that stated an allegation as fact;
- a "$0 FROM COOKIES" label where the narration said the national office takes none of the sale, and a redaction that implied something was blacked out (Spirit);
- labels taken from file titles in three videos: a city and year the source never named, a train read as a ride, and three photo labels in the Girl Scout cookie video.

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
- **The words:** for a famous company, its name or logo is the biggest thing after the picture, with two to four words or one huge number. No kicker line. Any label on the picture, such as the pieces of a cut-up product, reads at 360 px or goes.
- **Three different pictures.** The three ideas for a test are three different pictures, not one layout reworded, and one of them is the director's own idea when its claim holds up.
- **True of the whole video:** the words can't clear someone the video blames, or the other way round.
- **The title:** it adds the twist about the same subject. What matters is the gap, not the form: questions did no better or worse than statements across the niche. An extreme, a contradiction or a famous name in trouble goes with hits; a subtitle goes with flops.
- **The check:** look at every card in the phone-size mock feed, in dark mode too, where a dark card can sink.

*Measured direction (2026-12-03; updated 2026-12-18):* on launch day the cards with a famous storefront, dead mall or mascot clicked best, and grey aerials and a City Hall doorway worst, within chance once Chicago's wide launch is left out. The Buc-ee's mascot card matched the other single cards on launch day, but over its first week it clicked the least of the three (its title changed the day after launch). *Hypothesis,* from the fix log and the competitor watch: the owner hand-made the cards for each of the last five videos, every time toward a bigger brand or product, fewer words, and twice a product cut into labelled pieces. Gemini's mock feed said the cut-up cookie box read like a slide, with small labels. The niche's hits show one object or logo big, with one to three words.

**(24) Rank the pairs, make row 1 the card we'd launch alone, and record what went up when.**

- The package ranks its title-and-thumbnail pairs, best first. Row 1 has the most recognizable picture and the plainest title.
- Whether a video launches with one pair or a split test is the owner's call.
- A test with no winner keeps row 1, and at our current reach that's the likely result. So row 1 is the real choice, not a placeholder.
- Record which card and title went up, the launch time, and any change after launch with its time, in `tests.md`.
- Judge a launch by its launch-day click rate against our earlier launches, and later by minutes watched, never by views.

*Measured (2026-12-12, updated 2026-12-18):* the single-card launches clicked more often on launch day than the split ones, but the gap rests on Chicago's wide launch and disappears over each video's whole life. The two newest splits (Six Flags, Ticketmaster) got too few impressions to say anything. The first two split tests to finish both ended with too few impressions to name a winner, and YouTube kept row 1. Walmart's title was later changed to its old row 3 with no note of when, so its later clicks can't be tied to a title.

## Shorts

**(27) Open on the oddest real thing in the story, and name it in the first line.**

- The first frame is that thing filling the screen (a giant moose on a gas station canopy, a dead mall's atrium), with three to five words that make it a fight or a question.
- A skyline, a building's outside or a budget figure isn't odd enough to stop a thumb, even under a strong claim.
- The title names the same thing in plain words. Its hashtags go under the description, never in the title.

*Hypothesis (2026-12-18), from early views only:* the moose and dead mall Shorts drew far more views in their first hours than the Chicago Short. That one opened on a skyline under "NOT ALLOWED TO GO BROKE", and it went out at the same hour of day as the mall's. Only the moose has YouTube's own numbers so far. Gemini's attention score ranked the three the same way.

**(28) In the middle, one point per picture, and a turn after each explanation.**

- Each new claim lands with its own picture, on the word that names it. A list read over one held picture plays as a pause.
- A turn ("And it can work." "But it did lose once.") holds people. Put one right after anything that explains.

*Measured on one Short (2026-12-18); the cause is a hypothesis:* after its first seconds, the moose Short lost the most, about one in six of those still watching, in the ten seconds of "So how does a dog look like a beaver? … a formula". That line was read as a three-line list over one held beaver logo. The jury verdict and the turn to Buc-ee's one loss that followed were its flattest stretch.

## To check at the next review

- **The seven scheduled Shorts** (one a day, 2026-12-19 to 2026-12-25, in a holiday week, so expect hints, not answers):
  - the share who stayed and the average view, then the drops after about 0:10;
  - whether the first-day gap between the dead mall and Chicago Shorts holds once their numbers arrive (27);
  - whether the three Gemini scored lowest (Ticketmaster, Amazon, Six Flags) do worse than the rest, since its score ranked the first three in the order their views came;
  - whether any Short brings subscribers or viewers to its full video.
- **Spirit (12-17) and the Girl Scout cookie video (12-18):** both launched alone, each on a product cut into labelled pieces. Read their launch-day impressions and click rate. If their impressions recover, the shrink was Six Flags' and Ticketmaster's; if not, it's the channel.
- **The public-view jumps:** the data center video, Ticketmaster and Spirit all rose in public views beyond what Analytics shows yet, and Spirit had several times the first-day views of any earlier full video. Check where those views came from (another suggested wave, the home feed, or Shorts viewers visiting the channel page) and how many became engaged.
- **Curves for Buc-ee's, Six Flags, Ticketmaster, Spirit and the Girl Scout cookie video,** if any arrive: 0:30 (2) and 0:30 to 2:00 (26), read beside each video's share of suggested viewers.
- **Test & Compare** (only the owner's Studio shows it): the data center (ended about 12-16), Chicago (about 12-19), Six Flags (12-22) and Ticketmaster (12-23).
- **28-day grades:** Amazon's hook (12-28), the data center's clips (12-30), the mall's silent takeaway (01-05), Buc-ee's lineup and drum-free music (01-08), and Six Flags' earnings-call clip (01-12).
- **The voice:** Gemini calls the narration flat in all three live Shorts. Before changing anything, have three to five people who don't know the channel watch one first minute and one Short. That cold-viewer check still hasn't been done.
- **Measurement:**
  - the report counts a Short's replay as losses in its first seconds, so start its drops after the curve's first pass;
  - put each video's share of suggested viewers beside its curve;
  - the review's main-place measure still misses company stories (it measured Washington, D.C. for the Girl Scout cookie video and an airport for Spirit).
