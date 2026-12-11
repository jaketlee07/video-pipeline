---
name: new-video
description: Takes an Everyday Case Study video from a Notion row to a render that's ready to upload, one stage at a time, stopping at the owner's two checkpoints. Use when the owner wants to start, continue or "keep going on" a video, or asks what to do next on one.
argument-hint: "[title words]"
---

# New video

The pipeline is a chain of npm commands (README, "How a video moves"). Your job is to run the right one next, read what it prints, and stop where the owner decides. Start every time with `npm run status -- "<title words>"` (or `npm run status` to find the video), and pick up from its **Next** line.

## The owner decides (never do these yourself)

- **The topic.** The owner marks a row Go after reading its pitch, in Notion or by typing `! npm run go -- "<words>"` in Claude Code. You can suggest from `npm run ideas` and pitch the ones the owner names.
- **Checkpoint 1.** After the draft, the owner checks the claims log, fact-checks the brief, reads the script and sets the row to Approved (in Notion, or `! npm run approve -- "<words>"`).
- **Never run `npm run go` or `npm run approve` yourself.** When the owner says "go" or "approve it" in chat, give them the line to type, with the `!`.
- **Checkpoint 2.** The owner watches the render with the review beside them. `npm run watch -- "<words>"` opens it in QuickTime (`--at=2:13` jumps there).
- **Spending.** Before anything that spends ElevenLabs credits (`voice`, `sfx`, `music:library`), say what it will cost and wait for a yes. About 0.45 credits per character of narration (the Buc-ee's video: 5,984 for 13,598 characters, 2026-12-10); a re-voice only pays for changed paragraphs. Claude API steps are fine as part of a stage the owner asked for; say what they cost afterwards (status adds it up).
- **Downloads** of recordings or photos: name the file, the source and the size, and ask, unless the owner has already delegated the choice for this video.
- **Uploading** to YouTube. The pipeline can't upload; the owner does it from `package/upload.txt`.

## Stages

1. **Pitch:** `npm run pitch -- "<words>"` (an Idea row, about $1.50). Five angles on the idea, each a different kind of video, then the material check and the package for the best one, before the script. Tell the owner the angles with their verdicts, then the packaged angle's verdict, material ratings, titles, the clickbait titles (with which need checking first) and first 15 seconds, and what to check before Go. For another angle, `npm run pitch -- "<words>" --angle=N` (about $0.20) packages it from the same material. Then stop: the owner decides whether to mark it Go. A weak verdict is a reason to skip the topic, so say so plainly. `npm run show -- "<words>" pitch` prints the whole Pitch.
2. **Channel review.** `npm run draft` refuses to start without a recent one. If status says it's missing or stale, use the `channel-review` skill.
3. **Draft:** `npm run draft -- "<words>"` (row on Go; the hook round and claims log add about $1). The brief backs the pitch, the hook round picks the opening, and the claims log goes on the page. Then run the `script-review` skill (free, a few minutes): structure, delivery and truth passes and a cold viewer, in parallel, merged into `review/script-review.md`. Tell the owner the brief's **Package check** line (if the evidence doesn't back the pitch, the titles must change), the hook the critic chose, every ❌ claim, and the script review's verdict and must fixes with their suggested wording. Then stop: checkpoint 1.
   - After the owner edits the script, `npm run claims -- "<words>"` checks only the changed paragraphs.
   - **Checkpoint 1 in Claude Code,** when the owner wants it here rather than in Notion: show the ❌ and ⚠️ claims (`npm run show -- "<words>" claims`) and whatever part of the page they ask for (`script`, `brief`, `hooks`). To edit, `npm run show -- "<words>" script --save`, change `media/<slug>/script-edit.md` with them (Edit, so they see each change), then `npm run draft -- "<words>" --from-file=media/<slug>/script-edit.md`: a new draft on the page, the one before kept, and only the changed paragraphs' claims checked again. Then they type `! npm run approve -- "<words>"`.
4. **Direction, then scenes:** `npm run scenes -- "<words>"` (row on Approved). It runs the creative director first (`npm run direction`, about $0.30) when there's no `direction.md`, then writes `scenes.json` and `narration.txt`. Tell the owner the direction's structure, signature visual, tests, its **look** and runner-up, and any **new device** it proposes. Show the look with `npm run look -- "<words>" --looks=<pick>,<runner-up>` (free; until this video is rendered it uses the newest render's moments) and read the sheet; the owner may switch it (`look.id` in `direction.json`). A new device is code to write (in `remotion/scenes/` and the stage that fills it): describe the build and its size, and build it only with the owner's yes, before the render. To preview a direction before approval, `npm run direction -- "<words>" --dry`.
5. **Voice:** ask first (credits), then `npm run voice -- "<words>"`. It first brings the claims log up to date and stops while any claim is ❌: show the owner those claims, and never add `--skip-claims` unless the owner says they've checked them. It ends with the narration check (`npm run listen`): list the flagged moments with their times for the owner to hear. `npm run hear -- "<words>"` plays them through the owner's speakers (`--only=N` for one, `--at=2:13` for any time of the render): run it only when they ask, since it plays out loud, or give them the `!` line. You can't hear audio, so never say the narration sounds right.
6. **Real people and voices,** when the story has them: approved photos in `photos/sources.json`, then `npm run library`; meeting clips with the `add-clip` skill.
7. **Footage:** `npm run footage -- "<words>"` (about $0.90). Optional Earth Studio flyovers: `npm run earth` (the owner renders the project in Earth Studio).
8. **Plan review,** before the render: the `plan-review` skill (free). Contact sheets of every pick (`npm run plan-sheet`), then plan-reviewer agents in parallel on the pictures in stretches and on the numbers against the brief. Fix the wrong shots and numbers it finds now, while they cost a re-pick rather than a render.
9. **Render:** `npm run render -- "<words>"`, 20 to 30 minutes, so run it in the background. `--preview 120` renders 30 s from 2:00 to check one spot.
10. **Review:** `npm run review -- "<words>"`, then the **youtube-reviewer** agent (video review). Fix what it lists with the `fix-video` skill, render again, and have the reviewer re-check what failed. Then checkpoint 2.
   - **Gemini watches and listens to every render before the owner does** (the owner's rule, 2026-12-11): after each full render, run `npm run gemini-review -- "<words>"` (the whole video with its sound, about $0.30) and `npm run music-check -- "<words>"` (about $0.08), and fold their spots into the reviewer's re-check. Never hand the owner a render Gemini hasn't seen, and say what both found when you do.
   - When the owner asks for the loop, run the saved **review-fix** workflow instead, with args `{ video: "<words>", round: N }`. It does one round: five specialist reviewers at once (picture, sound, facts on screen, story and pacing, packaging) merged into one review, then fix what needs nothing, then check each fix. Render in full between rounds (in the background), and stop after three rounds or when nothing doable is left. Bring the owner its waiting list (credits, ears, downloads, decisions) and its cost.
11. **Publish:** the `publish` skill.

## Always

- **Long stages run in the background:** render, footage, voice (after the yes) and the full renders between review-fix rounds. When one finishes and the next step is the owner's (a checkpoint, a credit OK, moments to hear, a fix that needs them, a failure), send a push notification (PushNotification) that leads with what's waiting, e.g. "Mall render reviewed: watch it, 2 fixes need your ears", in case they've stepped away. Not for routine progress, and not while they're clearly at the terminal.
- Keep every version until the video is published (then `npm run tidy` clears the old cuts' video and audio; see the `publish` skill). A file you're about to change by hand gets a copy in `earlier/` first (`keepEarlier` in `src/paths.mjs`, or a copy named `<file>-<stamp>-before-<what>`).
- Facts are sourced. A claim that turns out unconfirmed is cut (`edits.json`) or fixed, never left in.
- The channel's rules are in `.claude/agents/youtube-reviewer.md` ("Its rules") and its style guide, `channels/everyday-case-study/style.md`. The owner's rules win over any lesson or review.
- Anything about another project in this session is misrouted: ask before acting.
