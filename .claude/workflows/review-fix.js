export const meta = {
  name: 'review-fix',
  description: 'One round of the video review-and-fix loop: review the render, apply the fixes that need nothing from the owner, check each with a preview',
  whenToUse: 'After a full npm run render of an Everyday Case Study video, before checkpoint 2. One round per full render, up to three rounds. args: { video: "<title words>", round: 1 }',
  phases: [
    { title: 'Review', detail: 'the material, five specialist reviewers in parallel (picture, sound, facts, story, packaging), then one merged review with every fix sorted by what it needs' },
    { title: 'Fix', detail: 'one fixer applies the fixes that need nothing, with a preview still each' },
    { title: 'Check', detail: 'an independent check of each applied fix' },
  ],
}

// A round can't include the full render (20 to 30 minutes): after it, the main
// session renders in the background and runs the next round. Nothing here spends
// ElevenLabs credits, downloads recordings or photos, sets a Notion status or
// commits: fixes that need any of those, or someone's ears, come back as waiting.

const video = args && args.video
if (!video) throw new Error('Pass args: { video: "<title words>", round: 1 }')
const round = (args && args.round) || 1

const REVIEW = {
  type: 'object',
  properties: {
    verdict: { type: 'string', description: 'One or two sentences: is it ready for the owner to watch?' },
    failing: { type: 'array', items: { type: 'string' }, description: 'The hard checks that fail' },
    landed: { type: 'array', items: { type: 'string' }, description: "From round 2: earlier fixes that landed, by their fixes.md line" },
    fixes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Short and unique, like "f3"' },
          at: { type: ['string', 'null'], description: 'Where in the video, m:ss, or null' },
          problem: { type: 'string' },
          fix: { type: 'string', description: 'What to change, concretely, and in which file' },
          stage: { type: 'string', description: 'The pipeline stage that should have caught it' },
          needs: { type: 'string', enum: ['nothing', 'credits', 'ears', 'download', 'owner'] },
          severity: { type: 'string', enum: ['must', 'should', 'could'] },
        },
        required: ['id', 'at', 'problem', 'fix', 'stage', 'needs', 'severity'],
      },
    },
  },
  required: ['verdict', 'failing', 'landed', 'fixes'],
}

const FIXED = {
  type: 'object',
  properties: {
    fixes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          status: { type: 'string', enum: ['applied', 'skipped', 'failed'] },
          changed: { type: 'string', description: 'The files changed and how' },
          still: { type: ['string', 'null'], description: 'Path of the preview still for this fix, or null' },
          note: { type: 'string' },
        },
        required: ['id', 'status', 'changed', 'still', 'note'],
      },
    },
    cost: { type: 'string', description: 'Any Claude spend the fixes caused, as the commands printed it' },
  },
  required: ['fixes', 'cost'],
}

const SPECIALIST = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'Two or three sentences on this part of the video' },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        properties: { check: { type: 'string' }, pass: { type: 'boolean' }, evidence: { type: 'string' } },
        required: ['check', 'pass', 'evidence'],
      },
      description: 'The checks from your instructions that belong to this area, each with its evidence',
    },
    fixes: REVIEW.properties.fixes,
  },
  required: ['summary', 'checks', 'fixes'],
}

// Each specialist does one part of the video review in youtube-reviewer.md, all at
// the same time, so each looks closer than one reviewer covering everything could.
const AREAS = [
  {
    key: 'picture',
    brief:
      'the pictures: every frame of the first 60 s and the sheets for the rest. Right place and right person, the first frame, weak, generic, repeated or wrong-place shots (with source titles from footage.json), glitches (no-data blocks, covered pages, black boxes, marks over text), whether tags, labels and motion land, and phone legibility at 390 px. Checks: First frame, Right place, No glitches, Real people, Phone legibility, Constant motion.',
  },
  {
    key: 'sound',
    brief:
      "the sound, inferred: you can't hear, so say so. Loudness and the sound-effect counts in metrics.md, the narration check (listen.json), the voice check and music check if there are any (review/music-check.md), and Gemini's sound spots in review/gemini.md. Every spot becomes a moment for the owner's ears (needs: ears), never a fix you make. Checks: Narration check, Real voices.",
  },
  {
    key: 'facts',
    brief:
      'the facts on screen: every chart value, document card, quote, map label, number tag and on-screen line, checked against brief.md and claims.md and against what the narration says at that moment (scenes.json, beats.json). Nothing shown may claim more than the narration or the brief. Checks: No repeats in the hook, and any number that differs between the screen, the narration and the brief.',
  },
  {
    key: 'story',
    brief:
      "the story and pacing: the first 60 seconds moment by moment with the risk at each, where attention sags through the rest (metrics.md's gaps and pace), the main place's time on screen, whether the hook's promise pays off and when, whether direction.md's plan was followed, the comment question's place, and Gemini's pacing spots. Checks: Stake early, Main place, Flat screens, Comment question.",
  },
  {
    key: 'packaging',
    brief:
      "the packaging and the channel: title options within the owner's rules and what the thumbnail needs (or package/ if it exists: every claim in titles, thumbnails and the description checked against the narration), browse and search appeal, how it compares with the competitors (package/feed/ if it exists) and with the channel's earlier videos' review/metrics.json, and whether src/prompts/lessons.md was followed.",
  },
]

const CHECK = {
  type: 'object',
  properties: {
    landed: { type: 'boolean' },
    evidence: { type: 'string' },
    broke: { type: 'string', description: 'Anything the fix broke or left half done, or empty' },
  },
  required: ['landed', 'evidence', 'broke'],
}

phase('Review')
// The material once, before the specialists share it: npm run review is free
// (ffmpeg) and npm run gemini-review costs cents; both skip themselves when up to date.
await agent(
  `Run \`npm run review -- "${video}"\`, then \`npm run gemini-review -- "${video}"\`. Change nothing else. Return one line: the video's media folder, and whether Gemini's review (review/gemini.md) is there or why not.`,
  { label: 'material', phase: 'Review', model: 'haiku', effort: 'low' },
)

const NEEDS =
  `For each fix, say what it needs:\n` +
  `- nothing: a file edit, a footage swap or re-pick, a re-plan, or a preview render (Claude API spend is fine);\n` +
  `- credits: re-voicing narration or new sound from ElevenLabs;\n` +
  `- ears: someone has to listen to the audio to judge it;\n` +
  `- download: a meeting recording or photo has to be fetched;\n` +
  `- owner: a judgment call that's the owner's (the story, a claim's wording, taste).`

const specialists = await parallel(
  AREAS.map((a) => () =>
    agent(
      `Part of a split video review of "${video}", round ${round} of the review-and-fix loop. Four other reviewers cover the other parts at the same time, so do only this part, more closely than a whole review could: ${a.brief}\n\n` +
        `The material is ready: don't run npm run review or gemini-review. Follow your video review instructions for reading and looking, but write only media/<slug>/review/specialists/${a.key}.md (not review.md), with a Bash heredoc.` +
        (round > 1 ? ` This is a re-review after fixes: start from this video's fixes.md lines from the last round that touch your part, and say which landed.` : '') +
        `\n\nReturn your checks and every fix in your part, each with the time, a concrete fix in a named file, the stage that should have caught it, and a severity (must, should, could). ${NEEDS}`,
      { agentType: 'youtube-reviewer', schema: SPECIALIST, label: `${a.key} round ${round}`, phase: 'Review' },
    ).then((r) => r && { area: a.key, ...r }),
  ),
)
const heard = specialists.filter(Boolean)
log(`Round ${round}: ${heard.length} of ${AREAS.length} specialists reported (${heard.map((h) => `${h.area} ${h.fixes.length}`).join(', ')}).`)

// One merged review: duplicates removed, must findings confirmed against a frame.
const review = await agent(
  `Video review of "${video}", round ${round}: merge the specialists' reviews into review/review.md. ${heard.length} specialists each reviewed one part of the render; their notes are in media/<slug>/review/specialists/ and their findings are below.` +
    (heard.length < AREAS.length ? ` Missing: ${AREAS.filter((a) => !heard.some((h) => h.area === a.key)).map((a) => a.key).join(', ')}. Cover that part yourself, briefly.` : '') +
    `\n\nWrite review.md in the shape your video review instructions give, with the full Checks table. Merge the same problem found by two specialists into one fix. Check every must finding against a frame or still before keeping it, and drop any you can't confirm (say so). Drop any fix that breaks the owner's rules.` +
    (round > 1 ? ` This is a re-review after fixes: say which of the last round's fixes.md lines landed.` : '') +
    `\n\nReturn the merged fixes, with short unique ids. ${NEEDS}\n\nThe specialists' findings:\n${JSON.stringify(heard, null, 2)}`,
  { agentType: 'youtube-reviewer', schema: REVIEW, label: `review round ${round}`, phase: 'Review' },
)
if (!review) throw new Error('The review did not come back.')

const doable = review.fixes.filter((f) => f.needs === 'nothing')
log(`Round ${round}: ${review.fixes.length} fixes listed, ${doable.length} need nothing from the owner.`)

phase('Fix')
// One fixer, not several: the fixes share scenes.json, footage.json and beats.
const fixed = doable.length
  ? await agent(
      `Apply these fixes to the Everyday Case Study video "${video}" (round ${round}), following .claude/skills/fix-video/SKILL.md: back up every file first, make each edit where the next pipeline run won't undo it, and log each fix as one line in the video's fixes.md with the stage that should have caught it.\n\n` +
        `Never: run npm run voice, sfx or music:library (they spend ElevenLabs credits), download meeting recordings or photos, set a Notion status, run a full render, or commit. Claude API steps (such as npm run footage -- --redo=N) are fine.\n\n` +
        `After the fixes, check each visible one with \`npm run render -- "${video}" --preview <seconds>\` at its time (one preview at a time; it writes render/preview.mp4), and save a still of the moment with ffmpeg to media/<slug>/review/round-${round}/<id>.png. Skip a fix you can't make safely and say why.\n\n` +
        `The fixes:\n${JSON.stringify(doable, null, 2)}`,
      { schema: FIXED, label: `fix round ${round}`, phase: 'Fix' },
    )
  : { fixes: [], cost: 'none' }

phase('Check')
const applied = (fixed ? fixed.fixes : []).filter((f) => f.status === 'applied')
const checked = await parallel(
  applied.map((f) => () => {
    const asked = doable.find((d) => d.id === f.id) || {}
    return agent(
      `Check one fix to the Everyday Case Study video "${video}" independently. You didn't make it, so don't take the fixer's word for it.\n\n` +
        `The problem: ${asked.problem} (at ${asked.at || 'no single time'})\nThe fix asked for: ${asked.fix}\nWhat the fixer says it changed: ${f.changed}\n` +
        (f.still ? `A still of the moment after the fix: ${f.still}\n` : '') +
        `\nRead the changed files (and the still, if there is one) and decide whether the problem is really fixed, and whether the edit broke anything nearby or would be undone by the next pipeline run. Read only: change nothing.`,
      { schema: CHECK, label: `check ${f.id}`, phase: 'Check' },
    ).then((v) => ({ id: f.id, problem: asked.problem, ...(v || { landed: false, evidence: 'the check did not come back', broke: '' }) }))
  }),
)

const results = checked.filter(Boolean)
const waiting = (need) => review.fixes.filter((f) => f.needs === need).map((f) => `${f.at ? `${f.at} ` : ''}${f.problem} → ${f.fix}`)
const mustLeft = review.fixes.filter((f) => f.severity === 'must' && f.needs === 'nothing' && !results.some((r) => r.id === f.id && r.landed))
return {
  round,
  verdict: review.verdict,
  failing: review.failing,
  landedFromLastRound: review.landed,
  fixed: results.filter((r) => r.landed && !r.broke).map((r) => `${r.id}: ${r.problem}`),
  notLanded: results.filter((r) => !r.landed || r.broke).map((r) => `${r.id}: ${r.problem}. ${r.broke || r.evidence}`),
  skipped: (fixed ? fixed.fixes : []).filter((f) => f.status !== 'applied').map((f) => `${f.id} (${f.status}): ${f.note}`),
  waiting: { credits: waiting('credits'), ears: waiting('ears'), download: waiting('download'), owner: waiting('owner') },
  cost: fixed ? fixed.cost : 'none',
  next:
    results.length && round < 3
      ? `Render in full (npm run render), then run round ${round + 1}.`
      : mustLeft.length
        ? `Must-fix items are still open after round ${round}: take them to the owner.`
        : 'Ready for checkpoint 2 once the waiting items are settled.',
}
