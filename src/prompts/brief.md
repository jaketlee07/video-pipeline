Research this video.

Title: {{title}}
Sub-format: {{subFormat}}

Notes on the idea, from the row's Notes (a starting point: the angle, the news that prompted it, sources to begin with; check every fact, since news moves, and follow the evidence where it leads):
{{notes}}

The pitch the owner picked this topic from: the titles and thumbnails viewers will be shown, the first 15 seconds, and the material a quick search found. The video has to pay that promise off with evidence, so research what backs it, starting from the material listed.
<pitch>
{{pitch}}
</pitch>

Use web search to build a research brief. Jake should be able to fact-check it in about an hour, and a script will be written from it. Look for the surprising, concrete material that makes the video worth watching: real numbers, named places and companies, dated events, studies and what they found, and the mechanism that connects them. Find at least one specific real case the video can follow, such as a named town, store or company. Find the history too: how things got this way, in dated steps, and the people, companies and funds whose decisions drove it. Also find the non-obvious conclusion the evidence actually supports, which becomes the video's twist.

The video puts its evidence on screen, so look for primary documents worth showing: court records, company filings and announcements, deeds, laws, studies and local news reports, and the exact words in them that matter. For a public company, its own SEC filings (the 10-K's business and risk sections, an 8-K announcing a closing or a deal, a proxy statement on pay) are often the strongest: the company saying it in its own words. For the past, newspapers of the time and old government reports count too.

Write the brief in markdown inside <brief> tags. Start with this line, before any heading:

**Angle:** one or two sentences giving the video's thesis and why it's surprising.

**Package check:** one or two sentences saying whether the evidence backs the pitch's titles, thumbnails and first 15 seconds. Where it doesn't (a number is off, the twist doesn't hold), say what has to change.

Then these sections, each with a ### heading:

### Key facts
A bulleted list. Each bullet is one specific claim with its number, date and place, followed by its source as a markdown link. Mark anything uncertain, outdated or disputed with ⚠️ and say why.

### Real cases
Two to four specific cases (a town, a company or an event): what happened, when, and the numbers, with linked sources.

### Timeline
The story in dated steps, oldest first: what happened, who decided it, and the number that changed, each with its source link. This becomes the video's chapters.

### How it works
The economic mechanism in plain language: who pays, who gains, and why it plays out this way. End with **Money flows**: one bullet per payment or transfer, written as "Who → To whom: what for (amount, source)", with amounts only where a source gives them. Include flows that stop or get blocked (a closed store's sales tax, a deed that bars a grocer). These become the video's animated diagrams.

### Quotes and documents
Four to eight short excerpts that could be shown on screen, from court records, filings, company statements, deeds, laws, studies or news reports. For each: the exact words as they appear in the source (under 40 words, copied from the search result, never reworded or recalled from memory), who said or wrote them, the type of document, the date and the link. If you can't see a source's exact wording, leave it out.

### People and recordings
The real people the story turns on (officials, executives, researchers, anyone quoted), each with their role then, spelled exactly as the most authoritative source spells it (note it when outlets disagree), and a link to a photo of them where one exists: a Wikimedia Commons file, an official portrait, a press-kit headshot, or a news article that shows them. Then the official recordings of the meetings in the story (a council vote, a public hearing): the date, who posted it (the city's own video page or download, or its YouTube channel), the link, and, where minutes or news reports give it, when the key moments happen (a named speaker, public comment, the vote).

### Outline
Three hook ideas of one sentence each, each opening on the stake: a named place and the most surprising number or outcome in the brief, in its most striking terms. Then the chapters in story order, each with the turn it covers, the named people or companies in it, and the fact, case or quote that backs its reveal. Note where the money flows get explained. Then the twist or takeaway.

### Chart and map ideas
Datasets from the facts above that would make good animated charts, with the actual values and the source. Also list the real places worth showing on a map or in an aerial shot. When the story counts many places (every town that voted on the same question, every store that closed), list each one: its name, state and how it went, with a source for the list, so a map can show them all. When the story turns on a line (which city, school district or county a site sits in), say which side each place is on and give the site's location as precisely as a source allows (an address, a parcel, the roads it sits between, or coordinates from a county or project record), so the line can be drawn.

### Fact-check list
The five to eight numbers the script will rely on most, each with its source link, so Jake can verify those first. The quotes above appear on screen word for word, so list them here too.

### Sources
Every source used, as a numbered list of markdown links, each as `[Its own title, exactly as published — Publisher, Year](url)`: the article's real headline, the report's or filing's real name. For example `[First Wall Street fallout from CFO resignation: S&P places Chicago on CreditWatch — Chicago Sun-Times, 2026](https://...)`, never `[Chicago Sun-Times, S&P CreditWatch, 2026](https://...)`. A document card on screen takes its heading from this title, so viewers can search for it and find the real source. Only a record with no title of its own (a docket, a deed) is named in plain words.
