/**
 * New goal: plan it with the coach (when the server has one), or pick one
 * of the example goals (or start from scratch) and adjust its numbers and
 * dates. An example can also be handed to the coach to tailor. Example goals come with a starter plan; a
 * goal from scratch starts with none, and steps are added on its page.
 * One goal, one measure: there's no way to combine several.
 */
import { useMutation, useQuery } from "@tanstack/react-query";
import type { GoalTemplateDto } from "@trevana/focus-contracts";
import {
  AppText,
  BackLink,
  Button,
  Card,
  ChoiceChips,
  ErrorText,
  GradientHeader,
  Screen,
  SelectChip,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { needsPlan, savedThreadId } from "../../../src/features/coach";
import { addDays, shortDate } from "../../../src/features/dates";
import {
  type GoalForm,
  SHAPE_OPTIONS,
  UNITS_FOR,
  UNIT_LABELS,
  blankForm,
  fieldsFor,
  formFromTemplate,
  toCreateBody,
  withShape,
} from "../../../src/features/goalForm";
import { useApi, useRefreshFocus } from "../../../src/state/AppProvider";
import { useServerFeatures } from "../../../src/state/serverFeatures";
import { colors, spacing } from "../../../src/theme";

export default function NewGoal() {
  const api = useApi();
  const router = useRouter();
  const refresh = useRefreshFocus();
  const templates = useQuery({ queryKey: ["templates"], queryFn: () => api.templates() });
  const [form, setForm] = useState<GoalForm | null>(null);
  const [template, setTemplate] = useState<GoalTemplateDto | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { coach } = useServerFeatures();
  const [wish, setWish] = useState("");

  // Opens the chat; if the coach couldn't answer, the chat was saved anyway (with Retry).
  const askCoach = useMutation({
    mutationFn: (body: { message: string; templateId?: string }) => api.startCoachChat(body),
    onSuccess: (thread) => router.push(`/goal/coach/${thread.id}`),
    onError: (error) => {
      const threadId = savedThreadId(error);
      if (threadId) router.push(`/goal/coach/${threadId}`);
    },
  });

  const create = useMutation({
    mutationFn: () => {
      const result = toCreateBody(form!);
      if (result.error !== undefined) throw new Error(result.error);
      return api.createGoal(result.body);
    },
    onSuccess: async (goal) => {
      await refresh();
      router.replace(`/goal/${goal.id}`);
    },
  });

  const back = () => {
    if (form) {
      setForm(null);
      setTemplate(null);
      create.reset();
    } else if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={back} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {form ? "Your goal" : "New goal"}
          </AppText>
          <AppText color={colors.onGradient}>
            {form
              ? "Make the numbers yours. You can change them later."
              : coach
                ? "One goal at a time works best. Plan it with your coach, or start from an example."
                : "One goal at a time works best. Start from an example, or from scratch."}
          </AppText>
        </GradientHeader>
      }
    >
      <ErrorText message={errorMessage(templates.error)} />
      {!form && coach && (
        <Card style={{ gap: spacing.sm }}>
          <AppText variant="h2">Plan it with your coach</AppText>
          <AppText color={colors.textMuted}>
            Tell your coach what you want. It asks a few questions, then builds a plan around your
            life.
          </AppText>
          <TextField
            label="What do you want to work toward?"
            placeholder="Get stronger with the dumbbells I have at home"
            value={wish}
            onChangeText={setWish}
            multiline
            maxLength={2000}
          />
          <ErrorText
            message={savedThreadId(askCoach.error) ? null : errorMessage(askCoach.error)}
          />
          {needsPlan(askCoach.error) && (
            <Button title="See plans" variant="secondary" onPress={() => router.push("/plan")} />
          )}
          <Button
            title="Ask your coach"
            disabled={!wish.trim()}
            loading={askCoach.isPending}
            onPress={() => askCoach.mutate({ message: wish.trim() })}
          />
        </Card>
      )}
      {!form && coach && (
        <AppText variant="caption" color={colors.textMuted}>
          Or start from an example:
        </AppText>
      )}
      {!form &&
        templates.data?.templates.map((t) => (
          <Pressable
            key={t.id}
            accessibilityRole="button"
            onPress={() => {
              setTemplate(t);
              setForm(formFromTemplate(t));
            }}
          >
            <Card style={{ gap: spacing.xs }}>
              <AppText variant="bodyStrong">{t.title}</AppText>
              <AppText color={colors.textMuted}>{t.description}</AppText>
              <AppText variant="caption" color={colors.textMuted}>
                {t.plan.map((s) => `${s.title} (${s.when.toLowerCase()})`).join(" · ")}
              </AppText>
            </Card>
          </Pressable>
        ))}
      {!form && templates.data && (
        <Button
          title="Start from scratch"
          variant="secondary"
          onPress={() => setForm(blankForm(templates.data.templates[0]?.startDate ?? ""))}
        />
      )}
      {form && (
        <GoalFormCard
          form={form}
          template={template}
          onChange={(next) => {
            setProblem(null);
            setForm(next);
          }}
        />
      )}
      {form && (
        <>
          <ErrorText message={problem ?? errorMessage(create.error)} />
          {needsPlan(create.error) && (
            <Button title="See plans" variant="secondary" onPress={() => router.push("/plan")} />
          )}
          <Button
            title="Start this goal"
            loading={create.isPending}
            onPress={() => {
              const result = toCreateBody(form);
              if (result.error !== undefined) setProblem(result.error);
              else create.mutate();
            }}
          />
          {coach && template && (
            <>
              <ErrorText
                message={savedThreadId(askCoach.error) ? null : errorMessage(askCoach.error)}
              />
              <Button
                title="Tailor it with your coach"
                variant="ghost"
                loading={askCoach.isPending}
                onPress={() =>
                  askCoach.mutate({
                    message: `I'd like to work on this: ${template.title}`,
                    templateId: template.id,
                  })
                }
              />
            </>
          )}
        </>
      )}
    </Screen>
  );
}

const LENGTHS = [
  { days: 28, label: "4 weeks" },
  { days: 56, label: "8 weeks" },
  { days: 91, label: "3 months" },
  { days: 120, label: "4 months" },
  { days: 182, label: "6 months" },
  { days: 365, label: "A year" },
];

function GoalFormCard({
  form,
  template,
  onChange,
}: {
  form: GoalForm;
  template: GoalTemplateDto | null;
  onChange: (form: GoalForm) => void;
}) {
  const fields = fieldsFor(form);
  const units = UNITS_FOR[form.shape];
  const set = (patch: Partial<GoalForm>) => onChange({ ...form, ...patch });
  return (
    <Card style={{ gap: spacing.lg }}>
      <TextField label="Goal" value={form.title} onChangeText={(title) => set({ title })} />
      {!template && (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="caption" color={colors.textMuted}>
            What kind of goal?
          </AppText>
          {SHAPE_OPTIONS.map((s) => (
            <SelectChip
              key={s.value}
              label={`${s.label}: ${s.hint}`}
              selected={form.shape === s.value}
              onPress={() => onChange(withShape(form, s.value))}
            />
          ))}
        </View>
      )}
      {!template && units.length > 1 && (
        <ChoiceChips
          options={units.map((u) => ({ value: u, label: UNIT_LABELS[u] }))}
          value={form.unit}
          onChange={(unit) => set({ unit })}
        />
      )}
      {fields.start && (
        <TextField
          label={template?.startLabel ?? fields.start}
          value={form.start}
          onChangeText={(start) => set({ start })}
          inputMode="decimal"
        />
      )}
      {fields.target && (
        <TextField
          label={fields.target}
          value={form.target}
          onChangeText={(target) => set({ target })}
          inputMode="decimal"
        />
      )}
      <View style={{ gap: spacing.sm }}>
        <AppText variant="caption" color={colors.textMuted}>
          {form.endDate
            ? `Until ${shortDate(form.endDate)}`
            : fields.needsEnd
              ? "Reach it by…"
              : "No end date (or pick one)"}
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {LENGTHS.map((l) => {
            const end = addDays(form.startDate, l.days);
            return (
              <SelectChip
                key={l.days}
                label={l.label}
                selected={form.endDate === end}
                onPress={() => set({ endDate: end })}
              />
            );
          })}
          {!fields.needsEnd && (
            <SelectChip
              label="No end"
              selected={form.endDate === ""}
              onPress={() => set({ endDate: "" })}
            />
          )}
        </View>
      </View>
      {template && template.plan.length > 0 && (
        <View style={{ gap: spacing.xs }}>
          <AppText variant="caption" color={colors.textMuted}>
            Your starting plan (change it any time)
          </AppText>
          {template.plan.map((s) => (
            <AppText
              key={s.title}
            >{`${s.isKey ? "★ " : "• "}${s.title}: ${s.when.toLowerCase()}`}</AppText>
          ))}
        </View>
      )}
    </Card>
  );
}
