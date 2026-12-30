import assert from "node:assert/strict";
import { test } from "node:test";
import { parseWhen, readSheet, sheetProblems, sheetSteps, snippetWithTitle, statusFor, videoIdOf } from "../src/upload.mjs";

const rule = "-".repeat(60);
const sheet = ({ thumb } = {}) => `UPLOAD: A Store Closed. Who Got It?

Everything YouTube Studio asks for, in its order. The files named here are in this folder.

1. VIDEO
Upload video.mp4 (12:00, in this folder). Leave it Private until step 11.

2. TITLE (all five options; step 4 says which goes in the Title box)
The First Title
The Second Title

3. DESCRIPTION (paste everything between the lines)
${rule}
The story, in a paragraph.

1. A numbered line inside the description isn't a step

Chapters
0:00 The start
2:53 The middle

Photo: Someone, CC BY 4.0: https://w.wiki/abc
${rule}

4. ${thumb ?? 'THUMBNAIL (no A/B test, your call)\nPut up thumbnail-2.jpg (a store in grey), with the title "The Second Title" in the Title box.'}

5. AUDIENCE
No, it's not made for kids.

6. ALTERED CONTENT
Yes. The background music is composed by AI.

7. TAGS (under Show more; paste as one line)
store, store closing, retail bankruptcy

8. LANGUAGE AND CATEGORY (under Show more)
Video language: English
Caption certification: This content has never aired on television in the U.S.
Category: Education

9. SUBTITLES (Video elements)
Add, English, Upload file, With timing: captions.srt

10. END SCREEN (Video elements)
Add a Subscribe element and a Video element.

11. CHECKS, THEN PUBLISH
Wait until Copyright and Ad suitability both say "No issues found".

12. PINNED COMMENT (once the video is public: post it as the first comment, then pin it)
${rule}
What's in your town's old store now?
${rule}

13. AFTERWARDS
Set the video's Status in Notion.
`;

test("the sheet's steps, never counting numbered lines inside pasted text", () => {
  const steps = sheetSteps(sheet());
  assert.equal(steps.length, 13);
  assert.deepEqual(steps.slice(0, 4).map((s) => s.name), ["VIDEO", "TITLE", "DESCRIPTION", "THUMBNAIL"]);
  assert.match(steps[2].body, /A numbered line inside the description/);
});

test("everything YouTube needs comes from the sheet", () => {
  const meta = readSheet(sheet());
  assert.equal(meta.title, "The Second Title");
  assert.equal(meta.thumbnail, "thumbnail-2.jpg");
  assert.match(meta.description, /^The story, in a paragraph\./);
  assert.match(meta.description, /https:\/\/w\.wiki\/abc$/);
  assert.deepEqual(meta.tags, ["store", "store closing", "retail bankruptcy"]);
  assert.equal(meta.categoryId, "27");
  assert.equal(meta.language, "en");
  assert.equal(meta.madeForKids, false);
  assert.equal(meta.captions, true);
  assert.equal(meta.abTest, false);
  assert.equal(meta.pinned, "What's in your town's old store now?");
  assert.deepEqual(sheetProblems(meta), []);
});

test("an A/B test uploads row 1 and is flagged for Studio", () => {
  const thumb = 'THUMBNAIL AND A/B TEST\nPut up thumbnail-3.jpg, with the title "The First Title" in the Title box.\nThen click A/B Testing.\n  Row 1 (BEST): thumbnail-3.jpg\n  Row 2: thumbnail-1.jpg';
  const meta = readSheet(sheet({ thumb }));
  assert.equal(meta.title, "The First Title");
  assert.equal(meta.thumbnail, "thumbnail-3.jpg");
  assert.equal(meta.abTest, true);
});

test("without a named pick, package.json's row 1, then the first title", () => {
  const thumb = "THUMBNAIL (pick one)\nthumbnail-1.jpg: GONE\nthumbnail-2.jpg: SOLD";
  const plan = { titles: [{ title: "The First Title" }, { title: "The Second Title" }], tests: [{ title: 2, thumbnail: 2 }] };
  assert.equal(readSheet(sheet({ thumb }), plan).title, "The Second Title");
  assert.equal(readSheet(sheet({ thumb }), plan).thumbnail, "thumbnail-2.jpg");
  assert.equal(readSheet(sheet({ thumb })).title, "The First Title");
  assert.equal(readSheet(sheet({ thumb })).thumbnail, "thumbnail-1.jpg");
});

test("what YouTube would refuse is caught before the upload", () => {
  const meta = readSheet(sheet());
  const problems = sheetProblems({ ...meta, title: "x".repeat(101), description: "a <b> tag", tags: Array(60).fill("ten chars!"), categoryId: null, category: "Cooking" });
  assert.equal(problems.length, 4);
  assert.match(problems.join("; "), /101 characters/);
  assert.match(problems.join("; "), /< or >/);
  assert.match(problems.join("; "), /tags come to/);
  assert.match(problems.join("; "), /unknown category "Cooking"/);
});

test("the time is read in this Mac's time zone, or as a full ISO time", () => {
  const local = parseWhen("2027-01-02 09:00");
  assert.equal(local.getFullYear(), 2027);
  assert.equal(local.getMonth(), 0);
  assert.equal(local.getDate(), 2);
  assert.equal(local.getHours(), 9);
  assert.equal(parseWhen("2027-01-02T14:00:00Z").toISOString(), "2027-01-02T14:00:00.000Z");
  assert.throws(() => parseWhen("friday at 9"), /Couldn't read the time/);
  assert.throws(() => parseWhen("2027-02-30 09:00"), /no 2027-02-30/);
});

test("a Short's sheet: its thumbnail, language step, related video and plain pinned comment", () => {
  const short = `UPLOAD (SHORT): A Store Closed. Now It's Back

Everything YouTube Studio asks for, in its order. The files named here are in this folder.

1. VIDEO
Upload video.mp4 (58 seconds, vertical, so YouTube makes it a Short).

2. TITLE
A Store Closed. Now It's Back
Others to choose from:
- Another Title

3. DESCRIPTION (paste everything between the lines)
${rule}
The story in two sentences.

#Store #Retail
${rule}

4. RELATED VIDEO (this is the link viewers can tap; links in a Short's description can't be)
A Store Closed. Who Got It?
https://youtu.be/abcdefghijk

5. AUDIENCE
No, it's not made for kids.

6. ALTERED CONTENT (under Show more)
Yes. The narration is an AI voice.

7. LANGUAGE, CAPTIONS AND CATEGORY (under Show more)
English. Category: Education. Captions: upload captions.srt, with timing.

8. THUMBNAIL (once it's uploaded, on a computer)
Studio > Content > Shorts, the pencil on this Short, then Thumbnail > Upload file: thumbnail.jpg. Save.

9. PINNED COMMENT (after it's public)
Would you shop there again?

Then send Claude the link.
`;
  const meta = readSheet(short);
  assert.equal(meta.title, "A Store Closed. Now It's Back");
  assert.equal(meta.thumbnail, "thumbnail.jpg");
  assert.equal(meta.category, "Education");
  assert.equal(meta.categoryId, "27");
  assert.equal(meta.language, "en");
  assert.equal(meta.captions, true);
  assert.equal(meta.madeForKids, false);
  assert.deepEqual(meta.tags, []);
  assert.equal(meta.related, "A Store Closed. Who Got It?\nhttps://youtu.be/abcdefghijk");
  assert.equal(meta.pinned, "Would you shop there again?");
  assert.equal(meta.description, "The story in two sentences.\n\n#Store #Retail");
  assert.deepEqual(sheetProblems(meta), []);
});

test("a title change keeps the description, tags, category and languages, and a link gives its video", () => {
  const snippet = { title: "Old", description: "Desc", tags: ["a", "b"], categoryId: "27", defaultLanguage: "en", defaultAudioLanguage: "en", channelId: "UC1", thumbnails: {}, publishedAt: "2026-12-18T18:00:00Z" };
  assert.deepEqual(snippetWithTitle(snippet, "New"), { title: "New", description: "Desc", tags: ["a", "b"], categoryId: "27", defaultLanguage: "en", defaultAudioLanguage: "en" });
  assert.deepEqual(snippetWithTitle({ title: "Old", categoryId: "27" }, "New"), { title: "New", categoryId: "27" });
  assert.equal(videoIdOf("https://youtu.be/rGaN7PtBVBQ"), "rGaN7PtBVBQ");
  assert.equal(videoIdOf("https://youtube.com/shorts/Q8z1oSc-hic"), "Q8z1oSc-hic");
  assert.equal(videoIdOf("https://www.youtube.com/watch?v=LvulSUNCHJ4&lc=abc"), "LvulSUNCHJ4");
  assert.equal(videoIdOf(null), null);
});

test("the upload leaves the altered content question unanswered (the owner's call, 2026-12-30)", () => {
  const at = new Date("2027-01-02T15:00:00Z");
  assert.deepEqual(statusFor({ madeForKids: false }, { at }), { privacyStatus: "private", selfDeclaredMadeForKids: false, publishAt: "2027-01-02T15:00:00.000Z" });
  assert.deepEqual(statusFor({ madeForKids: false }, { public: true }), { privacyStatus: "public", selfDeclaredMadeForKids: false });
  const blank = readSheet(sheet().replace(/6\. ALTERED CONTENT\n.*\n/, "6. ALTERED CONTENT\nLeave it blank.\n"));
  assert.equal("altered" in blank, false);
  assert.deepEqual(sheetProblems(blank), []);
});
