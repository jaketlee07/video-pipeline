# video-pipeline

The automation behind **Everyday Case Study**, a faceless YouTube channel of case studies on how the world really works: business, technology, cities, history and the news, one real story at a time.

A video moves through a chain of `npm run` commands:
- Claude researches it, writes it and plans every shot;
- an ElevenLabs voice narrates it;
- Remotion renders it.

A Notion table is the control panel: each video is a row, and its Status says where it is. The owner makes four calls the pipeline never makes: the topic, the script, the final watch, and the upload.

## Start here

- **`npm run status`** shows where every video is, what comes next and who does it.
- **In Claude Code**, the skills do the common jobs: `/new-video`, `/video-status`, `/checkup`, `/publish`, `/channel-review`, `/fix-video`, `/add-clip` and `/new-short`. They're listed [below](#working-in-claude-code).
- **Once a week,** run `npm run weekly`.
- **Without leaving Claude Code:** `npm run show` prints the pitch, claims or script, you set the checkpoints with `! npm run go` and `! npm run approve`, `npm run hear` plays the narration moments to check, and `npm run watch` opens the render. You say when it goes live and `npm run upload` puts it up at that time; the end screen, an A/B test, pinning the comment and the comment replies happen in YouTube Studio.

## How a video moves

```mermaid
flowchart TD
  idea["Idea in Notion"] --> pitch["npm run pitch<br/>five angles, material check, titles, thumbnails, first 15 s"]
  pitch --> go{{"You: mark it Go<br/>in Notion, or ! npm run go"}}
  go --> draft["npm run draft<br/>brief, hook round, script, claims log"]
  draft --> scriptreview["/script-review<br/>four readers in parallel, free"]
  scriptreview --> approve{{"You: check the claims, edit, approve<br/>checkpoint 1: in Notion, or ! npm run approve"}}
  approve --> scenes["npm run scenes<br/>creative director, then the scene plan"]
  scenes --> voice["npm run voice<br/>credits, with your OK"]
  voice --> footage["npm run footage"]
  footage --> planreview["/plan-review<br/>picks and numbers, before the render, free"]
  planreview --> storyboard["npm run storyboard<br/>key frames on one page, free"]
  storyboard --> render["npm run render"]
  render --> review["review-fix workflow<br/>five specialists, up to three rounds"]
  review --> watch{{"You: watch it<br/>checkpoint 2"}}
  watch --> package["npm run package, npm run feed"]
  package --> upload{{"You: upload"}}
  upload --> after["npm run tidy, then checks at 48 hours, 7 days, 28 days"]
```

0. **Before each new video:** `npm run weekly` (or `npm run performance` and `npm run competitors`), then the channel review (`/channel-review`). It grades the last videos' tests and rewrites `src/prompts/lessons.md`, whose sections each stage reads. `npm run draft` won't start without a recent review.
1. **Pitch:** `npm run pitch -- "<title words>"` on an idea. Read the **Pitch** on its Notion page: five angles on the idea (each a different kind of video), then for the best one its best title and thumbnail as a pair, two or three alternative pairs, the first 15 seconds, a verdict and the material found. For another angle's package, `npm run pitch -- "<title words>" --angle=2`. If it's worth making, set the row to **Go**. From Claude Code: `npm run show -- "<title words>" pitch` prints the Pitch, and you type `! npm run go -- "<title words>"`.
2. **Draft:** `npm run draft`. The research backs the pitch, a critic picks the best of four hooks, and the script and its claims log go on the page. Then `/script-review` in Claude Code reads it four ways at once (structure and retention, whether it sounds human, whether any line claims more than the sources, and a cold viewer who hears only the narration) and writes `review/script-review.md` with suggested edits.
3. **Checkpoint 1:** on the page, start with **Claims** (every ❌ and ⚠️, with what the brief says). Fact-check the brief's key numbers and quotes, and edit the script freely.
   - A paragraph starting `[pause]` gets a beat of silence.
   - To open differently, paste a hook from **Other hooks**.
   - `npm run claims` re-checks what you changed. Then set the row to **Approved**.
   - A new take from the brief: `npm run draft -- "<title words>" --script-only` (about $0.50). The old script is kept on the page as an earlier draft.
   - A script edited outside Notion: `--from-file=edited.md`.
   - From Claude Code: `npm run show -- "<title words>" claims` (or `script`, `brief`, `hooks`) prints that part of the page; `npm run show -- "<title words>" script --save` writes the script to `script-edit.md` for Claude Code to edit with you, and `npm run draft -- "<title words>" --from-file=media/<video>/script-edit.md` puts it back. Then type `! npm run approve -- "<title words>"`. It lists any ❌ claims left first.
4. **Scenes:** `npm run scenes`. The creative director writes `direction.md` first; read it and edit anything. A new visual device it proposes gets built before the render, with your OK.
5. **Voice:** `npm run voice`, which spends ElevenLabs credits (Claude Code asks you before running it). Then play the moments the narration check lists (`npm run hear` plays them). To fix a misread, respell the word in the script and run `scenes` and `voice` again; only that paragraph is paid for.
6. **Real people and voices,** when the story has them: approved photos with `npm run library`, and meeting clips with `npm run clips`.
7. **Footage and render:** `npm run footage` (about $0.90). Then `/plan-review` checks every pick and on-screen number on contact sheets (`npm run plan-sheet`) before `npm run render` (20 to 30 minutes), so a wrong shot costs a re-pick rather than a render. `npm run storyboard` shows you about 20 key frames on one page first, as the video will draw them, each with its time and the line said over it (free, under a minute): say which to change by number.
8. **Review:** `npm run review` and the youtube-reviewer agent, or the **review-fix** workflow for up to three rounds of review, fix and check. Fixes that need credits, your ears or your judgment come back to you as a list.
9. **Checkpoint 2:** watch the render with the review beside you. `npm run watch` opens it in QuickTime (`--at=2:13` to jump), and `npm run hear -- "<title words>" --at=2:13` plays a moment's sound.
10. **Package:** `npm run package`, then `npm run feed` to see the thumbnails among real ones, with Gemini's read of them in `package/feed/gemini.md`. At least one of the three thumbnails is bold: a face-off, a company's logo, a person cut out of one of the video's photos, a red stamp, a big number, the video's own chart or a quote, each claim matched to the narration. Then `npm run upload` puts it up at the time you name (`--at`, `--now`, or `--private` to check it in Studio first), from `package/upload.txt`; or upload by hand, following it top to bottom.
11. **After upload:** `/publish` records the link in Notion and adds the video's tests. `npm run tidy -- --go` frees the disk, and the checks run at 48 hours, 7 days and 28 days (`npm run weekly` or `/checkup`).

## Commands

One line each here. Each command links to [everything it does](docs/Commands.md).

### Every week, and before each video

| Command | What it does | Cost |
| --- | --- | --- |
| [`npm run weekly`](docs/Commands.md#npm-run-weekly) | Both snapshots below, plus any check after upload that's due. Run it by hand once a week. | Free |
| [`npm run status`](docs/Commands.md#npm-run-status) | Where every video is, what's next and who does it, and what each has cost. | Free |
| [`npm run performance`](docs/Commands.md#npm-run-performance) | A snapshot of the channel's analytics, with each retention drop lined up against what was said and shown. | Free |
| [`npm run competitors`](docs/Commands.md#npm-run-competitors) | The competitor watch: recent hits, the fastest risers and rising smaller channels. | Free |

### Picking a topic

| Command | What it does | Cost |
| --- | --- | --- |
| [`npm run ideas`](docs/Commands.md#npm-run-ideas) | Topics from the videos that beat their own channel's usual; `--add` puts them in Notion as Idea rows. | Claude, about $0.10 |
| [`npm run demand`](docs/Commands.md#npm-run-demand) | How recent videos on an idea's exact subject did: how many, their median views, small channels breaking out. A description, not a forecast. | Free |
| [`npm run pitch`](docs/Commands.md#npm-run-pitch) | Before Go: which way to tell it, is the real material there, and can it win the click? Five angles, then for the best one the best title and thumbnail pair and two or three alternatives, borrowed from what's winning, the first 15 seconds and a verdict (`--angle=N` for another). | Claude, about $1.50 |
| [`npm run go`](docs/Commands.md#npm-run-go--npm-run-approve) | You mark the topic Go from a terminal (typed with `!` in Claude Code), after it shows the pitch's verdict. | Free |

### The script (checkpoint 1)

| Command | What it does | Cost |
| --- | --- | --- |
| [`npm run draft`](docs/Commands.md#npm-run-draft) | The brief (backing the pitch), the hook round, the script and the claims log, on the row's Notion page. | Claude; the hook round and claims add about $1 |
| [`npm run claims`](docs/Commands.md#npm-run-claims) | Every number, quote and decision in the script checked against the brief. Voicing stops on a ❌. | Claude, about $0.50, then cents |
| [`npm run show`](docs/Commands.md#npm-run-show) | Prints a part of the Notion page (pitch, brief, script, claims, hooks), the direction or the review; `--save` puts the script in a file to edit, `--timed` numbers its paragraphs with when each is heard. | Free |
| [`npm run approve`](docs/Commands.md#npm-run-go--npm-run-approve) | You approve the script from a terminal (checkpoint 1, typed with `!`), after it lists any ❌ claims left. | Free |

### Planning, voice and pictures

| Command | What it does | Cost |
| --- | --- | --- |
| [`npm run direction`](docs/Commands.md#npm-run-direction) | The creative director: this video's structure, opening, signature visual, mix, 3D shot, tags, graphics, music, tests and look, and any new graphic to propose. | Claude, about $0.30 |
| [`npm run scenes`](docs/Commands.md#npm-run-scenes) | Tidies your script edits, then plans every scene: what's on screen and when. | Claude |
| [`npm run photos`](docs/Commands.md#npm-run-photos) | Adds photo sets to a plan: a person with name and role, two side by side, prints, a sequence. | Claude |
| [`npm run voice`](docs/Commands.md#npm-run-voice) | The narrator reads the script, with the timing of every word. Checks the claims log first. | ElevenLabs, about 1 credit a character |
| [`npm run listen`](docs/Commands.md#npm-run-listen) | Checks the narration says what the script says, and lists the moments to hear. | Claude, about $0.03 |
| [`npm run voice-check`](docs/Commands.md#npm-run-voice-check) | Gemini listens to the narration and flags rushed, flat or badly paused spots, with times and fixes; `--takes` ranks takes of the same text. | Free (Gemini free tier) |
| [`npm run music-check`](docs/Commands.md#npm-run-music-check) | Gemini listens to the music under the narration: whether each part's mood fits, and where the music covers a word or a change jars. |
| [`npm run hear`](docs/Commands.md#npm-run-hear) | Plays the moments the narration check flagged, or any time of the render, through your speakers. | Free |
| [`npm run library`](docs/Commands.md#npm-run-library) | A video's own real photos (approved by hand), for people and events no free library has. | Free |
| [`npm run clips`](docs/Commands.md#npm-run-clips) | Real voices from official meeting recordings: transcribe, suggest, cut, caption. | Free; Claude for `--suggest` |
| [`npm run footage`](docs/Commands.md#npm-run-footage) | Finds every picture: real places from above, maps, documents, web pages, photos and stock. | Claude, about $0.90 |
| [`npm run earth`](docs/Commands.md#npm-run-earth) | Optional 3D flyovers from Google Earth Studio, rendered by you. | Free |

### Sound

| Command | What it does | Cost |
| --- | --- | --- |
| [`npm run music`](docs/Commands.md#npm-run-music) | Just the background music, with a preview mix to listen to. The render does this too. | Claude, about $0.05 |
| [`npm run music:library`](docs/Commands.md#npm-run-musiclibrary) | Composes the music library with ElevenLabs Music. | ElevenLabs credits |
| [`npm run sfx`](docs/Commands.md#npm-run-sfx) | Makes the sound-effect kit, once. | About 140 credits |

### Render and review (checkpoint 2)

| Command | What it does | Cost |
| --- | --- | --- |
| [`npm run render`](docs/Commands.md#npm-run-render) | Remotion assembles the video: pictures, tags, graphics, clips, music, sound effects, captions and the end screen. | Claude, about $0.60 (tags and graphics); 20 to 30 minutes |
| [`npm run look`](docs/Commands.md#npm-run-look) | A rendered video's key moments redrawn in each look, side by side, to pick one by eye. | Free |
| [`npm run graphics`](docs/Commands.md#npm-run-graphics) | The graphics library (counters, trend lines, money stacks and streams, gauges, clocks, stamps, redactions, ownership webs and more, drawn by code) on one page, each moving over a real photo and still in every place it can go. The beats place them in videos; new ones are proposed in `media/channel/graphics-proposals.md` and built with your yes. | Free; about 3 minutes |
| [`npm run storyboard`](docs/Commands.md#npm-run-storyboard) | Before the render: about 20 key frames as stills on one page, each with its time, why it was picked and what's said over it. | Free; under a minute |
| [`npm run plan-sheet`](docs/Commands.md#npm-run-plan-sheet) | Before the render: every pick on numbered contact sheets, and an index of what each scene shows and says, for `/plan-review`. | Free |
| [`npm run review`](docs/Commands.md#npm-run-review) | Stills, contact sheets and measurements for the youtube-reviewer agent. | Free |
| [`npm run watch`](docs/Commands.md#npm-run-watch) | Opens the render in QuickTime Player, at a time if you give one. | Free |

### Upload and after

| Command | What it does | Cost |
| --- | --- | --- |
| [`npm run package`](docs/Commands.md#npm-run-package) | Titles, thumbnails (bold ones too: face-offs, logos, people cut out of photos, stamps, big numbers), the A/B test, description, chapters, tags, and `upload.txt` to follow in YouTube Studio. | Claude, about $0.20 |
| [`npm run feed`](docs/Commands.md#npm-run-feed) | Each title and thumbnail in a mock home feed among real competitors, on desktop and phone, judged by Gemini. | Gemini, about $0.06 |
| [`npm run short`](docs/Commands.md#npm-run-short) | A Short with its own script: voice, plan, stills, render, Gemini's check and its package. | ElevenLabs credits (about 330 for 50 seconds); Gemini, about $0.08 |
| [`npm run upload`](docs/Commands.md#npm-run-upload) | Puts the video on YouTube from `upload.txt` at the time you name, with its thumbnail and captions; YouTube makes it public then. `--short=<name>` does the same for a Short; `--title` and `--thumbnail` change a video that's already up. | Free |
| [`npm run checkup`](docs/Commands.md#npm-run-checkup) | The check at 48 hours, 7 days or 28 days: numbers beside the other videos at the same age, drops, comments, tests. | Free |
| [`npm run tidy`](docs/Commands.md#npm-run-tidy) | Moves the old cuts of published videos to the Trash (`--go`); the finals stay. | Free |

### Setup and upkeep

| Command | What it does | Cost |
| --- | --- | --- |
| [`npm run youtube:auth`](docs/Commands.md#npm-run-youtubeauth) | Signs in to your own Google account once: analytics to read, and uploads for `npm run upload`. | Free |
| [`npm run channel-art`](docs/Commands.md#npm-run-channel-art) | The profile picture and banner. | Free |
| [`npm run check`](docs/Commands.md#npm-run-check) | Tests every key in `.env`, and checks n8n and git. | Free |
| [`npm run costs`](docs/Commands.md#npm-run-costs) | Which Claude calls cost the most, by kind and model, and each stage's spend a video. | Free |
| [`npm run model-test`](docs/Commands.md#npm-run-model-test) | A side-by-side test of cheaper Claude models on a finished video's own calls, before moving any in `claude-models.json`. | Claude, about $2 with `--go` |
| [`npm run guard`](docs/Commands.md#npm-run-guard) | The commit check: keys, private words, the channel's own figures, big files. Runs on every commit. | Free |
| [`npm test`](docs/Commands.md#npm-test) | Checks for the timing code (clips, cuts, tag cues, sentences, scenes), in about a second. | Free |
| [`npm run test:render`](docs/Commands.md#npm-run-testrender) | 20 seconds of a real render compared frame by frame with a saved reference. | Free, about 30 seconds |
| [`npm run notion:setup`](docs/Commands.md#npm-run-notionsetup) | Creates the Notion Videos table, once. | Free |
| [`npm run n8n:up` / `n8n:down`](docs/Commands.md#npm-run-n8nup--n8ndown) | Starts or stops n8n (Docker Desktop must be open). | Free |
| [`npm run n8n:logs`](docs/Commands.md#npm-run-n8nlogs) | Follows n8n's logs. | Free |

## Working in Claude Code

| Skill | Use it to |
| --- | --- |
| `/new-video` | Take a video from its Notion row to a finished render, stage by stage, stopping at your checkpoints. |
| `/script-review` | Before checkpoint 1: four readers at once (structure, delivery, truth, a cold viewer), with suggested edits. |
| `/plan-review` | Before the render: the picks and on-screen numbers checked in parallel stretches. |
| `/video-status` | Ask where a video is, what's next, or what it cost. |
| `/fix-video` | Change a planned or rendered video by hand so the next run doesn't undo it, and log the fix. |
| `/add-clip` | Add a meeting clip from an official recording. |
| `/new-short` | Make a Short from a video's story: script, your approval, voice, pictures, checks and package. |
| `/publish` | Get a render ready to upload, then record the upload and free the disk. |
| `/channel-review` | Review the channel and competitors, grade the tests, and update the lessons. |
| `/checkup` | Run the 48-hour, 7-day and 28-day checks, with replies drafted for you to post. |

- **The youtube-reviewer agent** (`.claude/agents/youtube-reviewer.md`) does the video review after each render, and the channel review before each draft.
- **The review-fix workflow** (`.claude/workflows/review-fix.js`) runs one round of review, fix and check per full render. Its review is five specialists at once (picture, sound, facts on screen, story and pacing, packaging), merged by the youtube-reviewer.
- **The script-reviewer and cold-viewer agents** read each script before checkpoint 1 (`/script-review`); **the plan-reviewer agent** checks the picks before the render (`/plan-review`).
- **The scout agent** (`.claude/agents/scout.md`) looks once a week, after `npm run weekly`, for what the pipeline doesn't do yet: new free material, tool and policy changes, techniques, cheaper ways. It writes proposals to `media/channel/scout.md` and builds nothing.
- These agents run on your Claude subscription, not the API, so the reviews add nothing to a video's API cost.
- **`CLAUDE.md`** holds the rules Claude Code follows here.

## What a video costs

About $14 a video of API calls, measured on the last two videos with their re-runs:

| Stage | Average a video |
| --- | --- |
| Draft and claims | $4.55 |
| Footage | $3.12 |
| Scenes, with the creative director | $2.23 |
| Render (tags and music) | $2.06 |
| Pitch | $0.92 (five angles since 2026-12-10: about $1.50) |
| Voice (claims update and narration check) | $0.70 |
| Package | $0.27 |

- **ElevenLabs:** about 0.45 credits a character of narration. The 15-minute Walmart script took about 5,800, the mall video about 5,300, and the 15-minute Buc-ee's video 5,984.
- **Gemini:** cents for each check, and under $1 for a render review. Logged from 2026-12-09.
- **Reviews in Claude Code** cost nothing extra: the script review, the plan review, the review-fix specialists and the scout run on your Claude subscription, not the API.
- **Which model:** every API call runs on Opus 5.5. `claude-models.json` sets the model for each kind of call. A side-by-side test on the mall video (`npm run model-test`) kept the two biggest jobs on Opus. On footage picks, Opus matched the finished video's picks 60% of the time and Sonnet and Haiku 40%. On scene planning, Sonnet's plan was weaker and Haiku couldn't finish. The results are under `tested` in that file.
- **What a video really cost:** every stage run is logged with its spend in `media/<video>/runs.jsonl`, and `npm run status -- "<title words>"` adds it up. `npm run costs` breaks it down by kind of call (logged from 2026-12-09), so you can see which calls are worth testing next.

## Rules

- **The owner decides** the topic, approves the script, watches the render and says when it goes live. The pipeline never sets those Notion statuses, and uploads only at the time the owner names.
- **Ask before spending ElevenLabs credits,** or before downloading recordings and photos.
- **Keep every version while a video is being made:** a file changed by hand is copied to `earlier/` first. Once the video is on YouTube, `npm run tidy -- --go` clears its old cuts.
- **Nothing private in git.** That means keys, the channel's own analytics figures, and the words in `.commit-guard`. The pre-commit hook (`npm run guard`) checks; never skip it.
- **The channel's style** (what it makes, its lanes, voice, packaging and look) is in its style guide, `channels/everyday-case-study/style.md`, which every step reads. The prompts in `src/prompts/` stay channel-neutral: they describe the craft and offer options, and the guide says which fit. What the numbers have taught is in `src/prompts/lessons.md`, rewritten by each channel review.

## Layout

| Path | What's there |
| --- | --- |
| `src/` | The pipeline stages, one file each. |
| `channels/<channel>/` | One folder per channel: its style guide (`style.md`) and its name and niche (`channel.json`: the channels and searches it compares itself with). `CHANNEL` in `.env` picks one; Everyday Case Study by default. |
| `src/prompts/` | Claude's prompts, channel-neutral, plus the lessons (`lessons.md`). |
| `remotion/` | The video template: one component per scene type, captions, the thumbnail and the theme. `remotion/graphics/` is the graphics library. |
| `media/` | Everything generated: each video's files in `media/<video>/`, plus the channel's snapshots, tests and music. Gitignored. |
| `test/` | The timing checks (`npm test`). |
| `.claude/` | Skills, the agents (the video, script and plan reviewers, the cold viewer and the scout) and the review-fix workflow. |
| `claude-models.json` | Which Claude model each kind of call uses, and what the model tests found. |
| `assets/sfx/` | The sound-effect kit. |
| `scripts/` | Setup helpers, the commit check, and the Mac helper that cuts a person or thing out of a photo for the thumbnails (`lift-subject.swift`). |
| `docs/` | The guide book, the setup guide and the [commands in detail](docs/Commands.md). |
| `.env` | Your keys, gitignored. The template is `.env.example`. |

## Setup

1. Follow [docs/Setup-Guide.md](docs/Setup-Guide.md) for the accounts and keys.
2. Once after cloning (Node 22+):
   - `npm install`
   - `npx playwright install chromium`
   - `brew install poppler` (for PDF sources)
   - `xcode-select --install`, if it isn't there yet (the thumbnails' photo cut-outs use the Mac's own subject lifting; without it, a cut-out is left out with a note)
   - `git config core.hooksPath .githooks` (the commit check)
3. Then `npm run check` to test the keys, and `npm run youtube:auth` to sign in to YouTube Analytics.

## More reading

- [docs/YouTube-Automation-Guide-Book.md](docs/YouTube-Automation-Guide-Book.md): why things are the way they are. Covers the niche, the format, the learning loop, and the decisions behind each stage.
- [docs/Commands.md](docs/Commands.md): every command in full.
- [docs/Setup-Guide.md](docs/Setup-Guide.md): accounts, keys and tools, step by step.
