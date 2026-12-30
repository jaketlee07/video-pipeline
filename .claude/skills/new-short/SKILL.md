---
name: new-short
description: Makes a YouTube Short for Everyday Case Study from a video's story, start to finish - its own script, the owner's approval, the voice, pictures that change every few seconds, the checks, and a package to upload from. Use when the owner asks for a Short, wants to continue one, or sends a Short's link after uploading it.
argument-hint: "[video words] [short name]"
---

# A Short

A Short is made as a Short. It has its own script and its own full-screen vertical pictures, and it isn't a clip of the long video. Everything is in `media/<slug>/shorts/<name>/`. `npm run status` shows where each one is.

The first one, `media/why-does-buc-ees-keep-suing-over-cartoon-animals/shorts/moose/`, is the model. The owner liked it as it was (2026-12-16).

The owner approves the script and the credits, watches the Short, and says when it goes live. Don't do any of those for them. Upload it only at the time the owner names in that conversation (step 6), or they upload it by hand.

## 1. The script

Read the video's `claims.md`, `brief.md` and narration, the **Shorts** section of `channels/everyday-case-study/style.md`, and the **Shorts** section of `src/prompts/lessons.md`: what our own Shorts' numbers have taught. Where a measured lesson and the guides below disagree, follow the lesson.

Pick **one question** from the story, not a summary of it. The best one has something odd to look at in its first second, and an answer that turns.

What the Shorts that did well had in common (24 Shorts studied in December 2026, from big channels and small ones). These are guides, not rules:

- **The first sentence** names the conflict in about 14 words, with no greeting and no set-up.
- **The question** stays open until near the end. Every few seconds something makes it stronger: a new case, a number, a "but".
- **The last line** answers it, and lands on its strongest word. It can lead back into the first line, so the Short loops.
- **Length:** 30 to 55 seconds, about 85 to 145 words for this narrator (about 160 words a minute in the first Short).

Write it for the ear, in short paragraphs with a blank line between, since each paragraph is voiced on its own. Two names that sound alike need a word that tells them apart.

Say only what `claims.md` marks ✓, at the same strength. Keep a list of each line's source: it goes in `upload.json` later.

Then run two readers at the same time, free:
- `script-reviewer`, pass **truth**: give it the slug and the path to `script.txt`;
- `cold-viewer`: give it only the path to `script.txt`.

Fix what they find. Save the script as `shorts/<name>/script.txt`, copying any earlier version to `earlier/` first.

**Stop here.** Show the owner the script, what opens it on screen, and the voice cost: about 0.4 credits a character in the first Short (328 for 141 words). Wait for a yes to both.

## 2. The voice

`npm run short -- <slug> <name> --voice`. To change a line later, edit its paragraph: only that paragraph is paid for again, and it needs a new yes.

## 3. The pictures

Use what the long video already has: `photos/library.json`, `footage.json` and the `footage/` folder. Look at each picture before you use it. Ask before downloading any more.

Write `shots.json`: `{ "music": { "track": "curious/1-paper-trail.mp3", "from": 8 }, "shots": [...] }`. Each shot has a `kind`, its `picture`, what to show `of` it in plain words ("the round beaver sign"), and the `cue` it starts on. The kinds and what each takes are in `KINDS` in `src/short-plan.mjs`. `media/channel/reference/short/shots.json` uses nearly all of them.

- **The first picture** is the oddest or most striking real thing in the story, filling the frame, with three to five words on it. It should make sense with the sound off.
- **Something new every 2 to 4 seconds,** landing on the word that names it.
- **Show the thing being named.** Never another place, year or company standing in for it.
- **Lean toward drawn scenes** (the owner's call, 2026-12-28; not a must): plain figures for the steps and actions no photo shows, often about a third of the shots. Write them in `shorts/<name>/drawn.jsx` from the figures in `remotion/graphics/figures.jsx` (1080 × 1920, everything between 500 and 1070 down), then `npm run short:draw -- <slug> <name>` draws each to `drawn/<id>.jpg` and records it as our own. Draw an action as two or three states and cut between them on their words with `"move": "hold"`. In `shots.json` use `"box": [0, 0, 1, 1], "fill": 1`, and put words in `label`, since a `title` lands on the drawing. `media/channel/reference/short/drawn.jsx` is the example.
- **A question on screen** (an empty circle, a "?") keeps the viewer waiting for what fills it.
- **Music:** no drums. `music-library.json` describes the tracks, and the build refuses one with drums.

Then:

1. `npm run short -- <slug> <name> --plan`, and fix what it lists.
2. Check every word written on screen, in `plan.md`, against `claims.md`. Read each alone, as someone with the sound off would. "BUC-EE'S SUED" can mean Buc-ee's was the one sued.
3. `npm run short -- <slug> <name> --stills`, then look at `stills/sheet.jpg`. If a shot is centred on the wrong thing, name it better, or correct its box in `subjects.json`.

## 4. Render and check

1. `npm run short -- <slug> <name>`.
2. `npm run short -- <slug> <name> --check`: Gemini watches it before the owner does. Fix what's right in `check.md`, and render again. Don't chase its score.
3. Log each fix in the video's `fixes.md`, as in the `fix-video` skill.

You can't hear it. List the times for the owner to listen to: names that sound alike, anything Gemini heard, and the music under the first line.

## 5. The package

Write `upload.json`: `title` (four to eight words, as true as the script), `otherTitles`, `description` (two or three sentences that also say how the story stands now), `hashtags` (three to five, the subject's name first, each something the Short is about: YouTube can remove a video for unrelated ones), and `sources` (what each line rests on, with links). `credits` adds lines, such as a photographer named in a caption. `pinned` is a comment to pin.

Write `thumbnail.json`: one shot as `props.json` writes them (`file`, `from`, `to`, `parts`), with no cues. Then `npm run short -- <slug> <name> --thumbnail` draws it. It shows on the channel's Shorts tab and in search, small, so:

- One bright, recognizable picture, two to six big words, and one stamp or label. Say something the title doesn't.
- Keep the words and stamps between 285 and 1635 down the 1920: YouTube can crop to 4:5.
- Read the words alone, small, as a stranger. "WALMART GONE IN 20 MONTHS" sounds like the whole company.
- No share-alike photos (the step refuses them), and a company's logo needs the owner's yes.

Then `npm run short -- <slug> <name> --package`. The folder to upload from is `shorts/<name>/package/`. Read its `upload.txt` before handing it over.

## 6. The upload, and after

When the owner names a time: `npm run upload -- "<words>" --short=<name> --dry`, then the same with `--at="YYYY-MM-DD HH:MM"` (this Mac's time zone; say the day and time back as it prints them), `--now` or `--private`. Put it up no earlier than the full video, since its related video points there. It sends everything from the Short's `upload.txt`, thumbnail included, and notes the link (the `--up` step). Tell the owner what it lists for Studio: the related video, and once it's public, `--comment` to post the pinned comment for them to pin.

When the owner uploads it by hand and sends the link, run `npm run short -- <slug> <name> --up=<link>`. `npm run performance` then lists it under Shorts, apart from the full videos. Judge it there against the other Shorts, by the share who stayed and the average view. The report also shows which shot and line people left on, and the channel review turns that into the Shorts lessons the next script starts from.
