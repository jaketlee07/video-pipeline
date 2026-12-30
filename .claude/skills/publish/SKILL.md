---
name: publish
description: Gets a finished Everyday Case Study render ready to upload (titles, thumbnails, description, upload sheet), uploads it with npm run upload at the time the owner names, then records the upload in Notion. Use when the owner says a video is ready to upload, asks for the package, says when a video should go live, or sends a YouTube link for a new video.
argument-hint: "[title words or YouTube link]"
---

# Publish

## Before upload

1. `npm run package -- "<words>"` (about $0.20). Everything lands in `media/<slug>/package/`; `upload.txt` lists every YouTube Studio field in order.
   - **Logos first,** when the story is about companies or groups with a logo or mascot: the bold thumbnails use their own marks. Find each on the company's own site, then ask the owner before downloading (name the file, the site and the size). Add it to `photos/sources.json` as kind `logo` (`cutout: true` clears a plain background, `crop` takes just the mascot), and run `npm run library`. The brands' logos the footage step found on Wikimedia Commons are offered too.
2. Check what Claude wrote against the channel's rules:
   - **Titles** use an attention pattern that's winning in the niche now (the pitch names them), in any form, not only questions. Clickbait, never more than the narration says. No small town's name.
   - **Thumbnails:** the headline names the subject, with one callout, each claim as strong as the narration makes it. At least one idea is bold (a face-off, a company's logo, a person cut out of a photo, a stamp, a strike, a big number, the video's chart, a quote), with two devices at most. A cut-out keeps its white edge, so it reads as a collage; check that the narration connects the person to what they're set beside. A stamp, strike or big number carries its `backing`, the narration's words that say it; the step takes one off when those words aren't in the narration, and each thumbnail's `notes` in `package.json` say what came off and why.
   - **Description:** the story, chapters and every license credit. Never cut the credits. No tease of a next video.
   - The **pinned comment** comes from the Notion page. Dated items (a vote due soon) go there.
3. **Mock feed:** `npm run feed -- "<words>"` puts each A/B pair (and each thumbnail in no pair, with title 1) among real videos from channels like ours, from the latest `npm run competitors` snapshot (run that first if it's over a week old). The pictures are in `package/feed/`: a desktop grid, and the phone in light and dark. Gemini then looks at them (about $0.06): first at each feed alone, not told which card is ours, then at ours in every feed, in `package/feed/gemini.md`. Read it, look at every picture yourself, and tell the owner:
   - whether ours stands out, or is the quietest card on the page;
   - whether the headline reads at phone size;
   - whether the title and thumbnail say two different things;
   - how each pair compares with the others.

   Suggest concrete changes (contrast, fewer words, a bigger subject). Ask before re-running the package.
4. To change wording, edit `package/package.json` and run `npm run package -- "<words>" --keep-words` (no Claude call). To try a packaging without touching the real one (after a prompt change, say), add `--dir=package-try` to both `package` and `feed`.
5. **Upload, when the owner says.** The owner names when it goes live; never upload without that time from this conversation. Then:
   - `npm run upload -- "<words>" --dry` first, and read what it would send;
   - `npm run upload -- "<words>" --at="YYYY-MM-DD HH:MM"` (this Mac's time zone; say the day and time back to the owner as it prints them), `--now` for right away, or `--private` to check it in Studio before setting a time. Run it in the background (a few minutes for 400 MB).
   - Run again on an uploaded video, `--at`, `--now` and `--private` change when it goes public.
   - Later, when the owner asks for a new title or thumbnail on a video that's up (uploaded here or by hand): `npm run upload -- "<words>" --title="..." --thumbnail=<file> --dry`, then without `--dry`. It keeps the rest of the video as it is and logs the change in `package/changes.json`; check it on YouTube and add a block to `tests.md` with the time.

   It takes everything from `upload.txt` (title and thumbnail from step 4, description, tags, settings, captions), saves `package/uploaded.json`, and for a scheduled or public video sets Notion to Scheduled or Published with the link at the top of Notes. Tell the owner what's left in Studio, which it prints: the end screen, an A/B test if the package has one, and, once it's public, `npm run upload -- "<words>" --comment` to post the pinned comment for them to pin. The owner can still upload by hand from `upload.txt`.

## After upload (from `npm run upload`, or the link the owner sends)

`npm run upload` has already done steps 1 and 2 for a scheduled or public video; check them and go on from step 3.

1. Check it's live: `https://www.youtube.com/oembed?url=<link>&format=json` returns 200 for a public or unlisted video, and 401 or 403 while it's private or scheduled.
2. Set the Notion row's Status to **Published** (or **Scheduled**) and put `YouTube: <link>` at the **top** of Notes, keeping the rest of Notes as it is. Rebuild the rich text from each piece's `plain_text`, with the link line first (`notion()` in `src/notion.mjs`; `npm run status` and the channel review read the link from there).
3. Confirm with `npm run status -- "<words>"`, which should show On YouTube with the link.
4. Add the video's tests to `media/channel/tests.md`, one `## <slug> · <name>` block each (Declared, Change, Expect, Grade at, Result: open). These are what the video does differently on purpose, plus its title-and-thumbnail A/B pairs.
5. **Free the disk:** `npm run tidy -- --go` (the owner asked for this after every upload, 2026-12-03). For every video on YouTube it moves to the macOS Trash the earlier full renders, preview renders, old shorts, the old version folders' footage and narration takes, `render/public/`, the full meeting recordings, and the shared Commons preview copies. It keeps each final render, the package, footage, narration, music, clips, shorts and every version's text, and lists what went in `tidied.txt`. Tell the owner how much it freed and that emptying the Trash gets the space back.
6. Remind the owner of what follows:
   - the checks after upload at 48 hours, 7 days and 28 days (the `checkup` skill; `npm run status` says when each is due);
   - the channel review once the video has about 100 views;
   - any dated item for the pinned comment.
