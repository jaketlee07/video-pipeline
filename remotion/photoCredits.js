// The credits a photo set shows at a frame (Photos.jsx): a free license asks for
// one while its photo is on screen. Prints and pairs stay up as more come in, so
// theirs add up. A sequence cuts from one full-screen photo to the next, so only
// the latest one's shows: the one before used to stay on beside it, crediting a
// photo that was gone.
export function creditsAt(shots, layout, frame) {
  const landed = shots.filter((s) => s.at <= frame);
  const visible = layout === "sequence" ? landed.slice(-1) : landed;
  return [...new Set(visible.map((s) => s.credit).filter(Boolean))];
}
