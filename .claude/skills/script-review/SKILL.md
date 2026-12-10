---
name: script-review
description: Reviews an Everyday Case Study script before the owner approves it (checkpoint 1). Four readers work in parallel. Three script-reviewer passes cover structure and retention, delivery (does it sound like a person or like AI writing), and truth (no line claims more than the sources). A cold-viewer agent hears only the narration. The results merge into review/script-review.md with suggested edits. Use it after npm run draft, after the owner's script edits, or when the owner asks for a script review.
argument-hint: "[title words]"
---

# Script review, before checkpoint 1

The owner approves the script. This review gives them what to look at first, with edits they can take or leave. It's free: it runs on Claude Code agents, not the API. It takes a few minutes.

1. **The script as heard.** Run:

   `mkdir -p media/<slug>/review && node src/show.mjs "<words>" script > media/<slug>/review/script-as-heard.md`

   That's the Script from the Notion page, the version the owner would approve. `npm run show -- "<words>" script --timed` gives the same script with paragraph numbers and times.
2. **Run the four readers at the same time.** In one message, launch:
   - `script-reviewer` with the pass **structure**;
   - `script-reviewer` with the pass **delivery**;
   - `script-reviewer` with the pass **truth**;
   - `cold-viewer`, given only the path `media/<slug>/review/script-as-heard.md`. Tell it nothing about the story.

   Give each script-reviewer the slug and the title words. They write `review/script-structure.md`, `script-delivery.md` and `script-truth.md`.
3. **Score the cold viewer.**
   - Compare its answers with `brief.md`.
   - Each wrong or "couldn't tell" answer about something the script means to get across is a clarity finding. Note the paragraph that should have made it clear.
   - Its first leaving moment goes beside the structure pass's retention risk map.
4. **Merge.**
   - If `review/script-review.md` exists, move it into `review/earlier/` with a timestamp first.
   - Write `review/script-review.md`:
     1. **Verdict:** ready to approve, or what to fix first, in two or three sentences.
     2. **Must fix:** wrong, misleading, or likely to lose viewers.
     3. **Should** and **could.**

        Remove duplicates across the passes. Each finding gets:
        - the ¶ and time;
        - the exact words;
        - the problem;
        - the suggested replacement text;
        - which reader found it.
     4. **What a cold viewer took away:** their two-sentence story, what they missed, where they'd leave.
     5. **The truth pass's searches:** the evidence against the central claims, with links.
   - Drop any suggestion that breaks the owner's rules: a next-video tease, a mid-video subscribe ask, cutting for length alone. Drop any rewrite that adds a fact or changes a claim's strength.
5. **Tell the owner:**
   - the verdict;
   - the must fixes, each with its suggested wording;
   - what the cold viewer missed.

   Ask which edits to make. Then use the checkpoint 1 edit flow in the `new-video` skill:
   - `npm run show -- "<words>" script --save`;
   - edit `script-edit.md` with them, using Edit so they see each change;
   - `npm run draft -- "<words>" --from-file=media/<slug>/script-edit.md` (the changed paragraphs' claims are checked again, for cents).

Never approve the script or set a status. Approving stays the owner's: `! npm run approve -- "<words>"`.
