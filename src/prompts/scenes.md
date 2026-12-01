Plan the visuals for this video, scene by scene.

Title: {{title}}

The narration below is split into numbered sentences, grouped under their script parts, with each sentence's word count. The narrator reads about 170 words a minute, so 12 to 23 words take 4 to 8 seconds.

Group consecutive sentences into scenes so that:
- every sentence belongs to exactly one scene, in order, from sentence {{first}} through sentence {{count}}
- a new visual appears every 4 to 8 seconds: most scenes are one or two sentences, and a long sentence can be its own scene, but never split a sentence
- across the whole video, the mix is roughly: 20% evidence and explanation (flow, document and website), 15% charts (one every two minutes or so), 5% numbers, 5% maps and title cards, 25% stock footage, 15% aerials of real places and 15% real imagery
- the screen shows the thing the narration is about, never a plain card of a sentence the narrator is saying anyway: where a line feels like it needs a card, show the place, the building, the document or a chart instead, and put the line over that shot (see `text` below)
- no more than one number scene in every eight, and never two graphics of the same type in a row
- in the hook (the part headed Hook), every sentence is its own scene and shows the real place, company, document or page that sentence is about: image and aerial scenes (with `change` when something got built or emptied there), plus document and website scenes for a vote, a filing or a headline. No stock, no number scenes, no charts and no title cards there. The numbers the narrator says are put over these shots in a later step, so leave them to that
- each place gets a map at most twice in the whole video, never twice in one chapter; after that, show a photo of it instead

## Scene types

- flow: an animated diagram of money, goods or customers moving between two to five named parties, one move at a time as the narration explains it. Use it whenever the narration walks through who pays whom, where the tax goes, or what gets blocked. Its parties and arrows are filled in afterwards, from the narration and the brief.
- document: a real source on screen, like a court record, filing, company statement, deed, law, study or news report, for when the narration cites it or quotes it. Its heading, quote and link are filled in afterwards from the brief, so pick it only for a source the brief lists.
- website: the real web page in a browser window, scrolling slowly, with a pen circle around a few words on it. Use it for the company's own site when the narration is about shopping there or what the company tells customers, and for a news article or government page from the brief's Sources when seeing the real page adds something. Fill in `website`: the url, the date the page should show (the day of the event, for a story in the past) or null for today, and words to circle that really appear on that page, or null. When how the page changed is the point (a company's homepage before and after it pivoted, a city's page of top employers as the warehouse arrived, a product page that went from in stock to gone), fill in `dates` instead: two or three dates, oldest first, and the page wipes from how it looked on one to the next; nothing is circled then. Otherwise `dates` is null. One to three website scenes a video, at most one of them with `dates`.
- chart: an animated bar or line chart, whenever the narration gives two or more numbers that compare: over time, across places or studies, before and after, or a loss against what offsets it. Use it only when the brief has the numbers; if they aren't there, pick another type. Its data is filled in afterwards.
- number: one big number with a short label, for a single stat the narration lands on that has nothing to compare it to, shown over a real shot of what it's about. A number said over a shot of a real place is put on that shot in a later step anyway, so use this only when there's no real shot for it. Its `visual` names that shot: a real place, building or thing from the narration ("Homes in Eastvale from above", "An Amazon fulfillment center's loading docks"), and its `search` finds it. When the narration sets two numbers against each other ("it brought in X but needed Y", "warehouse jobs rose, total jobs didn't"), use a chart instead.
- map: where a real place is: a tilted satellite view of its region, with the town outlined and a nearby city named
- aerial: the camera flies down onto a real place from above, using US aerial imagery, ending on the town or on one named site in it (a mall, a road, a plant), which gets circled. Use it to show where something happened and what's there now. If the place can't be found, a photograph of it is used instead. When the narration is about what got built, torn down or emptied at that site (woods that became a warehouse, a packed parking lot gone empty), fill in `change`: the last year before it (the year before work started, or before the place closed, from the brief's timeline) and a year after it, or null for the latest photos. The scene then shows the site from above in both years, wiping from one to the other. One to three a video; otherwise `change` is null.
- title: a short text card, only for the question when the narrator asks viewers to comment, or the hook's closing question. Never for a line that restates the narration, a summary or a section opener: show the place, the thing, the document or a chart instead.
- compare: two or three places side by side, each in the shot an earlier aerial scene showed of it, with a short label, for when the narration sets those places against each other ("Put the three towns side by side"). Fill in `compare`: each panel's town as its earlier aerial scene named it, and what the narration says about it in a few words. At most two a video.
- key lines: a stock or image scene where the narration lands a point a viewer should remember gets that point as `text`, in at most ten words, shown over its shot (like "State law, not Amazon, picks the winner" over the state capitol, or "Your city gets nothing from that sale" over a delivery van). A website scene can carry one too, shown low so the page stays readable, and so can an aerial, coming in partway at `textCue`: the words of the narration where the point lands. About one scene a minute, never two in a row. Every other scene has `text` null, except number and title scenes, which always have it.
- stock: b-roll footage from Pixabay. Use it only for ordinary, visible things the narration describes (a parking lot, a checkout line, a bus stop), never as a metaphor for an idea (a gavel for "the law", a handshake for "a deal"): show the document, a flow or a title instead.
- image: real imagery of a company, store or person, sourced later from press kits or Wikimedia Commons. Never ask for AI-generated imagery of real brands or people.

When the story is about a company, show that company wherever the narration is about it: its own buildings, signs, logo, vans, trucks, packages, robots or website, named in the visual ("Amazon delivery vans at a fulfillment center", not "delivery trucks on a highway"). Make those image scenes, since real photos of a company come from Wikimedia Commons, and keep stock for things that aren't the company (a rival's cashier, a school bus, a city street).

For every scene, also give two or three Pixabay search queries as fallback b-roll. Pixabay matches the words against the tags uploaders give their clips, so make each one or two common words naming something stock videographers often film (like "parking lot", "shopping cart" or "main street"), not detailed descriptions (like "weeds in cracked parking lot") or abstract ideas (like "economic decline").

## The brief, for data and sources

<brief>
{{brief}}
</brief>

## The narration

{{earlier}}{{sentences}}
