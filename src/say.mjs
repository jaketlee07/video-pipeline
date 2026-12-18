// Words the voice gets wrong, respelled for the voice only: media/<slug>/say.json,
// { "Louisville": "Louieville" }. The script, the captions and every timing keep the
// real spelling; only the paragraphs with a respelled word are voiced again.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function sayings(dir) {
  const path = join(dir, "say.json");
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
}

/**
 * `text` as it's sent to the voice, whole words only: { sent, restore }. `restore`
 * turns the voice's character timings for `sent` back into timings for `text`,
 * spreading a respelled word's time evenly over its real letters.
 */
export function respell(text, say) {
  const words = Object.keys(say).sort((a, b) => b.length - a.length);
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const found = words.length ? [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped.join("|")})(?![\\p{L}\\p{N}])`, "gu"))] : [];
  const pieces = []; // { real, sent } in order
  let at = 0;
  for (const m of found) {
    pieces.push({ real: text.slice(at, m.index), sent: text.slice(at, m.index) }, { real: m[0], sent: say[m[0]] });
    at = m.index + m[0].length;
  }
  pieces.push({ real: text.slice(at), sent: text.slice(at) });
  const sent = pieces.map((p) => p.sent).join("");
  const restore = (alignment) => {
    if (sent === text || alignment?.characters.join("") !== sent) return alignment;
    const { character_start_times_seconds: starts, character_end_times_seconds: ends } = alignment;
    const out = { characters: [], character_start_times_seconds: [], character_end_times_seconds: [] };
    const put = (c, start, end) => {
      out.characters.push(c);
      out.character_start_times_seconds.push(start);
      out.character_end_times_seconds.push(end);
    };
    // Indexed as the voice does: its characters, joined, are the text it was sent.
    let i = 0;
    for (const p of pieces) {
      const n = p.sent.length;
      if (p.real === p.sent) for (let k = 0; k < n; k++) put(p.real[k], starts[i + k], ends[i + k]);
      else {
        const [from, to] = [starts[i], ends[i + n - 1]];
        const each = (to - from) / p.real.length;
        for (let k = 0; k < p.real.length; k++) put(p.real[k], from + k * each, from + (k + 1) * each);
      }
      i += n;
    }
    return out;
  };
  return { sent, restore };
}
