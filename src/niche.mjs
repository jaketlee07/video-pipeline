// Who we compare ourselves with: `npm run ideas` (topics) and `npm run competitors`
// (what's working right now) both read these. They're the channel's own, in
// channels/<slug>/channel.json (src/channel.mjs), so each channel compares itself
// with its own niche.
import { channel } from "./channel.mjs";

// Explainer channels in the niche, by @handle.
export const CHANNELS = channel().competitors;

// Searches for smaller channels breaking out on the channel's kind of story, which
// the competitor watch runs each time (100 of the 10,000 free daily quota units each).
export const SEARCHES = channel().searches;
