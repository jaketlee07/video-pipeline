// How a new picture comes in. src/render.mjs picks one for each cut from the
// video's look, by the cut's reason (src/looks.mjs): "zoom", a quick push and
// blur the way an editor cuts on a zoom (a flyover only blurs, since scaling it
// would crop its attribution); "cut", straight in; "dissolve"; "slide", the new
// picture sliding over the old; "wipe", left to right behind an accent line; and
// "iris", opening from the middle. A plan saved before cuts had kinds (only
// `cut`, true or false) zooms on every cut. Plain JavaScript, so src/prerender.mjs
// sizes a scene exactly as LongForm.jsx does.
export const LENGTH = { zoom: 8, cut: 0, dissolve: 12, slide: 14, wipe: 14, iris: 16 };
// These show the picture before underneath, so that scene runs on for their length.
export const OVER = new Set(["dissolve", "slide", "wipe", "iris"]);
export const kindOf = (scene) => (scene?.cut ? (scene.transition ?? "zoom") : null);
export const overlapOf = (scene) => (OVER.has(kindOf(scene)) ? LENGTH[kindOf(scene)] : 0);
// How long the scene at `i` is on screen: its own frames and the transition into the next.
export const shownFor = (scenes, i) => scenes[i].frames + overlapOf(scenes[i + 1]);
