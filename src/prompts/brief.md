Research this video.

Title: {{title}}
Sub-format: {{subFormat}}

Notes on the idea, from the row's Notes (a starting point: the angle, the news that prompted it, sources to begin with; check every fact, since news moves, and follow the evidence where it leads):
{{notes}}

The pitch the owner picked this topic from: the angle, the titles and thumbnails viewers will be shown, the first 15 seconds, and the material a quick search found. The video has to pay that promise off with evidence, so research what backs it, starting from the material listed.
<pitch>
{{pitch}}
</pitch>

Use web search to build a research brief. The owner should be able to fact-check it in about an hour, and a script will be written from it. Look for the surprising, concrete material that makes the video worth watching: real numbers, named people, companies and places, dated events, studies and what they found, and the mechanism that connects them. Settle the one real case the video follows (the pitch names it; the style guide says what kinds of case suit the channel). Find the history too: how things got this way, in dated steps, and the people, companies and institutions whose decisions drove it. Also find the non-obvious conclusion the evidence actually supports, which becomes the video's twist.

The video puts its evidence on screen, so look for primary documents worth showing, and the exact words in them that matter. Which ones depend on the story:
- for a company: its own filings (for a public company, the 10-K's business and risk sections, an 8-K announcing a deal or a closing, a proxy statement on pay), press releases, patents, trademarks and court records. These let the company say it in its own words;
- for a public decision: laws, agreements, minutes, budgets and deeds;
- for the past: newspapers of the time and old government reports;
- for anything: studies, and local and trade reporting.

Write the brief in markdown inside <brief> tags. Start with this line, before any heading:

**Angle:** one or two sentences giving the video's thesis and why it's surprising.

**Package check:** one or two sentences saying whether the evidence backs the pitch's titles, thumbnails and first 15 seconds. Where it doesn't (a number is off, the twist doesn't hold), say what has to change.

Then these sections, each with a ### heading:

### Key facts
A bulleted list. Each bullet is one specific claim with its number, date and who or where it's about, followed by its source as a markdown link. Mark anything uncertain, outdated or disputed with ⚠️ and say why.

### Real cases
The main case, then one to three others for contrast: what happened, when, and the numbers, with linked sources.

### Timeline
The story in dated steps, oldest first: what happened, who decided it, and the number that changed, each with its source link. This becomes the video's chapters.

### How it works
The mechanism that drives the outcome, in plain language: who or what causes what, and why it plays out this way. It might be money changing hands, a law or a contract, a vote, how a technology works, or how a market behaves. When money drives the story, end with **Money flows**: one bullet per payment or transfer, written as "Who → To whom: what for (amount, source)", with amounts only where a source gives them, including flows that stop or get blocked. When something else drives it, end with **Steps** instead: the chain of cause and effect, one bullet per link, each with its source. Either becomes the video's animated diagram.

### Quotes and documents
Four to eight short excerpts that could be shown on screen, from filings, court records, company statements, laws, agreements, studies or news reports. For each: the exact words as they appear in the source (under 40 words, copied from the search result, never reworded or recalled from memory), who said or wrote them, the type of document, the date and the link. If you can't see a source's exact wording, leave it out.

### People and recordings
The real people the story turns on (executives, founders, officials, researchers, anyone quoted), each with their role then, spelled exactly as the most authoritative source spells it (note it when outlets disagree), and a link to a photo of them where one exists: a Wikimedia Commons file, an official portrait, a press-kit headshot, or a news article that shows them. Then the official recordings where they speak: a meeting or hearing, a court session, an earnings call or shareholder meeting, or a video the company or agency posted itself. For each, give the date, who posted it, the link, and where minutes or news reports give it, when the key moments happen (a named speaker, an argument, a promise, a vote).

### Outline
Three hook ideas of one sentence each, each opening on the stake: the main case and the most surprising number or outcome in the brief, in its most striking terms. Then the chapters in story order, each with the turn it covers, the named people or companies in it, and the fact, case or quote that backs its reveal. Note where the mechanism gets explained. Then the twist or takeaway.

### Chart and map ideas
Datasets from the facts above that would make good animated charts, with the actual values and the source. List the real places worth showing on a map or from above, if the story has any. When the story counts many places (every site that voted on the same question, every store that closed), list each one with its name, state and how it went, and a source for the list, so a map can show them all. When the story turns on a line (which city, school district or county a site sits in), say which side each place is on and give the site's location as precisely as a source allows (an address, a parcel, the roads it sits between, or coordinates), so the line can be drawn.

### Fact-check list
The five to eight numbers the script will rely on most, each with its source link, so the owner can verify those first. The quotes above appear on screen word for word, so list them here too.

### Sources
Every source used, as a numbered list of markdown links, each written as `[Its own title, exactly as published — Publisher, Year](url)`, using the article's real headline or the report's or filing's real name, never a description of it. A document card on screen takes its heading from this title, so viewers can search for it and find the real source. Only a record with no title of its own (a docket, a deed) is named in plain words.
