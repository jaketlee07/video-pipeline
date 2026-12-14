---
name: add-clip
description: Adds a short clip of a real person from an official meeting recording (public comment, a hearing, a vote) to an Everyday Case Study video, with clean edges and correct captions. Use when the owner wants real voices, a meeting clip, or a review asks for one.
argument-hint: "[title words]"
---

# Add a meeting clip

## Where recordings may come from

- Only **official** recordings: the city's or county's own video host, the town's own YouTube channel when that's the only copy (yt-dlp), or a company's own webcast on its investor page (an earnings call). A webcast that asks for a registration is the owner's to fill in; then the replay's file can be found in the page (Claude in Chrome).
- If YouTube asks to confirm you're not a bot, **stop** and tell the owner. Never get around it.
- Downloads need the owner's OK (file, source, size) unless they've delegated the choice for this video.
- Files go in `media/<slug>/recordings/`.

## Steps

1. `npm run clips -- "<words>" --transcribe` (Whisper on this Mac, free).
2. `npm run clips -- "<words>" --suggest` (Claude) writes `clips/suggested.json`.
3. Copy the chosen clips into `clips/sources.json`. Fields (header of `src/clips.mjs`):
   - `id`, `recording`, `from`, `to` (recording seconds; 0.3 s of room is added each side);
   - `speaker`: a public official's name, or `null`. Residents are shown **by role only, never by name**;
   - `role`, `where` ("Fargo City Commission · Aug 4, 2025"), `source` ("City of Fargo");
   - `after`: words copied exactly from the narration, which the clip plays after;
   - `replace`: the narration's own reading of the same words, skipped when the clip plays, or `null`;
   - `skip: [[a, b]]`: stretches inside the clip to leave out (a dropout, an aside);
   - `snap: false`: keep `to` exactly, instead of moving it into the next quiet;
   - `crop: [x, y, w, h]`: the part of the frame to keep, as shares of it, when the recording has captions or a logo burned in (ours would sit over them). Keep it 16:9: `[0.06, 0, 0.88, 0.88]` drops the bottom 12%;
   - `picture`: for a recording with sound only (an earnings call), the still shown while it plays, such as the call's own title slide set to the right on the dark ground, so the white name label at the top left stays readable;
   - `captions: [[start, end, "word"], …]`: hand-checked captions in recording seconds, for when Whisper misses words (roll calls).
4. Cut: `npm run clips -- "<words>"`.

## Check the edges (Whisper's word times drift on recordings)

- Transcribe the **cut** clip blind (`transcribe` from `src/listen.mjs`) and compare it with what you meant to keep. Stray words at either edge mean the edge is wrong.
- Place edges and skips in silence. Measure the energy in 10 ms windows with ffmpeg (`astats` with `ametadata=mode=print`; don't pass `-v error`, which hides the output).
- If a word can't be cut cleanly, keep it and caption it. Change the narration around it (for example, drop a doubled "But") rather than clip a word in half.
- Every spoken word in the kept audio gets a caption.
- End about 0.8 s after the last word, in the quiet before the next one (`snap: false` with `to` set by hand when the snap lands sooner). Less feels like the speaker is cut off (the owner, Dec 5, 2026). When the next word comes sooner, keep what quiet there is.

## Then

- Render, and check the frames around each clip: the picture behind it shouldn't flash back after it ends.
- List each clip's time for the owner to **listen** to. You can't hear, so never say a clip sounds right.
- Credit the recording's source in the description (the package step reads `source`).
- Log the change in `fixes.md` if it was a fix (`fix-video` skill).
