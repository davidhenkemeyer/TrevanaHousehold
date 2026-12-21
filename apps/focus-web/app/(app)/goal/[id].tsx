/**
 * A goal's page: progress against the pace line, the coach's advice (for
 * goals started with the coach), the log, the plan (its
 * recurring steps), editing the goal (with its history), and pausing,
 * finishing, or archiving it. ?log=1 (Today's quick-log button) opens the
 * log form first.
 */
import { useMutation, useQuery } from "@tanstack/react-query";
import type { GoalDetail, GoalDto, PlanItemDto } from "@trevana/focus-contracts";
import { type GoalAction, formatAmount } from "@trevana/focus-domain";
import {
  AppText,
  BackLink,
  Button,
  Checkbox,
  ChoiceChips,
  ErrorText,
  GradientHeader,
  Screen,
  Section,
  SelectChip,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AdviceText } from "../../../src/features/CoachBits";
import { GoalChart, PaceText, ProgressBar, StreakText } from "../../../src/features/GoalBits";
import { WEEKDAYS, shortDate, todayIn } from "../../../src/features/dates";
import { fieldsFor, logInputFor, parseAmount } from "../../../src/features/goalForm";
import { dueChoices, stepCaption } from "../../../src/features/steps";
import { useApi, useFocusProfile, useRefreshFocus } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

const ACTION_LABELS: Record<GoalAction, string> = {
  pause: "Pause",
  resume: "Resume",
  complete: "Mark as done",
  archive: "Archive",
};

const FIELD_LABELS: Record<string, string> = {
  title: "Name",
  unit: "Unit",
  startValue: "Start",
  targetValue: "Target",
  endDate: "End date",
  status: "Status",
};

export default function GoalScreen() {
  const api = useApi();
  const router = useRouter();
  const refresh = useRefreshFocus();
  const { id, log } = useLocalSearchParams<{ id: string; log?: string }>();
  const goal = useQuery({ queryKey: ["goal", id], queryFn: () => api.goal(id) });
  const profile = useFocusProfile();
  const today = profile.data ? todayIn(profile.data.timeZone) : "";

  const act = useMutation({
    mutationFn: (action: GoalAction) =>
      api.actOnGoal(id, { action, version: goal.data!.goal.version }),
    onSuccess: () => refresh(),
  });

  const back = () => (router.canGoBack() ? router.back() : router.replace("/goals"));
  const g = goal.data?.goal;

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={back} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {g?.title ?? ""}
          </AppText>
          {g && (
            <AppText color={colors.onGradient}>
              {`Started ${shortDate(g.startDate)}${g.endDate ? ` · until ${shortDate(g.endDate)}` : ""}${g.status !== "ACTIVE" ? ` · ${g.status.toLowerCase()}` : ""}`}
            </AppText>
          )}
        </GradientHeader>
      }
    >
      <ErrorText message={errorMessage(goal.error ?? act.error)} />
      {g?.pausedByPlan && (
        <Section
          title="Paused by your plan"
          hint="Your plan covers fewer active goals than you have, so this one is on hold: it's off Today and the daily email, and check-ins wait. Nothing is lost. A bigger plan brings it back, or pause another goal to swap."
        >
          <Button title="See plans" variant="secondary" onPress={() => router.push("/plan")} />
        </Section>
      )}
      {g && (
        <Section title="Progress">
          <ProgressBar percent={g.progress.percent} pace={g.progress.pace} />
          <PaceText
            pace={g.progress.pace}
            text={`${g.progress.summary} · ${g.progress.paceText}`}
          />
          <StreakText
            streak={g.streak}
            label={g.streak.best > g.streak.current ? `(best ${g.streak.best})` : ""}
          />
          <GoalChart progress={g.progress} />
        </Section>
      )}
      {goal.data?.recommendation && (
        <Section title="Your coach's advice">
          <AdviceText advice={goal.data.recommendation} />
        </Section>
      )}
      {goal.data && today && (
        <LogSection detail={goal.data} today={today} openFirst={log === "1"} />
      )}
      {g && <PlanSection goal={g} />}
      {g && <EditSection goal={g} changes={goal.data!.changes} />}
      {g && (
        <View style={{ gap: spacing.sm }}>
          {g.availableActions.map((a) => (
            <Button
              key={a}
              title={ACTION_LABELS[a]}
              variant={a === "resume" || a === "complete" ? "secondary" : "ghost"}
              loading={act.isPending && act.variables === a}
              onPress={() => act.mutate(a)}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}

function LogSection({
  detail,
  today,
  openFirst,
}: {
  detail: GoalDetail;
  today: string;
  openFirst: boolean;
}) {
  const api = useApi();
  const refresh = useRefreshFocus();
  const g = detail.goal;
  const input = logInputFor(g.shape, g.unit);
  const [value, setValue] = useState("");
  const [rating, setRating] = useState(7);
  const [open, setOpen] = useState(openFirst);
  const add = useMutation({
    mutationFn: (v: number) => api.log(g.id, { date: today, value: v }),
    onSuccess: async () => {
      setValue("");
      await refresh();
    },
  });
  const remove = useMutation({ mutationFn: api.deleteEntry, onSuccess: () => refresh() });
  const parsed = input?.fixed ?? (g.shape === "SELF_RATED" ? rating : parseAmount(value, g.unit));

  return (
    <Section title="Log" hint={g.status === "ACTIVE" ? undefined : "This goal isn't active."}>
      {input && g.status === "ACTIVE" && !open && (
        <Button title={g.logLabel ?? "Log"} variant="secondary" onPress={() => setOpen(true)} />
      )}
      {input && g.status === "ACTIVE" && open && (
        <View style={{ gap: spacing.md }}>
          {g.shape === "SELF_RATED" ? (
            <ChoiceChips
              options={Array.from({ length: 10 }, (_, i) => ({
                value: i + 1,
                label: String(i + 1),
              }))}
              value={rating}
              onChange={setRating}
            />
          ) : input.fixed === undefined ? (
            <TextField
              label={input.label}
              value={value}
              onChangeText={setValue}
              inputMode="decimal"
              autoFocus
              onSubmitEditing={() => parsed !== null && add.mutate(parsed)}
            />
          ) : null}
          <ErrorText message={errorMessage(add.error ?? remove.error)} />
          <Button
            title={input.fixed !== undefined ? `Log one for today` : "Save"}
            loading={add.isPending}
            disabled={parsed === null}
            onPress={() => parsed !== null && add.mutate(parsed)}
          />
        </View>
      )}
      {detail.entries.length === 0 && (
        <AppText color={colors.textMuted}>Nothing logged yet.</AppText>
      )}
      {detail.entries.slice(0, 30).map((e) => (
        <View key={e.id} style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <AppText style={{ flex: 1 }}>
            {`${shortDate(e.date)}: ${formatAmount(g.unit, e.value)}${e.fromCheckIn ? " (checked off)" : ""}`}
          </AppText>
          <Button
            title="Delete"
            variant="ghost"
            accessibilityLabel={`Delete ${shortDate(e.date)}`}
            onPress={() => remove.mutate(e.id)}
          />
        </View>
      ))}
    </Section>
  );
}

function PlanSection({ goal }: { goal: GoalDto }) {
  const api = useApi();
  const refresh = useRefreshFocus();
  const profile = useFocusProfile();
  const today = profile.data ? todayIn(profile.data.timeZone) : goal.startDate;
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [once, setOnce] = useState(false);
  const [due, setDue] = useState<string | null>(null);
  const [days, setDays] = useState<number[]>([]);
  const [isKey, setKey] = useState(false);
  const [counts, setCounts] = useState(false);
  const canCount =
    goal.shape === "TIMES_PER_WEEK" || goal.shape === "DAILY" || goal.shape === "COUNT_UP";

  const add = useMutation({
    mutationFn: () =>
      api.addStep(goal.id, {
        title: title.trim(),
        recurrence: once
          ? { freq: "ONCE", startDate: today }
          : days.length === 0 || days.length === 7
            ? { freq: "DAILY", startDate: today }
            : { freq: "WEEKLY", startDate: today, byWeekday: days },
        // One-time steps are never key and never counted (the API refuses them).
        isKey: once ? false : isKey,
        countsToward: once ? false : counts,
        ...(once && { dueDate: due }),
      }),
    onSuccess: async () => {
      setAdding(false);
      setTitle("");
      setOnce(false);
      setDue(null);
      setDays([]);
      setKey(false);
      setCounts(false);
      await refresh();
    },
  });
  const update = useMutation({
    mutationFn: (v: { item: PlanItemDto; isKey: boolean }) =>
      api.updateStep(v.item.id, { isKey: v.isKey }),
    onSuccess: () => refresh(),
  });
  const remove = useMutation({ mutationFn: api.removeStep, onSuccess: () => refresh() });

  return (
    <Section
      title="Plan"
      hint="The steps you repeat, and one-time steps that stay on Today until done. ★ is the key step: it's what makes a day count."
    >
      {goal.planItems.length === 0 && (
        <AppText color={colors.textMuted}>No steps yet. Add the first one below.</AppText>
      )}
      {goal.planItems.map((item) => (
        <View key={item.id} style={{ gap: spacing.xs }}>
          <AppText variant="bodyStrong">{`${item.isKey ? "★ " : ""}${item.title}`}</AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {stepCaption(item)}
          </AppText>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            {item.recurrence.freq !== "ONCE" && (
              <Button
                title={item.isKey ? "Not key" : "Make key"}
                variant="ghost"
                onPress={() => update.mutate({ item, isKey: !item.isKey })}
              />
            )}
            <Button
              title="Remove"
              variant="ghost"
              accessibilityLabel={`Remove ${item.title}`}
              onPress={() => remove.mutate(item.id)}
            />
          </View>
        </View>
      ))}
      <ErrorText message={errorMessage(add.error ?? update.error ?? remove.error)} />
      {!adding && <Button title="Add a step" variant="secondary" onPress={() => setAdding(true)} />}
      {adding && (
        <View style={{ gap: spacing.md }}>
          <TextField
            label="Step"
            value={title}
            onChangeText={setTitle}
            placeholder={once ? "Book the exam" : "Walk for 30 minutes"}
          />
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <SelectChip label="Repeats" selected={!once} onPress={() => setOnce(false)} />
            <SelectChip label="Once" selected={once} onPress={() => setOnce(true)} />
          </View>
          {once && (
            <>
              <AppText variant="caption" color={colors.textMuted}>
                Stays on Today until you check it off. Done by:
              </AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
                {dueChoices(today, goal.endDate).map((c) => (
                  <SelectChip
                    key={c.label}
                    label={c.label}
                    selected={due === c.date}
                    onPress={() => setDue(c.date)}
                  />
                ))}
              </View>
            </>
          )}
          {!once && (
            <>
              <AppText variant="caption" color={colors.textMuted}>
                {days.length === 0 ? "Every day (or pick days)" : "On these days"}
              </AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
                {WEEKDAYS.map((d) => (
                  <SelectChip
                    key={d.value}
                    label={d.label}
                    selected={days.includes(d.value)}
                    onPress={() =>
                      setDays((list) =>
                        list.includes(d.value)
                          ? list.filter((x) => x !== d.value)
                          : [...list, d.value],
                      )
                    }
                  />
                ))}
              </View>
              <Checkbox
                label="Key step (makes the day count)"
                checked={isKey}
                onToggle={() => setKey((k) => !k)}
                mutedWhenChecked={false}
              />
              {canCount && (
                <Checkbox
                  label="Checking it off counts toward the goal"
                  checked={counts}
                  onToggle={() => setCounts((c) => !c)}
                  mutedWhenChecked={false}
                />
              )}
            </>
          )}
          <Button
            title="Add step"
            loading={add.isPending}
            disabled={!title.trim()}
            onPress={() => add.mutate()}
          />
          <Button title="Cancel" variant="ghost" onPress={() => setAdding(false)} />
        </View>
      )}
    </Section>
  );
}

function EditSection({ goal, changes }: { goal: GoalDto; changes: GoalDetail["changes"] }) {
  const api = useApi();
  const refresh = useRefreshFocus();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(goal.title);
  const [target, setTarget] = useState(goal.targetValue === null ? "" : String(goal.targetValue));
  const [endDate, setEndDate] = useState(goal.endDate ?? "");
  const fields = fieldsFor({ shape: goal.shape, unit: goal.unit, changeSign: null });
  const save = useMutation({
    mutationFn: () =>
      api.updateGoal(goal.id, {
        version: goal.version,
        title,
        ...(fields.target && { targetValue: parseAmount(target, goal.unit) }),
        endDate: endDate.trim() === "" ? null : endDate.trim(),
      }),
    onSuccess: async () => {
      setOpen(false);
      await refresh();
    },
  });

  return (
    <Section
      title="Goal"
      hint="Changes are kept in the history. Progress always counts from your start."
    >
      {!open && <Button title="Edit goal" variant="secondary" onPress={() => setOpen(true)} />}
      {open && (
        <View style={{ gap: spacing.md }}>
          <TextField label="Name" value={title} onChangeText={setTitle} />
          {fields.target && (
            <TextField
              label={fields.target.replace("How much to lose", "Target")}
              value={target}
              onChangeText={setTarget}
              inputMode="decimal"
            />
          )}
          <TextField
            label="End date (YYYY-MM-DD, empty for none)"
            value={endDate}
            onChangeText={setEndDate}
          />
          <ErrorText message={errorMessage(save.error)} />
          <Button title="Save" loading={save.isPending} onPress={() => save.mutate()} />
          <Button title="Cancel" variant="ghost" onPress={() => setOpen(false)} />
        </View>
      )}
      {changes.map((c) => (
        <AppText key={c.id} variant="caption" color={colors.textMuted}>
          {`${new Date(c.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}: ${FIELD_LABELS[c.field] ?? c.field} changed from ${c.from ?? "none"} to ${c.to ?? "none"}`}
        </AppText>
      ))}
    </Section>
  );
}
