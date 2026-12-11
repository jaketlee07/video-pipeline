---
name: plan-review
description: Checks an Everyday Case Study video's chosen pictures and on-screen numbers before the full render. Several plan-reviewer agents run in parallel (the pictures in stretches, plus the numbers against the brief), and the results merge into review/plan-review.md. Use it after npm run footage (and any clips or flyovers), before npm run render, or when the owner asks to check the footage.
argument-hint: "[title words]"
---

# Plan review, before the render

A wrong shot caught here costs a re-pick. Caught after the render, it costs another 20 to 30 minutes. This review is free: it runs on Claude Code agents, not the API.

1. **Build the sheets.** Run `npm run plan-sheet -- "<words>"` (free, under a minute). It writes `media/<slug>/review/plan/`: the pictures on numbered contact sheets, and `index.md`, which lists every scene with what's shown and said.
2. **Split the video.**
   - Read the first lines of `index.md` for the scene count.
   - Split the scenes into three stretches of about equal length, at scene boundaries. The first stretch should end near the one-minute mark or later, so one agent owns the whole hook.
3. **Run the passes at the same time.** In one message, launch four `plan-reviewer` agents:
   - **pictures**, one for each of the three stretches;
   - **numbers**, for the whole video.

   Give each the slug, its pass and its scene range. They write `review/plan-pictures-<range>.md` and `review/plan-numbers.md`.
4. **Merge.**
   - If `review/plan-review.md` exists, move it into `review/earlier/` with a timestamp first.
   - Write `review/plan-review.md`:
     - a verdict: render now, or fix first;
     - the **must** fixes, then should, then could, with duplicates removed;
     - each fix with its scene, time, sheet, the fix and what it needs.
   - Check a few of the agents' must findings against the sheet yourself before passing them on.
5. **Fix, then render.**
   - Apply the fixes that need **nothing** with the `fix-video` skill: re-picks with `npm run footage -- "<words>" --redo=<scenes>` (cents), or edits to `scenes.json`. Log each one in `fixes.md`.
   - Bring the owner the ones that need a download or a decision.
   - Then `npm run plan-sheet` again to see the re-picks, and `npm run storyboard` for the owner to see the key frames as the video will draw them (free), and render.

Tell the owner the verdict, the number of fixes made and anything waiting on them. Mention that this review costs no API money.
