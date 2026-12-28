---
name: fix-video
description: How to change a planned or rendered Everyday Case Study video by hand without the next pipeline run undoing it, and how to log each fix so repeats get fixed at the source. Use when applying a review's fixes, changing narration, swapping a shot, moving or dropping a tag, pinning a site, or any hand edit to media/<slug>/ files.
argument-hint: "[title words]"
---

# Fix a video

Each pipeline file is rebuilt from something upstream, so a hand edit in the wrong place is silently lost on the next run. Find the fix below, make it where it says, and log it.

## Before you start

- Back up every file you'll touch to `earlier/` as `<file>-<stamp>-before-<what>` (say `-before-review-5-fixes`).
- Do scene and narration fixes first, then tags: changing shots or narration makes the render plan the tags again.
- Batch the fixes, then render once.

## Where each fix goes

**Narration wording** (costs credits, so ask first):
- Change it in three places: the Notion page's Script (`editMarkdown` in `src/notion.mjs`), `narration.txt`, and `scenes.json` (each affected scene's `narration` and `sentences`).
- Then run `npm run voice`. Only changed paragraphs are paid for, and it refuses if `narration.txt` and `scenes.json` don't match.
- One-off edit scripts go in `media/.cache/fix-narration-N.mjs`.
- A word said wrong needs no new wording: respell it for the voice alone in `media/<slug>/say.json` (`{ "Louisville": "Louieville" }`), then `npm run voice`. Still credits, so ask.

**Cutting a sentence without re-voicing:**
- Add it to `edits.json`: `{ "cuts": [{ "from": "first words", "through": "last words" }] }`. The render splices it out of the voiced narration.
- Cut the sentences that only set it up too, and check the takeaway for anything that pointed back to it.
- Leave the text on the Notion page with a note saying it was cut.

**Restructuring scenes** (merge, split, change a scene's kind):
- Keep scene ids. Merge by moving `sentences`, and give a new scene the next free id.
- Check that every sentence is covered exactly once. Write it as `media/.cache/restructure-N.mjs`.
- Zero-length scenes are dropped at render.

**Footage:**
- `npm run footage -- "<words>" --redo=19,28` picks those scenes again.
- To set a pick by hand, copy an alternate into the entry's `pick`, and set the entry's `key` to the scene's current key: `JSON.stringify([visual, search, ...(change ? [change] : []), ...(photos ? [photos] : [])])`. Otherwise the next footage run re-picks it.
- A stand-in must say where it really is. Set `named: { "text": "HOQUIAM, WASHINGTON", "note": "File photo, 2026" }` on the `pick`, and on a second picture (`then`, with `hand: true` so the next run keeps it); in a photo set, `label` on the shot. These always show; a label planned by Claude may not. `low: true` in `named` puts it at the bottom left, off a sign at the top (on the shot itself in a photo set).

**An aerial site the map doesn't know** (a campus still being built):
- Set `site: { label, lat, lon }` on the scene, then `--redo=<id>`. The zoom ends on the coordinates and circles them (`size: 160`, in meters, for a tight circle on one store).
- One the map has but its name doesn't find (a park closed since, a name a hotel or car park shares): `site: { label, query }` with its street address, then `--redo=<id>`. It keeps the site's outline.

**A map or line chart, in `scenes.json`:**
- A pins map with `flat: true` skips the satellite pictures, for a place at the US border, where they stop.
- A line chart circles its highest point; `circle: 1` picks another (0 is the first).
- A closing map takes `stamp: { text, cue }` and `ask: { lat, lon, cue }` (a question mark over the dot nearest there).

**A chart bar the narration rounds** ("4.4 million" for 4.36):
- Give the point `cue`, words copied from the narration, so it lights when they're said.

**Tags, labels, logos and graphics over shots (`beats.json`):**
- Edit `raw` (`shot`, `kind`, `text`, `note`, `brand`, `cue`; for a graphic `graphic`, `place` and `spec`, its fields as a JSON string or object, from `src/graphics-catalog.mjs`), never `beats`. Every render rebuilds `beats` from `raw`.
- A graphic must pass the same checks as a planned one: numbers said in its shot (years anywhere), names named, quotes in the narration's words, sums that add up; on a page, document, map or photo set it goes `full`. A dropped one says why in `beats.json`'s `dropped`.
- A tag's number must be said in its shot, or it needs a `cue`. Photo sets take tags, not labels.
- When a shot's picture or narration changes, Claude plans `raw` again for that shot only (beats.json `shotInputs`, a hash per shot); the other shots keep their beats. Everything is planned again with `--beats`, or when the direction or the beats prompt changes (`base`). Your edits survive either: beats.json keeps Claude's own plan in `planned`, a beat you take out of `raw` is remembered in `removed` and kept out of every later plan, and a beat you add is carried over. Files from before 2026-12-07 have no `planned` yet, so after their next plan, check that your removals held.
- The code already drops time-phrase tags ("5 DAYS LATER"), a number the page already shows, and a third copy of the same tag.

**Page captures:**
- Recapture with `--redo`. Clutter rules (ads, chat boxes, tickers) are `hideClutter` in `src/website.mjs`.
- A document's highlight is only searched for when it has a `quote` (the page's own words); a PDF then opens on the page that has them.
- A paper trail floats the four records shown just before it. To name its chain instead, set `document.trail` to their scene ids, oldest first (`[83, 13]`).

**Meeting clips:**
- Use the `add-clip` skill.

## After the fixes

1. Render, then run `npm run review`. Look at the frames for each fix in `review/frames/` and `review/sheets/` before saying it's fixed.
2. Ask the reviewer to re-check only what failed.
3. You can't hear, so list the times for the owner to listen to.

## Log every fix

Append one line per fix to `media/<slug>/fixes.md` (start it with a heading if it's new):

```
- 2026-12-02 | review 4 | beats | hand | dropped the "1 YES" tag at 0:30 | repeated 0:04 and covered a label
```

The fields are: date | round | the stage that should have caught it | `hand` or `code: <file>` | what changed | why.

The stage is one of: brief, script, scenes, photos, clips, footage, aerial, website, beats, render, package.

Before logging, search the other videos' `fixes.md` (`grep -h "| <stage> |" media/*/fixes.md`). If the same problem is already there, mark the new line `(REPEAT: …)`. Then propose to the owner a prompt or code change that would stop it, naming the file. A repeated hand fix is a pipeline bug.
