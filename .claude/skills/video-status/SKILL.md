---
name: video-status
description: Where each Everyday Case Study video is, what comes next and who does it, and what a video has cost so far. Use when the owner asks for status, "what's next", where a video is, what's left, or what something cost.
argument-hint: "[title words]"
---

# Video status

`npm run status` is read-only: it looks at `media/<slug>/` and the Notion row and runs nothing.

1. Run it:
   - `npm run status`: every video under way with its next step, the latest videos on YouTube, whether the channel review is recent enough to start a new video, and how many ideas wait in Notion.
   - `npm run status -- "<title words>"`: one video, stage by stage.
2. Read the marks: `✓` done, `!` out of date (an input changed after the stage ran, and the line names which), `·` not yet, `–` not used by this video.
3. Tell the owner, briefly:
   - where the video is, and anything out of date;
   - the **Next** line, and who it's for (the owner, or Claude);
   - what it has spent, from `runs.jsonl`. That counts API calls only (Claude and ElevenLabs); work done in a Claude Code chat isn't counted, so say so if they ask about total cost;
   - how many fixes are logged in `fixes.md`, if any.
4. Don't run the next step unless asked. If it spends ElevenLabs credits (voice, sound effects, music), give the estimate and wait for a yes.

When a stage looks wrong (marked done but the file is stale, or the other way round), the rules are in `src/status.mjs` (`stages()`): say what you see rather than guessing.
