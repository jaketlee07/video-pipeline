Fill in the map scenes for the video "{{title}}" on Everyday Case Study. Its scenes are planned already; below are the ones that are a map, each with its narration and what the planner wants on screen. Two kinds of map are filled in here, in `maps`, each with its scene number. Leave out every other map scene (one showing where a town or two are): it's drawn from its place.

- tally: a US map with a dot for every place in a set the narration counts, like every local vote on the same question, each coloured by how it went ("against", "for", or "pending" while it's still being counted). Use it when the narration gives a count of many places ("more than 40 local ballot measures") and the brief lists them. List every place the brief lists, exactly as it lists them, with none left out and none made up; leave the scene out when the brief only gives a count. Give coordinates only when the brief gives them, otherwise a `query` to look up ("Saline Township, Washtenaw County, Michigan"). `countCue` is where the narration gives the total, and `oneCue` where it singles out the odd one (the dots light up and the odd one is named then). A tally map that comes back later in the video gets `restCue` where the narration turns to all the others. Set `zoomOut` when the next scene is the odd one out, so the map closes in on it. When the narration rounds the total ("more than 40"), give `countAs` as it says it ("40+") so the counter on screen matches; otherwise null.
- lines: the boundaries that decide who collects a site's taxes or who gets a vote, like the school district or city limits a data center sits in, drawn from the Census Bureau's maps over a satellite view. Use it when the narration turns on which side of a line something sits. Give the site and one or two nearby points the narration names (a school, a town center). Use coordinates only where the brief gives them, otherwise a `query`. Then give the areas: each boundary that matters, named by the point that sits in it (`at`), with its name as the narration says it. Name both sides of the line that matters, never just one, so the map can't be read backwards. Tones: `accent` for the one the money or the vote goes to, `danger` for one that loses out, `plain` for the rest. A point's `note` is what the narration says it gets ("$0", "$4.4M/yr"), only when that number is said in this scene, with `noteCue` where it's said.

Every place, number and boundary must come from the brief and match the narration.

## The brief, for places and data

<brief>
{{brief}}
</brief>

## The map scenes

Each: [scene number] map, what's on screen, then its narration.

{{scenes}}
