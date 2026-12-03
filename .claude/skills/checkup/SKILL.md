---
name: checkup
description: The checks after an Everyday Case Study video goes up, at 48 hours, 7 days and 28 days. They cover its numbers beside the other videos at the same age, a digest of its comments with replies drafted for the owner, and grades for the tests it carries. Use when status says a check is due, when the owner asks how a new video is doing, or asks about its comments.
argument-hint: "[title words]"
---

# Checks after upload

1. Run `npm run checkup -- "<title words>"` (free).
   - It takes today's channel snapshot first if there isn't one.
   - It writes `media/<slug>/checks/<label>.md`: 48h, 7d, 28d, or day-N outside those windows.
   - Beside it goes `comments-<date>.json`.
2. Read the check and tell the owner, briefly:
   - The numbers beside the other videos at the same age. At a few dozen views, say that differences are mostly chance.
   - Where the views came from.
   - The biggest drops, with what was said and shown there.
3. **Comments.** Group them into questions, pushback, corrections, praise and topic requests.
   - **Draft a reply** for each one worth answering, in the channel's voice: plain, friendly, sourced, never defensive.
   - **The owner posts the replies.** Never post, like or pin anything yourself.
   - **A correction that holds up** goes to the owner straight away, with the source. It may need a pinned-comment update, and the brief should be fixed for later videos.
   - **Topic requests:** suggest adding them as Idea rows in Notion, and add them only with a yes.
4. **Tests** (`media/channel/tests.md`): for each test due at this check, write its Result with the evidence and how sure it is: confirmed, not supported, or inconclusive.
   - Inconclusive is the honest answer while views are low.
   - A confirmed test is a lesson to propose at the next channel review.
5. **The A/B test result** isn't in any API. Ask the owner what Studio shows (Content → the video → Test & Compare) and record it in the title-and-thumbnail test.
6. **Due later:** `npm run status -- "<title words>"` shows when the next check is due.

Exact figures stay in `media/` (checks, tests.md), out of git.
