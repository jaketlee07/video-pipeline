---
name: channel-review
description: Reviews how the Everyday Case Study channel is doing and updates the lessons the next video is written from. Use before drafting a new video, when npm run draft refuses for want of a review, or when the owner asks how the channel or a video is performing.
---

# Channel review

1. **Snapshots** (skip any already taken today, for example by `npm run weekly`):
   - `npm run performance` (free, read-only) writes `media/channel/performance/<date>/` (`performance.json`, `report.md`).
   - Impressions and click-through rate come from the daily reach reports, once YouTube has made them; the report's Missing section says if not.
   - `npm run competitors` (free, about 900 of the 10,000 daily quota units) writes `media/channel/competitors/<date>/`. That's the hits from the last 90 days, the fastest risers, rising smaller channels and each channel's pace, with thumbnails in `competitors/thumbs/`.
   - If it says the Google sign-in is missing, it only has public views, likes and comments: no retention, click-through or traffic sources.
   - Tell the owner to run `! npm run youtube:auth`. Signing in is theirs to do; never ask for the code or keys in chat.
2. **Review:** launch the **youtube-reviewer** agent in channel-review mode. Tell it:
   - "channel review";
   - the snapshot's folder;
   - any retention numbers the owner has shared;
   - to read every video's `fixes.md` for repeated problems;
   - to read the competitor snapshot and `media/channel/tests.md`;
   - which Shorts are up, and to review them apart from the full videos.

   It writes `channel-review.md` beside the snapshot and rewrites `src/prompts/lessons.md`. The old one is kept in `src/prompts/earlier/`.
3. **Check the new lessons.** `lessons.md` keeps its `## ` sections (Evidence so far, Topic, Research, Hook, Script, Visuals, Sound, Packaging, Shorts, To check at the next review). Each stage reads only its own (`src/lessons.mjs`), so a lesson in the wrong section never reaches the step it's about.
   - Each one has a date and its evidence, and is marked as a guess or as measured.
   - None goes against the owner's rules.
   - No exact figures from the channel's own analytics. The repo is public; `npm run guard` stops them at commit.
4. **Tell the owner:**
   - what changed in the lessons;
   - how sure the review is (with few views, differences between our own videos are mostly chance);
   - what it suggests for the next video, and for the next Short.

   Ask before committing.

`npm run draft` won't start a new video without a review from the last 7 days that covers every Published video (`channelReviewStatus` in `src/performance.mjs`).
