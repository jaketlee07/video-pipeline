// The hook round, inside npm run draft: four openings written four different ways,
// then a separate critic call that ranks them against the pitch's promise, the
// brief and the Hook lessons, picks one and fixes its problems. The script is then
// written around the winner. Two Claude calls, about $0.50.
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { ask, prompt } from "./claude.mjs";

const Hooks = z.object({
  hooks: z.array(z.object({ opening: z.string().describe("Which opening: 'A scene', 'Someone in it', 'The document', ..."), text: z.string() })).describe("Four"),
});
const Critique = z.object({
  ranked: z.array(z.object({ hook: z.number().int().describe("Hook number, from 1"), score: z.number().int().describe("Out of 10"), problems: z.array(z.string()) })).describe("Every hook, best first"),
  winner: z.number().int(),
  why: z.string().describe("One sentence"),
  final: z.string().describe("The winner as the script will use it, with its problems fixed"),
});

const NO_PITCH = "No pitch was made for this video: judge the promise from the title alone.";

export async function hookRound({ title, brief, pitch, system }) {
  const vars = { title, brief, pitch: pitch || NO_PITCH };
  const written = Hooks.parse(
    JSON.parse(await ask({ label: "hooks", system, user: prompt("hooks", vars), format: betaZodOutputFormat(Hooks), maxTokens: 32000 })),
  ).hooks;
  const listing = written.map((h, i) => `### Hook ${i + 1}: ${h.opening}\n\n${h.text}`).join("\n\n");
  const critique = Critique.parse(
    JSON.parse(await ask({ label: "hook-critic", system, user: prompt("hook-critic", { ...vars, hooks: listing }), format: betaZodOutputFormat(Critique), maxTokens: 32000 })),
  );
  const winner = written[critique.winner - 1] ? critique.winner : critique.ranked[0]?.hook ?? 1;
  const scoreOf = new Map(critique.ranked.map((r) => [r.hook, r]));
  const order = [...critique.ranked.map((r) => r.hook), ...written.map((_, i) => i + 1)].filter((n, i, a) => written[n - 1] && a.indexOf(n) === i);
  const section = [
    `> Not narrated. Four openings were written and a critic ranked them; the Script's Hook is #${winner} (${written[winner - 1].opening}), with the critic's fixes. ${critique.why} To try another, paste it over the Hook part of the Script.`,
    ...order.map((n) => {
      const r = scoreOf.get(n);
      const head = `### ${n}. ${written[n - 1].opening}${r ? ` (${r.score}/10)` : ""}${n === winner ? " (narrated, as fixed)" : ""}`;
      const problems = r?.problems.length ? `> Problems: ${r.problems.join(" ")}` : "> Problems: none found.";
      return [head, problems, written[n - 1].text].join("\n\n");
    }),
  ].join("\n\n");
  return { hooks: written, critique, winner, final: critique.final.trim(), choice: `${written[winner - 1].opening}: ${critique.why}`, section };
}
