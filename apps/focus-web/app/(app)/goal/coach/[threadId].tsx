/**
 * The coach chat: setting up a goal by talking it through. The coach asks a
 * question or two at a time, then proposes a goal (or, for a combined wish,
 * a few single goals to pick from) with its plan and advice. "Start this
 * goal" starts it; anything else is just another message. The API checks
 * every proposal before it's shown and again when it's started.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CoachThread, ProposedGoalDto } from "@trevana/focus-contracts";
import {
  AppText,
  BackLink,
  Button,
  Card,
  ErrorText,
  GradientHeader,
  Screen,
  TextField,
  errorMessage,
} from "@trevana/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AdviceText, COACH_DISCLAIMER } from "../../../../src/features/CoachBits";
import {
  awaitingCoach,
  currentProposal,
  needsPlan,
  proposalTarget,
} from "../../../../src/features/coach";
import { useApi, useRefreshFocus } from "../../../../src/state/AppProvider";
import { colors, radii, spacing } from "../../../../src/theme";

export default function CoachChat() {
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const refresh = useRefreshFocus();
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  const key = ["coachThread", threadId];
  const thread = useQuery({ queryKey: key, queryFn: () => api.coachChat(threadId) });
  const [draft, setDraft] = useState("");

  const saveThread = (next: CoachThread) => queryClient.setQueryData(key, next);
  const send = useMutation({
    mutationFn: (message: string) => api.sendToCoach(threadId, message),
    onSuccess: (next) => {
      setDraft("");
      saveThread(next);
    },
    // A failed turn still saved the message: show it, with Retry.
    onError: () => thread.refetch(),
  });
  const retry = useMutation({
    mutationFn: () => api.retryCoach(threadId),
    onSuccess: saveThread,
  });
  const start = useMutation({
    mutationFn: (args: { messageId: string; option: number }) =>
      api.startProposedGoal(threadId, args),
    onSuccess: async (goal) => {
      await refresh();
      router.replace(`/goal/${goal.id}`);
    },
  });

  const back = () => (router.canGoBack() ? router.back() : router.replace("/goals"));
  const t = thread.data;
  const thinking = send.isPending || retry.isPending;
  const waiting = t ? awaitingCoach(t) && !thinking : false;
  const proposal = t ? currentProposal(t) : null;
  const open = t?.status === "OPEN";

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={back} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Your coach
          </AppText>
          <AppText color={colors.onGradient}>{COACH_DISCLAIMER}</AppText>
        </GradientHeader>
      }
    >
      <ErrorText message={errorMessage(thread.error)} />
      {t?.messages.map((m) => (
        <View key={m.id} style={{ gap: spacing.sm }}>
          <Bubble role={m.role} text={m.text} />
          {m.proposal && m.id === proposal?.id && (
            <View style={{ gap: spacing.sm }}>
              {m.proposal.map((goal, option) => (
                <ProposalCard
                  key={goal.title}
                  goal={goal}
                  several={m.proposal!.length > 1}
                  starting={start.isPending && start.variables?.option === option}
                  onStart={() => start.mutate({ messageId: m.id, option })}
                />
              ))}
              <ErrorText message={errorMessage(start.error)} />
            </View>
          )}
        </View>
      ))}
      {send.isPending && <Bubble role="PERSON" text={send.variables} />}
      {thinking && <AppText color={colors.textMuted}>Your coach is thinking…</AppText>}
      {waiting && (
        <Card style={{ gap: spacing.sm }}>
          <AppText color={colors.textMuted}>Your coach didn't get to answer that.</AppText>
          <ErrorText message={errorMessage(retry.error)} />
          {needsPlan(retry.error) ? (
            <Button title="See plans" variant="secondary" onPress={() => router.push("/plan")} />
          ) : (
            <Button title="Try again" variant="secondary" onPress={() => retry.mutate()} />
          )}
        </Card>
      )}
      {t && !open && (
        <Card style={{ gap: spacing.sm }}>
          <AppText color={colors.textMuted}>
            {t.goalId ? "You started a goal from this chat." : "This chat has finished."}
          </AppText>
          {t.goalId && (
            <Button
              title="Open the goal"
              variant="secondary"
              onPress={() => router.replace(`/goal/${t.goalId}`)}
            />
          )}
        </Card>
      )}
      {t && open && !waiting && (
        <Card style={{ gap: spacing.sm }}>
          <TextField
            label={proposal ? "Want something changed? Tell your coach." : "Your answer"}
            value={draft}
            onChangeText={setDraft}
            multiline
            maxLength={2000}
            editable={!thinking}
          />
          <ErrorText message={errorMessage(send.error)} />
          {needsPlan(send.error) && (
            <Button title="See plans" variant="secondary" onPress={() => router.push("/plan")} />
          )}
          <Button
            title="Send"
            disabled={!draft.trim() || thinking}
            loading={send.isPending}
            onPress={() => send.mutate(draft.trim())}
          />
          <AppText variant="caption" color={colors.textMuted}>
            {`${t.messagesLeftToday} messages left today`}
          </AppText>
        </Card>
      )}
    </Screen>
  );
}

function Bubble({ role, text }: { role: "PERSON" | "COACH"; text: string }) {
  const mine = role === "PERSON";
  return (
    <View
      accessibilityLabel={`${mine ? "You" : "Coach"}: ${text}`}
      style={{
        alignSelf: mine ? "flex-end" : "flex-start",
        maxWidth: "85%",
        backgroundColor: mine ? colors.primary : colors.surface,
        borderColor: colors.border,
        borderWidth: mine ? 0 : 1,
        borderRadius: radii.card,
        paddingVertical: spacing.sm,
        paddingHorizontal: spacing.md,
      }}
    >
      <AppText color={mine ? colors.onPrimary : colors.text}>{text}</AppText>
    </View>
  );
}

function ProposalCard({
  goal,
  several,
  starting,
  onStart,
}: {
  goal: ProposedGoalDto;
  several: boolean;
  starting: boolean;
  onStart: () => void;
}) {
  return (
    <Card style={{ gap: spacing.sm }}>
      <AppText variant="h2">{goal.title}</AppText>
      <AppText color={colors.textMuted}>{proposalTarget(goal)}</AppText>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="caption" color={colors.textMuted}>
          Your plan (★ is the step that makes a day count)
        </AppText>
        {goal.steps.map((s) => (
          <AppText
            key={s.title}
          >{`${s.isKey ? "★ " : "• "}${s.title}: ${s.when.toLowerCase()}`}</AppText>
        ))}
      </View>
      <AdviceText advice={goal.recommendation} />
      <Button
        title={several ? "Start this one" : "Start this goal"}
        loading={starting}
        onPress={onStart}
      />
    </Card>
  );
}
