/**
 * The fields of a task, for creating one and for editing: title, team,
 * assignees, reviewer, due date, estimate, description, and checklist.
 * Returns the body the API wants, or an error message for the person.
 */
import type { ChecklistItem, CreateTaskBody, WorkspaceDetail } from "@trevana/team-contracts";
import { formatMinutes, parseDuration } from "@trevana/team-domain";
import { AppText, ChoiceChips, FieldLabel, SelectChip, TextField } from "@trevana/ui";
import { View } from "react-native";
import { colors, spacing } from "../theme";
import { dueFromInput, inputFromDue } from "./tasks";

export interface TaskFormValues {
  title: string;
  teamId: string;
  assigneeIds: string[];
  /** "" for no review. */
  reviewerId: string;
  dueDay: string;
  dueAt: string;
  estimate: string;
  description: string;
  /** One item per line. */
  checklist: string;
}

export function initialValues(
  detail: WorkspaceDetail | undefined,
  from?: Partial<
    Pick<
      CreateTaskBody,
      "teamId" | "title" | "description" | "dueAt" | "estimateMinutes" | "checklist"
    >
  > & {
    assigneeIds?: string[];
    reviewerId?: string | null;
  },
): TaskFormValues {
  const due = inputFromDue(from?.dueAt ?? null);
  return {
    title: from?.title ?? "",
    teamId: from?.teamId ?? detail?.teams[0]?.id ?? "",
    assigneeIds: from?.assigneeIds ?? [],
    reviewerId: from?.reviewerId ?? "",
    dueDay: due.day,
    dueAt: due.at,
    estimate: from?.estimateMinutes ? formatMinutes(from.estimateMinutes) : "",
    description: from?.description ?? "",
    checklist: (from?.checklist ?? []).map((c) => c.text).join("\n"),
  };
}

/** The API body for these values, keeping existing checklist ticks; or a message for the person. */
export function toBody(
  values: TaskFormValues,
  existing: readonly ChecklistItem[] = [],
): { body: CreateTaskBody } | { error: string } {
  if (values.title.trim() === "") return { error: "Give the task a title." };
  const dueAt = dueFromInput(values.dueDay, values.dueAt);
  if (dueAt === "invalid") return { error: "Use a date like 2026-12-31 and a time like 17:00." };
  const estimate = values.estimate.trim() === "" ? null : parseDuration(values.estimate);
  if (estimate === null && values.estimate.trim() !== "") {
    return { error: 'Write the estimate like "2h", "90m", or "1.5".' };
  }
  const done = new Map(existing.map((c) => [c.text, c.done]));
  const checklist = values.checklist
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((text) => ({ text, done: done.get(text) ?? false }));
  return {
    body: {
      teamId: values.teamId,
      title: values.title.trim(),
      description: values.description,
      dueAt,
      assigneeIds: values.assigneeIds,
      reviewerId: values.reviewerId === "" ? null : values.reviewerId,
      estimateMinutes: estimate,
      checklist,
    },
  };
}

export function TaskForm({
  values,
  onChange,
  detail,
}: {
  values: TaskFormValues;
  onChange: (values: TaskFormValues) => void;
  detail: WorkspaceDetail | undefined;
}) {
  const set = (patch: Partial<TaskFormValues>) => onChange({ ...values, ...patch });
  const members = detail?.members ?? [];
  const teams = detail?.teams ?? [];
  const toggle = (id: string) =>
    set({
      assigneeIds: values.assigneeIds.includes(id)
        ? values.assigneeIds.filter((a) => a !== id)
        : [...values.assigneeIds, id],
    });
  return (
    <View style={{ gap: spacing.lg }}>
      <TextField label="Title" value={values.title} onChangeText={(title) => set({ title })} />
      {teams.length > 1 && (
        <View style={{ gap: spacing.sm }}>
          <FieldLabel>Team</FieldLabel>
          <ChoiceChips
            options={teams.map((t) => ({ value: t.id, label: t.name }))}
            value={values.teamId}
            onChange={(teamId) => set({ teamId })}
          />
        </View>
      )}
      <View style={{ gap: spacing.sm }}>
        <FieldLabel>Who's doing it</FieldLabel>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {members.map((m) => (
            <SelectChip
              key={m.id}
              label={m.displayName}
              selected={values.assigneeIds.includes(m.id)}
              onPress={() => toggle(m.id)}
            />
          ))}
        </View>
        <AppText variant="caption" color={colors.textMuted}>
          Nobody picked: it's up for grabs, and whoever starts it takes it.
        </AppText>
      </View>
      <View style={{ gap: spacing.sm }}>
        <FieldLabel>Review</FieldLabel>
        <ChoiceChips
          options={[
            { value: "", label: "No review" },
            ...members.map((m) => ({ value: m.id, label: m.displayName })),
          ]}
          value={values.reviewerId}
          onChange={(reviewerId) => set({ reviewerId })}
        />
      </View>
      <View style={{ flexDirection: "row", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <TextField
            label="Due date (YYYY-MM-DD)"
            value={values.dueDay}
            onChangeText={(dueDay) => set({ dueDay })}
            placeholder="2026-12-31"
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            label="Time (default 17:00)"
            value={values.dueAt}
            onChangeText={(dueAt) => set({ dueAt })}
            placeholder="17:00"
          />
        </View>
      </View>
      <TextField
        label="Estimate (like 2h or 90m)"
        value={values.estimate}
        onChangeText={(estimate) => set({ estimate })}
      />
      <TextField
        label="Description"
        value={values.description}
        onChangeText={(description) => set({ description })}
        multiline
        style={{ minHeight: 90, textAlignVertical: "top" }}
      />
      <TextField
        label="Checklist (one step per line)"
        value={values.checklist}
        onChangeText={(checklist) => set({ checklist })}
        multiline
        style={{ minHeight: 90, textAlignVertical: "top" }}
      />
    </View>
  );
}
