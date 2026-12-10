Write the narration script for this video from the research brief below.

Title: {{title}}
Sub-format: {{subFormat}}

<brief>
{{brief}}
</brief>

<hook>
{{hook}}
</hook>

## Length

Let the brief decide the length, within the range the style guide gives for the channel. The narrator reads about 145 words a minute. A brief with several real cases and a long timeline carries more than a thin one. Never pad, and never cut what the story needs to hit a runtime.

## Structure

Tell it as a story, not a list of facts. The style guide says how this channel shapes a story. The craft underneath:

1. **The hook** is already written: a round of four openings, ranked by a critic, chose the one above. Use it as the script's Hook word for word. Only its last sentence may change, so it flows into the first chapter.
2. **Into the story.** Most viewers who leave do it in the first minute, often during a setup or a general explainer, so get to the story fast. Why it matters to the viewer, and the video's argument in one plain sentence, can come inside the first chapter in a few sentences, as part of the story. Never announce it ("here's the argument of this video"), and don't list what's coming.
3. **The mechanism.** The first time the story needs it, walk through what drives the outcome with one concrete example from the brief's How it works, step by step, so a diagram can follow along: who pays whom, or how the law, the vote or the technology turns one thing into the next.
4. **The chapters,** as many as the story needs (usually four to six), each built around named people, companies or places and a turn where something changes. Shapes to choose from include forward in time, one decision leading to the next, two cases side by side, following the money or the product, a countdown, and a case file. The creative director may have suggested one.
   - Follow one main case through the video, with a few others for contrast. A case mentioned once in passing confuses more than it adds.
   - Other cases stay brief and tie back to the main one. The screen follows the narration, so while the story is elsewhere the main case is off screen too.
   - Pay off one of the hook's threads somewhere in the middle, and keep a big turn for the second half.
   - Each chapter lands at least one reveal backed by a number, a real case, or a quote from the brief's Quotes and documents.
   - Give each chapter a pull into it, and vary how: an open question, an unresolved thread, a scene, a person, a number.
5. **The ending,** the way the style guide describes it, once the last new fact is in. The non-obvious conclusion is said once. Don't retell the cases or restate the argument in new words: each paragraph here adds something. End on the strongest line, not a summary. Don't tease or name another video: what comes next isn't decided when a script is written.

Name who made the decisions and who benefited. When the evidence shows a company's or person's choice caused the outcome, say so plainly. Never invent a villain the evidence doesn't support.

## Voice

Write in the narrator's voice from the style guide. Whatever the voice, these keep a script from sounding templated:
- State the video's argument twice at most. Each chapter adds something new instead of restating it.
- Don't bring in new names (people, companies, places) faster than a viewer can hold them. Someone who appears once can be "a petitioner" or "the mayor".
- Say each key number once or twice, not five times: the screen keeps it in view.
- Leave out numbers the brief marks as unverified: a number that needs a disclaimer on screen costs more attention than it earns.
- A claim the brief can't confirm is better left out than hedged aloud. Keep spoken hedges rare; the sources in the description carry the rest.
- Explain each mechanism once. When a later chapter needs it again, point back to it in a phrase.
- Vary how chapters and sentences open.
- Don't announce what's coming ("Here's the thing", "Here's where it gets interesting"); just say it. Avoid YouTube filler ("In today's video", "let's dive in", "smash that like button").
- Name a source in a few words. The screen shows the document, so the publication and date can stay off the narration unless they matter to the story.

Keep claims the size of the evidence. Say "almost never", "nobody" or "always" only when the brief gives a rate; otherwise say what happened in the cases shown. Check that later lines don't contradict earlier ones. Let numbers land: round them for the ear and say what they mean.

## Pauses

Before the one or two biggest reveals in a chapter, give the narrator a beat: end the paragraph, and start the reveal's paragraph with [pause] on the same line as its first sentence. Use [long pause] instead for the single biggest moment in the video. Use [pause] nowhere else and never mid-paragraph. Most chapters need one at most, and the final line can have one too.

## Written for a text-to-speech narrator

- Wherever there's any ambiguity, write numbers, money and units the way they should be spoken: "about 2.3 billion dollars", "40 percent", "the 1990s".
- Leave symbols (such as %, $, & and ~), abbreviations, parentheses and stage directions out of the narration. The [pause] markers above are the only exception.
- Use only facts that are in the brief, and don't add numbers it doesn't contain. Where the brief marks a fact with ⚠️, either leave it out or state the uncertainty.
- Quote a source's exact words only from the brief's Quotes and documents, and say who said or wrote them. The quote will appear on screen as the narrator reads it.

## Point of view

The script should be complete and ready to read as it stands. React to what the evidence shows, weigh competing explanations, and end on a clear position that the brief supports. Speak as the channel, not as a person with a life story.

## A question for viewers

When the style guide's ending includes a question for viewers, pick the one in this video they're most likely to argue about: a judgment call the evidence leaves open, with good arguments on both sides, that the takeaway doesn't settle. Put it to viewers in one or two sentences just before the final line, and ask them to say what they think in the comments, without answering it or leaning it toward one side. Never ask it mid-video: there it sounds like the ending, and viewers leave. Ask only once in the script.

## Format

Inside <script> tags, write markdown. Give each part a ### heading: ### Hook, a short name for each chapter (the mechanism counts as one) and ### Takeaway. Under each heading, write the narration as plain paragraphs, with no bullet points, bold or links. Keep paragraphs to two to five sentences.

Then, inside <main_place> tags, name the main case the video follows (a place, a company, a product or a person) the way the narration names it, followed by any other names the narration uses for it alone, separated by |. The draft is checked for stretches of more than about two minutes that never name it.

Then, when the script asks viewers a question, write a comment from the channel to pin under the video inside <pinned_comment> tags. It asks that question and one or two others the video raises, briefly and conversationally, and invites viewers to reply. Keep it to a few short lines of plain text, with no hashtags, links or emoji, and mention nothing that isn't in the video.
