---
name: publish
description: Gets a finished Everyday Case Study render ready to upload (titles, thumbnails, description, upload sheet), then records the upload in Notion once the owner sends the YouTube link. Use when the owner says a video is ready to upload, asks for the package, or sends a YouTube link for a new video.
argument-hint: "[title words or YouTube link]"
---

# Publish

## Before upload

1. `npm run package -- "<words>"` (about $0.15). Everything lands in `media/<slug>/package/`; `upload.txt` lists every YouTube Studio field in order.
2. Check what Claude wrote against the channel's rules:
   - **Titles** are true questions that lead with the twist, conflict or stake. A little clickbait, never more than the narration says. No small town's name.
   - **Thumbnails:** the headline names the subject, with one callout, each claim as strong as the narration makes it.
   - **Description:** the story, chapters and every license credit. Never cut the credits. No tease of a next video.
   - The **pinned comment** comes from the Notion page. Dated items (a vote due soon) go there.
3. To change wording, edit `package/package.json` and run `npm run package -- "<words>" --keep-words` (no Claude call).
4. The owner uploads by hand from `upload.txt`; the pipeline can't upload.

## After upload (the owner sends the link)

1. Check it's live: `https://www.youtube.com/oembed?url=<link>&format=json` returns 200 for a public or unlisted video, and 401 or 403 while it's private or scheduled.
2. Set the Notion row's Status to **Published** (or **Scheduled**) and put `YouTube: <link>` at the **top** of Notes, keeping the rest of Notes as it is. Rebuild the rich text from each piece's `plain_text`, with the link line first (`notion()` in `src/notion.mjs`; `npm run status` and the channel review read the link from there).
3. Confirm with `npm run status -- "<words>"`, which should show On YouTube with the link.
4. Remind the owner of what follows:
   - the checks after upload (48 hours, 7 days, 28 days);
   - the channel review once the video has about 100 views;
   - any dated item for the pinned comment.
