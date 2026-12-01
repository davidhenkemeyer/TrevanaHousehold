/**
 * Send feedback (from Me): an idea, a problem, or anything else, to the
 * people who make Trevana. The API saves it and emails it to the team with
 * the sender's address as Reply-To, so answers come back by email.
 */
import { useMutation } from "@tanstack/react-query";
import type { SendFeedbackBody } from "@trevana/contracts";
import { useRouter } from "expo-router";
import { useState } from "react";
import { GradientHeader } from "../../src/components/brand";
import { BackLink, ChoiceChips, FieldLabel } from "../../src/components/forms";
import { Screen, errorMessage } from "../../src/components/Screen";
import { AppText, Button, Card, ErrorText, TextField } from "../../src/components/ui";
import { useApi, useSession } from "../../src/state/AppProvider";
import { colors, spacing } from "../../src/theme";

type FeedbackKind = SendFeedbackBody["kind"];

const KINDS: readonly { value: FeedbackKind; label: string }[] = [
  { value: "IDEA", label: "Idea" },
  { value: "PROBLEM", label: "Problem" },
  { value: "OTHER", label: "Something else" },
];

const PLACEHOLDERS: Record<FeedbackKind, string> = {
  IDEA: "What would make Trevana better for your family?",
  PROBLEM: "What happened, and what did you expect? Which screen were you on?",
  OTHER: "What's on your mind?",
};

export default function Feedback() {
  const api = useApi();
  const router = useRouter();
  const { session } = useSession();
  const [kind, setKind] = useState<FeedbackKind>("IDEA");
  const [message, setMessage] = useState("");
  const send = useMutation({ mutationFn: () => api.sendFeedback({ kind, message }) });
  const done = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <Screen
      header={
        <GradientHeader>
          <BackLink onPress={done} />
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            Send feedback
          </AppText>
          <AppText color={colors.onGradient}>We read every message.</AppText>
        </GradientHeader>
      }
    >
      {send.isSuccess ? (
        <Card style={{ gap: spacing.md }}>
          <AppText variant="h2" accessibilityRole="header">
            Thank you!
          </AppText>
          <AppText color={colors.textMuted}>
            {send.data.status === "sent"
              ? `We got it. If we have questions, we'll reply to ${session?.user.email ?? "your email"}.`
              : "We saved it, and we'll read it soon."}
          </AppText>
          <Button title="Done" onPress={done} />
        </Card>
      ) : (
        <Card style={{ gap: spacing.lg }}>
          <FieldLabel>What's it about?</FieldLabel>
          <ChoiceChips options={KINDS} value={kind} onChange={setKind} />
          <TextField
            label="Your message"
            value={message}
            onChangeText={setMessage}
            multiline
            numberOfLines={6}
            maxLength={4000}
            placeholder={PLACEHOLDERS[kind]}
            style={{ minHeight: 140, textAlignVertical: "top" }}
          />
          <ErrorText message={errorMessage(send.error)} />
          <Button
            title="Send feedback"
            onPress={() => send.mutate()}
            loading={send.isPending}
            disabled={message.trim().length === 0}
          />
        </Card>
      )}
    </Screen>
  );
}
