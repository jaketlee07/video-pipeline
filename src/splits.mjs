// No picture stays up much longer than SPLIT_SECONDS (lesson 4: the mall video held
// one photo over 12 s, twice; Walmart 16 s; Chicago 18.8 s). The lesson alone didn't
// hold, so the footage step (src/footage.mjs) plans it, and the render places it:
//
// - a single photo or clip longer than that gets a second picture from its middle
//   (footage.json's `then`; render cuts at the nearest word, at a pause if there is one);
// - a scene with no pick of its own, which would otherwise hold the shot before it
//   for longer than that, gets one (`standIn`).
//
// Both come from the approved library only (photos/library.json), never another
// scene's pick and never stock. Other scenes' photos were matched on the name every
// line shares, and put a 2009 day camp under 1948, Navy sailors under a DC girl and
// a courthouse under an airline (Ticketmaster, Spirit, Girl Scouts, 2026-12). Each
// must fit the scene's words and not have been on screen in the last STAND_IN_GAP
// seconds. With none to spare, nothing changes here, and a photo pushes in at its
// middle instead (remotion/scenes/Footage.jsx); the plan review adds a second picture
// by hand where a hold is too long. Plain code, no network and no Claude, so npm test
// checks it.

export const SPLIT_SECONDS = 8;
export const STAND_IN_GAP = 45;
// Libraries of generic footage, and old film: never a stand-in for a real place.
export const STOCK_SOURCES = new Set(["Pixabay", "Pexels", "Coverr", "Internet Archive"]);

const MONTHS = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
const NOT_NAMES = new Set(["The", "Mayor", "People", "More", "File", "Title", "Photo", "View"]);
const wordsOf = (text) => new Set(String(text ?? "").toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
const namesOf = (text) => new Set((String(text ?? "").match(/\b\p{Lu}\p{Ll}{3,}/gu) ?? []).filter((w) => !MONTHS.test(w) && !NOT_NAMES.has(w)).map((w) => w.toLowerCase()));

/**
 * How well a picture's description (`shows`) fits a scene's words (`about`): the
 * number of words of four or more letters or digits they share ("interior", "2008"),
 * when at least two are shared and one of them is a name ("Randall", "Lansing"),
 * so one town's photo is never offered for another's; otherwise 0.
 */
export function fitScore(about, shows) {
  const words = wordsOf(about);
  const shared = [...wordsOf(shows)].filter((w) => words.has(w)).length;
  const named = [...namesOf(shows)].some((w) => words.has(w));
  return shared >= 2 && named ? shared : 0;
}

const single = (pick) => Boolean(pick) && ["photo", "video"].includes(pick.kind);
const keyOf = (pick) => pick.file ?? pick.id;

/**
 * Sets `then` and `standIn` on footage entries (and clears old ones), and returns
 * what it did: [{ id, kind: "then" | "standIn", pick, seconds }].
 * `scenes`: every scene of the plan, in order ({ id, type, visual, place, narration,
 * person }); `entries`: footage.json's entries by scene id ({ type, seconds, pick });
 * `startOf`: each scene's start in seconds; `library`: the library's photos, as picks.
 */
export function planSplits(scenes, entries, startOf, library = []) {
  for (const e of entries.values()) {
    // One set by hand (`hand: true` on it) stays.
    if (!e.then?.hand) delete e.then;
    if (!e.standIn?.hand) delete e.standIn;
  }
  const lengthOf = (s) => entries.get(s?.id)?.seconds ?? 0;
  // Where each picture is on screen already, by the scenes' own picks.
  const shown = [];
  for (const s of scenes) {
    const pick = entries.get(s.id)?.pick;
    if (!pick) continue;
    const from = startOf.get(s.id) ?? 0;
    for (const p of [...(pick.kind === "set" ? pick.shots : [pick]), entries.get(s.id).then].filter(Boolean)) shown.push({ key: keyOf(p), from, to: from + lengthOf(s) });
  }
  const pool = [...new Map(library.filter((p) => !p.person && !STOCK_SOURCES.has(p.source)).map((p) => [keyOf(p), p])).values()];
  const free = (p, from, to) => !shown.some((x) => x.key === keyOf(p) && x.from - STAND_IN_GAP < to && from < x.to + STAND_IN_GAP);
  const find = (s, from, to, not = null) => {
    const about = `${s.visual ?? ""} ${s.place ?? ""} ${s.narration ?? ""}`;
    const best = pool
      .filter((p) => keyOf(p) !== not && free(p, from, to))
      .map((p) => ({ p, score: fitScore(about, p.title ?? p.about ?? "") }))
      .filter((x) => x.score)
      .sort((a, b) => b.score - a.score)[0];
    if (!best) return null;
    shown.push({ key: keyOf(best.p), from, to });
    return best.p;
  };

  const done = [];
  for (const [i, s] of scenes.entries()) {
    const e = entries.get(s.id);
    // Photo sets, people's portraits, aerials and a number's backdrop are left alone.
    if (!e || !["image", "stock"].includes(e.type) || s.person || s.photos || e.then || e.standIn) continue;
    const from = startOf.get(s.id) ?? 0;
    const length = lengthOf(s);
    if (single(e.pick) && length > SPLIT_SECONDS) {
      const then = find(s, from + length / 2, from + length, keyOf(e.pick));
      if (then) {
        e.then = then;
        done.push({ id: s.id, kind: "then", pick: then, seconds: length });
      }
      continue;
    }
    // The render holds the shot before an empty scene (src/render.mjs, `holds`).
    const before = entries.get(scenes[i - 1]?.id);
    const held = before?.then ? lengthOf(scenes[i - 1]) / 2 : lengthOf(scenes[i - 1]);
    if (!e.pick && e.type !== "aerial" && single(before?.pick) && held + length > SPLIT_SECONDS) {
      const standIn = find(s, from, from + length, keyOf(before.then ?? before.pick));
      if (standIn) {
        e.standIn = standIn;
        done.push({ id: s.id, kind: "standIn", pick: standIn, seconds: held + length });
      }
    }
  }
  return done;
}

/**
 * The same library photo picked for two scenes less than STAND_IN_GAP seconds
 * apart (a library photo can be offered to every scene it fits): the later one
 * gives it up. `picks`: [{ id, start, pick }] in order. Returns the ids to clear.
 */
export function repeatedLibrary(picks) {
  const last = new Map();
  const repeats = [];
  for (const { id, start, pick } of picks) {
    if (!pick?.local) continue;
    const key = keyOf(pick);
    if (last.has(key) && start - last.get(key) < STAND_IN_GAP) {
      repeats.push(id);
      continue;
    }
    last.set(key, start);
  }
  return repeats;
}
