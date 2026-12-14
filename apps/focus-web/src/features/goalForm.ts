/**
 * The New goal / Edit goal form: its fields for each goal shape, how a
 * template fills it, and how it becomes the API's request. The API checks
 * everything again (validateGoal); this only turns text fields into numbers
 * and says which fields a shape needs.
 */
import type { CreateGoalBody, GoalTemplateDto } from "@trevana/focus-contracts";
import type { GoalShape, GoalUnit } from "@trevana/focus-domain";

export interface GoalForm {
  templateId: string | null;
  title: string;
  shape: GoalShape;
  unit: GoalUnit;
  /** REACH: where you are now. MILESTONE: your best now (optional). */
  start: string;
  /** The target, or with `changeSign` the amount to change by ("15" pounds to lose). */
  target: string;
  /** -1 or 1 when the target is a change from the start (from a template); null otherwise. */
  changeSign: -1 | 1 | null;
  startDate: string;
  /** "" for no end date. */
  endDate: string;
}

export const SHAPE_OPTIONS: readonly { value: GoalShape; label: string; hint: string }[] = [
  {
    value: "REACH",
    label: "Reach a number",
    hint: "A weight, a balance: from where you are to a target.",
  },
  { value: "TIMES_PER_WEEK", label: "Times a week", hint: "Work out 3 times a week." },
  { value: "UNDER_LIMIT", label: "Stay under a limit", hint: "Spend under $100 a week." },
  { value: "DAILY", label: "Every day", hint: "Something you do daily." },
  { value: "COUNT_UP", label: "Add up to a total", hint: "Read 12 books, save $1,500." },
  { value: "MILESTONE", label: "Hit a best result", hint: "Run a 5K under 30 minutes." },
  {
    value: "SELF_RATED",
    label: "Rate it yourself",
    hint: "Anything hard to measure: a weekly 1–10.",
  },
];

/** The units that make sense for each shape (the first is the default). */
export const UNITS_FOR: Record<GoalShape, readonly GoalUnit[]> = {
  REACH: ["lb", "kg", "usd"],
  TIMES_PER_WEEK: ["workouts", "runs", "sessions", "times"],
  UNDER_LIMIT: ["usd"],
  DAILY: ["days"],
  COUNT_UP: ["books", "usd", "pages", "workouts", "runs", "sessions", "times"],
  MILESTONE: ["minutes", "lb", "kg"],
  SELF_RATED: ["rating"],
};

export const UNIT_LABELS: Record<GoalUnit, string> = {
  lb: "pounds",
  kg: "kilograms",
  usd: "dollars",
  books: "books",
  workouts: "workouts",
  runs: "runs",
  sessions: "sessions",
  minutes: "minutes",
  pages: "pages",
  times: "times",
  days: "days",
  rating: "rating",
};

/** Which number fields a shape shows, with their labels. */
export function fieldsFor(form: Pick<GoalForm, "shape" | "unit" | "changeSign">): {
  start: string | null;
  target: string | null;
  needsEnd: boolean;
} {
  const unit = UNIT_LABELS[form.unit];
  switch (form.shape) {
    case "REACH":
      return {
        start: `Where you are now (${unit})`,
        target:
          form.changeSign === -1
            ? `How much to lose (${unit})`
            : form.changeSign === 1
              ? `How much to gain (${unit})`
              : `Your target (${unit})`,
        needsEnd: true,
      };
    case "TIMES_PER_WEEK":
      return { start: null, target: "Times a week", needsEnd: false };
    case "UNDER_LIMIT":
      return { start: null, target: "Weekly limit ($)", needsEnd: false };
    case "COUNT_UP":
      return { start: null, target: `Target (${unit})`, needsEnd: true };
    case "MILESTONE":
      return {
        start: `Your best now, if you know it (${unit})`,
        target: `Target (${unit})`,
        needsEnd: true,
      };
    default:
      return { start: null, target: null, needsEnd: false };
  }
}

export function blankForm(today: string): GoalForm {
  return {
    templateId: null,
    title: "",
    shape: "TIMES_PER_WEEK",
    unit: "workouts",
    start: "",
    target: "3",
    changeSign: null,
    startDate: today,
    endDate: "",
  };
}

export function formFromTemplate(t: GoalTemplateDto): GoalForm {
  const change = t.targetIsChange ? (t.targetValue < 0 ? -1 : 1) : null;
  return {
    templateId: t.id,
    title: t.title,
    shape: t.shape,
    unit: t.unit,
    start: t.startValue === null ? "" : String(t.startValue),
    target: String(change === null ? t.targetValue : Math.abs(t.targetValue)),
    changeSign: change,
    startDate: t.startDate,
    endDate: t.endDate ?? "",
  };
}

/** A shape change keeps what still fits and resets the rest. */
export function withShape(form: GoalForm, shape: GoalShape): GoalForm {
  const units = UNITS_FOR[shape];
  return {
    ...form,
    shape,
    unit: units.includes(form.unit) ? form.unit : units[0]!,
    changeSign: null,
    start: shape === "REACH" || shape === "MILESTONE" ? form.start : "",
    target: fieldsFor({ shape, unit: form.unit, changeSign: null }).target ? form.target : "",
  };
}

/**
 * Reads a number the way people type it: "182.4", "1,500", "$100", and for
 * times "29:30" (minutes:seconds). Null when it isn't a number.
 */
export function parseAmount(text: string, unit?: GoalUnit): number | null {
  const clean = text.trim().replace(/[$,\s]/g, "");
  if (clean === "") return null;
  if (unit === "minutes" && /^\d+:\d{1,2}$/.test(clean)) {
    const [m, s] = clean.split(":").map(Number) as [number, number];
    return s < 60 ? Math.round((m + s / 60) * 1000) / 1000 : null;
  }
  if (!/^-?\d*\.?\d+$/.test(clean)) return null;
  return Number(clean);
}

/** The request to create the goal, or the first problem to show. */
export function toCreateBody(
  form: GoalForm,
): { body: Omit<CreateGoalBody, "planItems">; error?: never } | { error: string; body?: never } {
  const title = form.title.trim();
  if (!title) return { error: "Give the goal a name." };
  const fields = fieldsFor(form);
  const start = parseAmount(form.start, form.unit);
  const target = parseAmount(form.target, form.unit);
  if (fields.start && form.shape === "REACH" && start === null) {
    return { error: "Enter where you are now." };
  }
  if (fields.target && target === null) return { error: "Enter a target." };
  if (fields.needsEnd && !form.endDate) return { error: "Choose a date to reach it by." };
  const targetValue =
    !fields.target || target === null
      ? null
      : form.changeSign !== null && start !== null
        ? Math.round((start + form.changeSign * target) * 100) / 100
        : target;
  return {
    body: {
      ...(form.templateId && { templateId: form.templateId }),
      title,
      shape: form.shape,
      unit: form.unit,
      startValue: fields.start ? start : null,
      targetValue,
      startDate: form.startDate,
      endDate: form.endDate || null,
    },
  };
}

/** How the log asks for a value, per shape (null: a check-off is the only log). */
export function logInputFor(
  shape: GoalShape,
  unit: GoalUnit,
): { label: string; fixed?: number } | null {
  switch (shape) {
    case "REACH":
      return {
        label: unit === "usd" ? "Your balance now ($)" : `Today's weight (${UNIT_LABELS[unit]})`,
      };
    case "UNDER_LIMIT":
      return { label: "Amount spent ($)" };
    case "COUNT_UP":
      return unit === "usd"
        ? { label: "Amount saved ($)" }
        : { label: `How many ${UNIT_LABELS[unit]}` };
    case "MILESTONE":
      return {
        label: unit === "minutes" ? "Your time (mm:ss)" : `Your result (${UNIT_LABELS[unit]})`,
      };
    case "TIMES_PER_WEEK":
    case "DAILY":
      return { label: "Done one", fixed: 1 };
    case "SELF_RATED":
      return { label: "How's it going, 1 to 10?" };
  }
}
