// When each change of a then-and-now map starts (ThenNow.jsx), shared with the
// sound effects (src/sfx.mjs): the narrator's cue, in frames, or, without one,
// spread evenly between 30% and 75% of the scene, each picture held at least
// about 3 s and the last change done before the end.
export const WIPE_SECONDS = 1.3;

export function wipeTimes(count, cues = [], frames, fps) {
  const spread = (i) => Math.round(frames * (count === 1 ? 0.42 : 0.3 + (0.45 * i) / (count - 1)));
  const times = Array.from({ length: count }, (_, i) => cues?.[i] ?? spread(i));
  for (let i = 0; i < count; i++) {
    const earliest = i === 0 ? 2 * fps : times[i - 1] + (WIPE_SECONDS + 1.6) * fps;
    times[i] = Math.round(Math.min(Math.max(times[i], earliest), frames - (count - i) * 1.5 * fps));
  }
  return times;
}
