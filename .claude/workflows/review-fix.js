export const meta = {
  name: 'review-fix',
  description: 'One round of the video review-and-fix loop: review the render, apply the fixes that need nothing from the owner, check each with a preview',
  whenToUse: 'After a full npm run render of an Everyday Case Study video, before checkpoint 2. One round per full render, up to three rounds. args: { video: "<title words>", round: 1 }',
  phases: [
    { title: 'Review', detail: 'youtube-reviewer video review, every fix sorted by what it needs' },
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
const review = await agent(
  `Video review of "${video}", round ${round} of the review-and-fix loop.\n\n` +
    `Run \`npm run review -- "${video}"\` first (it skips itself when the material is up to date with the render), then do the video review as your instructions describe, writing review/review.md.` +
    (round > 1
      ? ` This is a re-review after fixes: start from this video's fixes.md (the lines from the last round), say which landed, and look for anything the fixes broke as well as what's still open.`
      : '') +
    `\n\nThen return every fix you list. For each, say what it needs:\n` +
    `- nothing: a file edit, a footage swap or re-pick, a re-plan, or a preview render (Claude API spend is fine);\n` +
    `- credits: re-voicing narration or new sound from ElevenLabs;\n` +
    `- ears: someone has to listen to the audio to judge it;\n` +
    `- download: a meeting recording or photo has to be fetched;\n` +
    `- owner: a judgment call that's the owner's (the story, a claim's wording, taste).`,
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
