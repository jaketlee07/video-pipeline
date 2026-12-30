# Everyday Case Study video pipeline

A faceless YouTube channel's videos, made by a chain of npm commands (README, "How a video moves"). Generated files live in `media/<slug>/`, which is gitignored. This repo is public.

## Start here

- `npm run status` (skill `video-status`): where every video is and what's next.
- `npm run weekly`: the snapshots and any due checks, run by hand once a week (no scheduled job, by the owner's choice).
- A whole video can be made from Claude Code: `npm run show` reads the Notion page, the owner sets the checkpoints with `! npm run go` and `! npm run approve`, `npm run hear` plays narration moments and `npm run watch` opens the render. The owner says when a video goes live and `npm run upload` puts it up then (`publish` skill); the end screen, an A/B test, pinning the comment and the comment replies happen in YouTube Studio, by the owner.
- Skills for the common jobs, in `.claude/skills/`:
  - `new-video`: run the stages, stopping at the owner's checkpoints.
  - `script-review`: before checkpoint 1, three script-reviewer passes (structure, delivery, truth) and a cold viewer, in parallel.
  - `plan-review`: before the full render, plan-reviewer agents in parallel on the picks (`npm run plan-sheet`) and the on-screen numbers.
  - `fix-video`: hand edits that survive the next run, and the fix log.
  - `add-clip`: meeting clips from official recordings.
  - `new-short`: a YouTube Short with its own script, from a video's story, ending in its own package folder.
  - `publish`: the upload package, and the Notion row afterwards.
  - `channel-review`: performance and competitor snapshots, test grades and lessons before each new video.
  - `checkup`: the checks after upload (48h, 7d, 28d), comments and replies to draft.
- `.claude/agents/youtube-reviewer.md`: the video review after each render and the channel review before each draft. Gemini watches each render as a second reviewer (`npm run gemini-review`), since it can see the video move and hear it; it also watches each new video pick (`src/gemini-watch.mjs`), listens to each cut meeting clip (`clips/check.json`) and judges the thumbnails in the mock feed (`npm run feed`).
- `.claude/workflows/review-fix.js`: one round of review, fix and check after each full render, when the owner asks for the loop. Its review is five specialists at once (picture, sound, facts, story, packaging), merged by youtube-reviewer.
- Graphics: the beats draw graphics from a library (`remotion/graphics/`, previewed with `npm run graphics`). The director, Gemini's render review and the scout propose new ones in `media/channel/graphics-proposals.md`; build one only with the owner's yes.
- Lean toward drawn scenes in videos and Shorts (the owner's call, 2026-12-28: more of them for now, not a must every time, and looked at again if the numbers don't change): plain figures acting out what people do and how things work, instead of repeating photos. The director lists them, new acts are drawn before the footage step with one yes, and the storyboard and review count them (`src/drawn.mjs`). There's no limit on graphics as long as each adds something, and every number, bar and date lands on the word that says it (`partTimes` in `src/beats.mjs`).
- `.claude/agents/scout.md`: once a week, after `npm run weekly`, it looks for what the pipeline doesn't do yet and writes proposals to `media/channel/scout.md`. Nothing gets built without the owner's go.
- Claude Code agents bill to the owner's subscription; the npm stages bill the API. `npm run costs` shows which API calls cost the most. `claude-models.json` sets the model for each kind of call. Move a call to a cheaper model only after `npm run model-test` shows it holds up.
- `docs/YouTube-Automation-Guide-Book.md` explains why things are the way they are.
- `channels/everyday-case-study/style.md`: the channel's style guide, which every step reads. `channel.json` beside it holds the channel's name and niche.

## Rules

- The owner decides the topic, approves the script (checkpoint 1), watches the render (checkpoint 2) and says when it goes live. Never set those Notion statuses yourself, and never run `npm run go` or `npm run approve`: the owner types those, with `!`. Run `npm run upload` only with the time (`--at`, `--now` or `--private`) the owner named in that conversation.
- Ask before spending ElevenLabs credits or downloading recordings and photos. Say the cost first.
- Keep every version while a video is being made: copy a file to `earlier/` before changing it by hand. Once it's on YouTube, `npm run tidy -- --go` moves its old cuts (video and audio only) to the Trash; their text stays.
- Nothing private in git: keys, the channel's own analytics figures, anything in `.commit-guard`. The pre-commit hook (`scripts/commit-guard.mjs`, turned on with `git config core.hooksPath .githooks`) checks. Never skip it with `--no-verify`.
- Commit only when the owner asks.
- Keep `src/prompts/` channel-neutral: craft and options to choose from, not examples copied from our own videos. What's specific to a channel (its lanes, voice, packaging, look) goes in its style guide.
- You can't hear audio. List the times for the owner to listen to.
- Log each hand fix in `media/<slug>/fixes.md` (`fix-video` skill).
- After changing timing code (`src/inserts.mjs`, `src/beats.mjs`, `src/script.mjs`), run `npm test`. After changing anything in `remotion/`, run `npm run test:render` (`--update` only when the change was meant). After changing a Short's code (`src/short*.mjs`, `src/subjects.mjs`), run both.
