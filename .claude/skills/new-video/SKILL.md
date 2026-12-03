---
name: new-video
description: Takes an Everyday Case Study video from a Notion row to a render that's ready to upload, one stage at a time, stopping at the owner's two checkpoints. Use when the owner wants to start, continue or "keep going on" a video, or asks what to do next on one.
argument-hint: "[title words]"
---

# New video

The pipeline is a chain of npm commands (README, "How a video moves"). Your job is to run the right one next, read what it prints, and stop where the owner decides. Start every time with `npm run status -- "<title words>"` (or `npm run status` to find the video), and pick up from its **Next** line.

## The owner decides (never do these yourself)

- **The topic.** The owner marks a Notion row Go. You can suggest from `npm run ideas`.
- **Checkpoint 1.** After the draft, the owner fact-checks the brief, reads the script and sets the row to Approved.
- **Checkpoint 2.** The owner watches the render with the review beside them.
- **Spending.** Before anything that spends ElevenLabs credits (`voice`, `sfx`, `music:library`), say what it will cost and wait for a yes. About 1 credit per character of narration; a re-voice only pays for changed paragraphs. Claude API steps are fine as part of a stage the owner asked for; say what they cost afterwards (status adds it up).
- **Downloads** of recordings or photos: name the file, the source and the size, and ask, unless the owner has already delegated the choice for this video.
- **Uploading** to YouTube. The pipeline can't upload; the owner does it from `package/upload.txt`.

## Stages

1. **Channel review first.** `npm run draft` refuses to start without a recent one. If status says it's missing or stale, use the `channel-review` skill.
2. **Draft:** `npm run draft -- "<words>"` (row on Go). Writes the brief and script into the Notion page and sets Script Ready. Then stop: checkpoint 1.
3. **Scenes:** `npm run scenes -- "<words>"` (row on Approved). Writes `scenes.json` and `narration.txt`.
4. **Voice:** ask first (credits), then `npm run voice -- "<words>"`. It ends with the narration check (`npm run listen`): list the flagged moments with their times for the owner to hear. You can't hear audio, so never say the narration sounds right.
5. **Real people and voices,** when the story has them: approved photos in `photos/sources.json`, then `npm run library`; meeting clips with the `add-clip` skill.
6. **Footage:** `npm run footage -- "<words>"` (about $0.90). Optional Earth Studio flyovers: `npm run earth` (the owner renders the project in Earth Studio).
7. **Render:** `npm run render -- "<words>"`, 20 to 30 minutes, so run it in the background. `--preview 120` renders 30 s from 2:00 to check one spot.
8. **Review:** `npm run review -- "<words>"`, then the **youtube-reviewer** agent (video review). Fix what it lists with the `fix-video` skill, render again, and have the reviewer re-check what failed. Then checkpoint 2.
9. **Publish:** the `publish` skill.

## Always

- Keep every version until the video is published (then `npm run tidy` clears the old cuts' video and audio; see the `publish` skill). A file you're about to change by hand gets a copy in `earlier/` first (`keepEarlier` in `src/paths.mjs`, or a copy named `<file>-<stamp>-before-<what>`).
- Facts are sourced. A claim that turns out unconfirmed is cut (`edits.json`) or fixed, never left in.
- The channel's rules are in `.claude/agents/youtube-reviewer.md` ("Its rules") and `src/prompts/channel.md`. The owner's rules win over any lesson or review.
- Anything about another project in this session is misrouted: ask before acting.
