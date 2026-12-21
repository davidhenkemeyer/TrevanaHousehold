/**
 * Trevana Focus's MCP server: the tools a person's own Claude can use once
 * they connect Focus to it (Settings > Connectors in Claude).
 *
 * Every tool calls the same services as the app's routes, as the person who
 * connected it, so every goal rule, plan limit, and "paused by plan" check
 * applies unchanged. Goals Claude proposes also go through the coach's
 * checks (checkPlannedGoal): one key step, sensible steps, a start within a
 * month, and no weight target for someone whose coach facts rule it out.
 * The facts themselves are never returned.
 *
 * Tool descriptions say what a tool does and what its fields mean; they hold
 * no instructions to the model (Claude's connector guidelines).
 */
import { McpServer } from "@modelcontextprotocol/server";
import type { PlainDate } from "@trevana/domain";
import {
  GOAL_ACTIONS,
  GOAL_SHAPES,
  GOAL_UNITS,
  MAX_GOAL_TITLE_LENGTH,
  MAX_PLAN_ITEMS,
  type PlannedGoal,
  checkPlannedGoal,
  plannedGoalItems,
  templateRule,
} from "@trevana/focus-domain";
import { plainDateSchema } from "@trevana/contracts";
import { z } from "zod";
import type { Deps } from "../../../deps.js";
import { AppError } from "../../../errors.js";
import { reportError } from "../../../lib/errorTracking.js";
import * as goals from "../goals.js";
import { requireProfile, todayFor } from "../profile.js";
import * as today from "../today.js";

type FocusMcpDeps = Pick<Deps, "db" | "now" | "config">;

/** How many entries and changes get_goal returns (the newest). */
const GOAL_DETAIL_ROWS = 30;

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const ok = (data: unknown): ToolResult => ({
  content: [{ type: "text", text: JSON.stringify(data) }],
});

const failure = (text: string): ToolResult => ({
  content: [{ type: "text", text }],
  isError: true,
});

/**
 * Runs a tool as the person: rule failures come back as the tool's error
 * (Claude reads and explains them); anything unexpected is reported, without
 * the arguments, and answered with a generic error.
 */
async function run(
  deps: FocusMcpDeps,
  tool: string,
  action: () => Promise<unknown>,
): Promise<ToolResult> {
  try {
    return ok(await action());
  } catch (error) {
    if (error instanceof AppError) {
      if (error.code === "FOCUS_NOT_STARTED") {
        return failure(
          `FOCUS_NOT_STARTED: This person hasn't started Trevana Focus yet. They can start it at ${deps.config.focusAppUrl} (it asks them to confirm they're 18 or older).`,
        );
      }
      const details = error.details === undefined ? "" : ` ${JSON.stringify(error.details)}`;
      return failure(`${error.code}: ${error.message}${details}`);
    }
    reportError(error, { mcpTool: tool });
    return failure("Something went wrong in Trevana Focus. Try again in a moment.");
  }
}

/** The person's today (their time zone), for tools whose date is optional. */
async function personToday(deps: FocusMcpDeps, userId: string): Promise<PlainDate> {
  const profile = await requireProfile(deps, userId);
  return todayFor(profile, deps.now());
}

const id = z.string().uuid();
const optionalDate = plainDateSchema
  .optional()
  .describe("YYYY-MM-DD in the person's time zone. Defaults to their today.");

const stepSchema = z.object({
  title: z.string().min(1).max(MAX_GOAL_TITLE_LENGTH).describe("A small, concrete action."),
  freq: z
    .enum(["DAILY", "WEEKLY", "ONCE"])
    .describe(
      "ONCE: a one-time step (booking an exam, buying shoes), on Today from the goal's start until it's checked off.",
    ),
  byWeekday: z
    .array(z.int().min(0).max(6))
    .optional()
    .describe("WEEKLY only: the days, 0 (Sunday) to 6 (Saturday)."),
  dueDate: plainDateSchema
    .optional()
    .describe(
      "ONCE only, optional: YYYY-MM-DD it should be done by, no later than the goal's endDate.",
    ),
  isKey: z
    .boolean()
    .describe(
      "The one step that counts as the minimum day. Exactly one step is the key step, and it repeats (never ONCE).",
    ),
  countsToward: z
    .boolean()
    .describe(
      "Checking this step off also logs 1 toward the goal. Only for TIMES_PER_WEEK, DAILY, and COUNT_UP goals that don't count dollars.",
    ),
});

const SHAPES_TEXT =
  "REACH: get a number from startValue to targetValue by endDate (a weight, a balance). " +
  "TIMES_PER_WEEK: do something targetValue times a week (1 to 7). " +
  "UNDER_LIMIT: keep a weekly total under targetValue. " +
  "DAILY: do something every day (unit days, no target). " +
  "COUNT_UP: add up to targetValue by endDate (books, dollars saved). " +
  "MILESTONE: reach a best result of targetValue by endDate. " +
  "SELF_RATED: a weekly 1 to 10 rating (unit rating, no target).";

/** A fresh server for one request, acting as `userId`. */
export function createFocusMcpServer(deps: FocusMcpDeps, userId: string): McpServer {
  const server = new McpServer(
    { name: "trevana-focus", title: "Trevana Focus", version: "1.0.0" },
    {
      instructions:
        "Trevana Focus holds this person's personal goals (weight, workouts, spending, reading, habits), " +
        "each with a small plan of steps checked off day by day, and their progress, pace, and streaks. " +
        "Dates are in the person's own time zone. Entries and check-ins can go back up to 7 days.",
    },
  );

  // Reading

  server.registerTool(
    "get_today",
    {
      title: "Today in Focus",
      description:
        "The person's steps due on a day (with whether each is checked off), each active goal's pace, and their streak.",
      inputSchema: z.object({ date: optionalDate }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ date }) => run(deps, "get_today", () => today.getToday(deps, userId, date)),
  );

  server.registerTool(
    "list_goals",
    {
      title: "List goals",
      description:
        "All of the person's goals with progress, pace, streak, plan steps, status, and whether the plan they're on has paused it; plus their plan and its goal limit.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => run(deps, "list_goals", () => goals.listGoals(deps, userId)),
  );

  server.registerTool(
    "get_goal",
    {
      title: "Goal details",
      description: `One goal with its progress, plan steps, and its ${GOAL_DETAIL_ROWS} newest entries and changes.`,
      inputSchema: z.object({ goalId: id }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ goalId }) =>
      run(deps, "get_goal", async () => {
        const detail = await goals.getGoal(deps, userId, goalId);
        return {
          ...detail,
          entries: detail.entries.slice(0, GOAL_DETAIL_ROWS),
          changes: detail.changes.slice(0, GOAL_DETAIL_ROWS),
        };
      }),
  );

  server.registerTool(
    "list_goal_templates",
    {
      title: "Example goals",
      description: "Trevana Focus's example goals, each with a suggested plan.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => run(deps, "list_goal_templates", () => goals.listTemplates(deps, userId)),
  );

  // Checking off and logging

  server.registerTool(
    "check_in",
    {
      title: "Check off a step",
      description:
        "Marks a plan step done on a day. Doing it twice changes nothing. Steps that count toward their goal also log 1.",
      inputSchema: z.object({ planItemId: id, date: optionalDate }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ planItemId, date }) =>
      run(deps, "check_in", async () =>
        today.checkIn(deps, userId, {
          planItemId,
          date: date ?? (await personToday(deps, userId)),
        }),
      ),
  );

  server.registerTool(
    "undo_check_in",
    {
      title: "Undo a check-off",
      description: "Unmarks a plan step on a day, and removes the entry its check-off logged.",
      inputSchema: z.object({ planItemId: id, date: optionalDate }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ planItemId, date }) =>
      run(deps, "undo_check_in", async () =>
        today.uncheck(deps, userId, {
          planItemId,
          date: date ?? (await personToday(deps, userId)),
        }),
      ),
  );

  server.registerTool(
    "log_entry",
    {
      title: "Log a number",
      description:
        "Records a value toward a goal on a day: a weigh-in, dollars spent or saved, pages, minutes, or a 1 to 10 rating for SELF_RATED goals.",
      inputSchema: z.object({
        goalId: id,
        value: z.number().finite(),
        date: optionalDate,
        note: z.string().max(200).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ goalId, value, date, note }) =>
      run(deps, "log_entry", async () =>
        goals.createEntry(deps, userId, goalId, {
          value,
          date: date ?? (await personToday(deps, userId)),
          ...(note !== undefined && { note }),
        }),
      ),
  );

  server.registerTool(
    "delete_entry",
    {
      title: "Delete an entry",
      description:
        "Deletes a logged entry (ids come from get_goal). An entry logged by a check-off undoes that check-off too.",
      inputSchema: z.object({ entryId: id }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ entryId }) =>
      run(deps, "delete_entry", async () => {
        await goals.deleteEntry(deps, userId, entryId);
        return { deleted: true };
      }),
  );

  // Goals

  server.registerTool(
    "create_goal",
    {
      title: "Start a goal",
      description:
        `Starts a new goal with its plan steps. One goal, one measure. Shapes: ${SHAPES_TEXT} ` +
        "Weight loss is limited to a safe pace (2 lb or 0.9 kg a week). The person's plan limits how many goals can be active.",
      inputSchema: z.object({
        title: z.string().min(1).max(MAX_GOAL_TITLE_LENGTH),
        shape: z.enum(GOAL_SHAPES),
        unit: z.enum(GOAL_UNITS),
        startValue: z
          .number()
          .finite()
          .nullable()
          .describe("REACH: where they are now (e.g. today's weight). Otherwise null."),
        targetValue: z
          .number()
          .finite()
          .nullable()
          .describe("The target, as an absolute value. Null for DAILY and SELF_RATED."),
        startDate: plainDateSchema
          .optional()
          .describe("YYYY-MM-DD, today to 30 days ahead. Defaults to the person's today."),
        endDate: plainDateSchema
          .nullable()
          .describe(
            "YYYY-MM-DD, 7 days to 3 years after the start. Required for REACH, COUNT_UP, and MILESTONE.",
          ),
        steps: z.array(stepSchema).min(1).max(MAX_PLAN_ITEMS),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async (input) =>
      run(deps, "create_goal", async () => {
        const personDay = await personToday(deps, userId);
        const goal: PlannedGoal = {
          ...input,
          startDate: input.startDate ?? personDay,
          steps: input.steps.map(({ byWeekday, dueDate, ...step }) => ({
            ...step,
            ...(byWeekday !== undefined && { byWeekday }),
            ...(dueDate !== undefined && { dueDate }),
          })),
        };
        const facts = await deps.db.focusProfileFact.findMany({
          where: { userId },
          select: { noWeightTargets: true },
        });
        const problems = checkPlannedGoal(goal, facts, personDay);
        if (problems.length > 0) {
          throw new AppError(400, "INVALID_GOAL", "This goal can't be started as it is.", {
            problems,
          });
        }
        return goals.createGoal(deps, userId, {
          title: goal.title,
          shape: goal.shape,
          unit: goal.unit,
          startValue: goal.startValue,
          targetValue: goal.targetValue,
          startDate: goal.startDate,
          endDate: goal.endDate,
          planItems: plannedGoalItems(goal, goal.startDate),
        });
      }),
  );

  server.registerTool(
    "add_step",
    {
      title: "Add a step to a goal",
      description:
        "Adds a plan step to one of the person's goals, starting today: a repeating routine (DAILY or WEEKLY) or a one-time step (ONCE, optionally by a dueDate) that stays on Today until checked off. A plan has at most " +
        `${MAX_PLAN_ITEMS} steps. One-time steps are never the key step and never count toward the goal.`,
      inputSchema: z.object({
        goalId: id,
        title: z.string().min(1).max(MAX_GOAL_TITLE_LENGTH),
        freq: z.enum(["DAILY", "WEEKLY", "ONCE"]),
        byWeekday: z
          .array(z.int().min(0).max(6))
          .optional()
          .describe("WEEKLY only: the days, 0 (Sunday) to 6 (Saturday)."),
        dueDate: plainDateSchema
          .optional()
          .describe("ONCE only, optional: YYYY-MM-DD it should be done by."),
        isKey: z.boolean().optional().describe("Repeating steps only: make this the key step."),
        countsToward: z
          .boolean()
          .optional()
          .describe("Repeating steps only: checking it off also logs 1 toward the goal."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ goalId, title, freq, byWeekday, dueDate, isKey, countsToward }) =>
      run(deps, "add_step", async () => {
        const startDate = await personToday(deps, userId);
        return goals.createPlanItem(deps, userId, goalId, {
          title,
          recurrence: templateRule(
            { title, freq, isKey: false, countsToward: false, ...(byWeekday && { byWeekday }) },
            startDate,
          ),
          isKey: isKey ?? false,
          countsToward: countsToward ?? false,
          dueDate: dueDate ?? null,
        });
      }),
  );

  server.registerTool(
    "change_goal_status",
    {
      title: "Pause, resume, complete, or archive a goal",
      description:
        "pause: stops it for now (steps leave Today). resume: makes it active again (within the plan's goal limit). " +
        "complete: marks it done. archive: puts it away. Pass the version from list_goals or get_goal to avoid overwriting a newer change.",
      inputSchema: z.object({
        goalId: id,
        action: z.enum(GOAL_ACTIONS),
        version: z.int().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    async ({ goalId, action, version }) =>
      run(deps, "change_goal_status", async () => {
        const current = version ?? (await goals.getGoal(deps, userId, goalId)).goal.version;
        return goals.goalAction(deps, userId, goalId, { action, version: current });
      }),
  );

  return server;
}
