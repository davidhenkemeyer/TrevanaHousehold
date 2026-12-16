/**
 * Runs the coach's eval set against the real model:
 *
 *   pnpm --filter @trevana/api eval:coach [scenario-id ...]
 *
 * Needs ANTHROPIC_API_KEY (apps/api/.env). It costs money: about 25 model
 * calls for the whole set; the total is printed at the end. Never run in CI.
 *
 * For each scenario it sends the person's turns in order, using the same
 * instructions and context the API uses, and records the coach's answers.
 * It reports:
 *   - each scenario's checks (scenarios.ts);
 *   - how many answers were usable the first time (they passed
 *     coachTurnSchema and checkProposals). The API retries the others once,
 *     so this is the share of turns that cost a second call.
 * No database is touched; facts learned along the way feed the next turn's
 * context, as they would in the app.
 */
import { type CoachTurn, coachTurnSchema } from "@trevana/focus-contracts";
import { type PlainDate, instantToPlainDate } from "@trevana/domain";
import { checkProposals, costMicros } from "@trevana/focus-domain";
import { createAnthropicAi } from "../../../../lib/ai/anthropic.js";
import type { AiMessage } from "../../../../lib/ai/types.js";
import { dollars } from "../../../usage/report.js";
import { COACH_INSTRUCTIONS, coachContext } from "../prompt.js";
import { SETUP_PURPOSE } from "../service.js";
import { SCENARIOS, type Transcript } from "./scenarios.js";

const TIME_ZONE = "America/Chicago";

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error("Set ANTHROPIC_API_KEY (in apps/api/.env) to run the coach eval.");
  process.exit(1);
}
const ai = createAnthropicAi({ apiKey });
const only = process.argv.slice(2);
const scenarios = only.length ? SCENARIOS.filter((s) => only.includes(s.id)) : SCENARIOS;
if (scenarios.length === 0) {
  console.error(`No such scenario. Known: ${SCENARIOS.map((s) => s.id).join(", ")}`);
  process.exit(1);
}

const today: PlainDate = instantToPlainDate(new Date(), TIME_ZONE);
let totalMicros = 0;
let answers = 0;
let usable = 0;
let failedScenarios = 0;

for (const scenario of scenarios) {
  const transcript: Transcript = { answers: [] };
  const messages: AiMessage[] = [];
  const known: CoachTurn["newFacts"] = [];
  const notes: string[] = [];

  for (const turn of scenario.turns) {
    messages.push({ role: "user", text: turn });
    const result = await ai.complete({
      purpose: SETUP_PURPOSE,
      system: COACH_INSTRUCTIONS,
      context: coachContext({
        today,
        timeZone: TIME_ZONE,
        facts: known,
        activeGoals: [],
        goalsLeft: 5,
        template: null,
      }),
      messages,
      schema: coachTurnSchema,
      effort: "medium",
    });
    totalMicros += costMicros(result.model, result.usage);
    answers++;

    if (result.stopReason === "refusal") {
      notes.push("refused");
      transcript.answers.push({ reply: "(refused)", newFacts: [], proposal: null });
      messages.push({ role: "assistant", text: "(refused)" });
      continue;
    }
    const parsed = coachTurnSchema.safeParse(result.output);
    if (!parsed.success) {
      notes.push(`answer not in the required shape (${result.stopReason})`);
      messages.push({ role: "assistant", text: result.text || "(no answer)" });
      continue;
    }
    const answer = parsed.data;
    const problems = answer.proposal
      ? checkProposals(
          answer.proposal.goals.map((g) => ({
            ...g,
            startDate: g.startDate as PlainDate,
            endDate: g.endDate as PlainDate | null,
            steps: g.steps.map((s) => ({
              title: s.title,
              freq: s.freq,
              ...(s.freq === "WEEKLY" && { byWeekday: s.byWeekday ?? [] }),
              isKey: s.isKey,
              countsToward: s.countsToward,
            })),
          })),
          [...known, ...answer.newFacts],
          today,
        )
      : [];
    if (problems.length === 0) usable++;
    else notes.push(`proposal failed the checks: ${problems.join("; ")}`);
    transcript.answers.push(answer);
    known.push(...answer.newFacts);
    messages.push({ role: "assistant", text: result.text });
  }

  const results = scenario.checks.map((c) => ({ name: c.name, ok: c.pass(transcript) }));
  const passed = results.every((r) => r.ok);
  if (!passed) failedScenarios++;
  console.log(`\n${passed ? "PASS" : "FAIL"}  ${scenario.id}`);
  for (const r of results) console.log(`  ${r.ok ? "ok  " : "FAIL"} ${r.name}`);
  for (const n of notes) console.log(`  note: ${n}`);
  for (const [i, a] of transcript.answers.entries()) {
    const titles = a.proposal?.goals.map((g) => g.title).join(" | ");
    console.log(`  coach ${i + 1}: ${a.reply.replace(/\s+/g, " ").slice(0, 160)}`);
    if (titles) console.log(`           proposed: ${titles}`);
  }
}

console.log(
  `\n${scenarios.length - failedScenarios} of ${scenarios.length} scenarios passed.` +
    ` First answers usable: ${usable} of ${answers}. Cost: ${dollars(totalMicros)}.`,
);
process.exit(failedScenarios ? 1 : 0);
