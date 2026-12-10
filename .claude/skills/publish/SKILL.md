---
name: publish
description: Gets a finished Everyday Case Study render ready to upload (titles, thumbnails, description, upload sheet), then records the upload in Notion once the owner sends the YouTube link. Use when the owner says a video is ready to upload, asks for the package, or sends a YouTube link for a new video.
argument-hint: "[title words or YouTube link]"
---

# Publish

## Before upload

1. `npm run package -- "<words>"` (about $0.15). Everything lands in `media/<slug>/package/`; `upload.txt` lists every YouTube Studio field in order.
2. Check what Claude wrote against the channel's rules:
   - **Titles** use an attention pattern that's winning in the niche now (the pitch names them), in any form, not only questions. Clickbait, never more than the narration says. No small town's name.
   - **Thumbnails:** the headline names the subject, with one callout, each claim as strong as the narration makes it.
   - **Description:** the story, chapters and every license credit. Never cut the credits. No tease of a next video.
   - The **pinned comment** comes from the Notion page. Dated items (a vote due soon) go there.
3. **Mock feed:** `npm run feed -- "<words>"` puts each A/B pair among real videos from channels like ours, from the latest `npm run competitors` snapshot (run that first if it's over a week old). The pictures are in `package/feed/`: a desktop grid, and the phone in light and dark. Look at every one and tell the owner:
   - whether ours stands out, or is the quietest card on the page;
   - whether the headline reads at phone size;
   - whether the title and thumbnail say two different things;
   - how each pair compares with the others.

   Suggest concrete changes (contrast, fewer words, a bigger subject). Ask before re-running the package.
4. To change wording, edit `package/package.json` and run `npm run package -- "<words>" --keep-words` (no Claude call).
5. The owner uploads by hand from `upload.txt`; the pipeline can't upload.

## After upload (the owner sends the link)

1. Check it's live: `https://www.youtube.com/oembed?url=<link>&format=json` returns 200 for a public or unlisted video, and 401 or 403 while it's private or scheduled.
2. Set the Notion row's Status to **Published** (or **Scheduled**) and put `YouTube: <link>` at the **top** of Notes, keeping the rest of Notes as it is. Rebuild the rich text from each piece's `plain_text`, with the link line first (`notion()` in `src/notion.mjs`; `npm run status` and the channel review read the link from there).
3. Confirm with `npm run status -- "<words>"`, which should show On YouTube with the link.
4. Add the video's tests to `media/channel/tests.md`, one `## <slug> · <name>` block each (Declared, Change, Expect, Grade at, Result: open). These are what the video does differently on purpose, plus its title-and-thumbnail A/B pairs.
5. **Free the disk:** `npm run tidy -- --go` (the owner asked for this after every upload, 2026-12-03). For every video on YouTube it moves to the macOS Trash the earlier full renders, preview renders, old shorts, the old version folders' footage and narration takes, `render/public/`, the full meeting recordings, and the shared Commons preview copies. It keeps each final render, the package, footage, narration, music, clips, shorts and every version's text, and lists what went in `tidied.txt`. Tell the owner how much it freed and that emptying the Trash gets the space back.
6. Remind the owner of what follows:
   - the checks after upload at 48 hours, 7 days and 28 days (the `checkup` skill; `npm run status` says when each is due);
   - the channel review once the video has about 100 views;
   - any dated item for the pinned comment.
