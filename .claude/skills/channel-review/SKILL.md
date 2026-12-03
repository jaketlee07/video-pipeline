---
name: channel-review
description: Reviews how the Everyday Case Study channel is doing and updates the lessons the next video is written from. Use before drafting a new video, when npm run draft refuses for want of a review, or when the owner asks how the channel or a video is performing.
---

# Channel review

1. **Snapshot:** `npm run performance` (free, read-only). It writes `media/channel/performance/<date>/` (`performance.json`, `report.md`).
   - If it says the Google sign-in is missing, it only has public views, likes and comments: no retention, click-through or traffic sources.
   - Tell the owner to run `! npm run youtube:auth`. Signing in is theirs to do; never ask for the code or keys in chat.
2. **Review:** launch the **youtube-reviewer** agent in channel-review mode. Tell it:
   - "channel review";
   - the snapshot's folder;
   - any retention numbers the owner has shared;
   - to read every video's `fixes.md` for repeated problems.

   It writes `channel-review.md` beside the snapshot and rewrites `src/prompts/lessons.md`. The old one is kept in `src/prompts/earlier/`.
3. **Check the new lessons:**
   - Each one has a date and its evidence, and is marked as a guess or as measured.
   - None goes against the owner's rules.
   - No exact figures from the channel's own analytics. The repo is public; `npm run guard` stops them at commit.
4. **Tell the owner:**
   - what changed in the lessons;
   - how sure the review is (with few views, differences between our own videos are mostly chance);
   - what it suggests for the next video.

   Ask before committing.

`npm run draft` won't start a new video without a review from the last 7 days that covers every Published video (`channelReviewStatus` in `src/performance.mjs`).
