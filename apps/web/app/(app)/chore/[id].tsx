/**
 * Chore detail: what to do (cue, description, checklist), the latest
 * feedback, and the full history of attempts and status changes.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReviewBody } from "@trevana/contracts";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import {
  AppText,
  Button,
  Card,
  Chip,
  errorMessage,
  ErrorText,
  GradientHeader,
  Screen,
} from "@trevana/ui";
import { type Pin, pinsOf } from "../../../src/features/photos/pins";
import {
  ExpiredPhoto,
  PhotoThumb,
  PhotoViewer,
  PhotoWithPins,
  PinList,
} from "../../../src/features/photos/PhotoViews";
import { DecisionSheet } from "../../../src/features/review/DecisionSheet";
import { invalidateRewards } from "../../../src/features/rewards/useRewards";
import { dueLabel } from "../../../src/features/today/sections";
import { useApi, useFamily } from "../../../src/state/AppProvider";
import { colors, spacing } from "../../../src/theme";

const STATUS_LABEL: Record<string, string> = {
  NEW: "To do",
  IN_PROGRESS: "In progress",
  DEFERRED: "Later",
  PENDING_REVIEW: "Waiting for review",
  APPROVED: "Approved",
  NEEDS_REWORK: "Try again",
  REJECTED: "Not accepted",
  CANCELED: "Canceled",
  EXPIRED: "Missed",
};

const ACTION_LABEL: Record<string, string> = {
  start: "started",
  defer: "put it off",
  reset: "stopped",
  complete: "marked it done",
  approve: "approved it",
  requestRework: "asked for another try",
  reject: "didn't accept it",
  cancel: "canceled it",
  markLate: "It became late",
  // System events (no person did them).
  expire: "Nobody took it from the job board in time",
  miss: "Missed: the next one came due",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });

export default function ChoreDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { familyId, role } = useFamily();
  const [needsWork, setNeedsWork] = useState(false);
  const [viewing, setViewing] = useState<{ url: string; pins: Pin[] } | null>(null);
  const detail = useQuery({
    queryKey: ["instance", familyId, id],
    queryFn: () => api.instance(familyId!, id),
    enabled: familyId !== undefined && typeof id === "string",
  });
  const d = detail.data;
  // Review buttons only when the API says this viewer may approve; the decision
  // applies to the latest attempt.
  const pending = d?.availableActions.includes("approve") ? d.submissions.at(-1) : undefined;

  const review = useMutation({
    mutationFn: (body: ReviewBody) => api.review(familyId!, pending!.id, body),
    onSuccess: () => setNeedsWork(false),
    onSettled: () => {
      for (const key of ["instance", "reviewQueue", "agenda", "weekLoad"]) {
        void queryClient.invalidateQueries({ queryKey: [key, familyId] });
      }
      invalidateRewards(queryClient, familyId);
    },
  });

  return (
    <Screen
      header={
        <GradientHeader>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={{ alignSelf: "flex-start", paddingVertical: spacing.xs }}
          >
            <AppText variant="bodyStrong" color={colors.onGradient}>
              ‹ Back
            </AppText>
          </Pressable>
          <AppText variant="h1" color={colors.onGradient} accessibilityRole="header">
            {d?.choreName ?? ""}
          </AppText>
          {d?.cue && <AppText color={colors.onGradient}>{`When: ${d.cue}`}</AppText>}
        </GradientHeader>
      }
    >
      <ErrorText message={errorMessage(detail.error ?? (needsWork ? null : review.error))} />
      {d && pending && (
        <Card style={{ gap: spacing.md, borderColor: colors.primary }}>
          <AppText variant="bodyStrong">{`${pending.submittedBy.displayName} says it's done`}</AppText>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <Button
              title="Approve"
              style={{ flex: 1 }}
              loading={review.isPending && !needsWork}
              onPress={() => review.mutate({ action: "APPROVE" })}
            />
            <Button
              title="Needs work"
              variant="secondary"
              style={{ flex: 1 }}
              disabled={review.isPending}
              onPress={() => {
                review.reset();
                setNeedsWork(true);
              }}
            />
          </View>
        </Card>
      )}
      {d && (
        <>
          <Card style={{ gap: spacing.md }}>
            <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" }}>
              <Chip label={STATUS_LABEL[d.status]?.toUpperCase() ?? d.status} color={colors.info} />
              {d.isLate && <Chip label="LATE" color={colors.attention} filled />}
              <Chip label={`${d.effortMinutes} MIN`} />
            </View>
            {d.description !== "" && <AppText>{d.description}</AppText>}
            <AppText variant="caption" color={colors.textMuted}>
              {`${dueLabel(d.dueAt)} · for ${d.assignees.map((a) => a.displayName).join(" & ")}`}
            </AppText>
            {d.checklist.length > 0 && (
              <View style={{ gap: spacing.xs }}>
                <AppText variant="bodyStrong">Steps</AppText>
                {d.checklist.map((step, i) => (
                  <AppText key={step.id}>{`${i + 1}. ${step.text}`}</AppText>
                ))}
              </View>
            )}
            {d.referencePhotoUrl && (
              <View style={{ flexDirection: "row", gap: spacing.md, alignItems: "center" }}>
                <PhotoThumb
                  url={d.referencePhotoUrl}
                  size={72}
                  accessibilityLabel="What done looks like"
                  onPress={() => setViewing({ url: d.referencePhotoUrl!, pins: [] })}
                />
                <AppText color={colors.textMuted} style={{ flex: 1 }}>
                  What done looks like
                </AppText>
              </View>
            )}
          </Card>

          {d.submissions.length > 0 && (
            <View style={{ gap: spacing.md }}>
              <AppText variant="bodyStrong" color={colors.textMuted}>
                Attempts
              </AppText>
              {[...d.submissions].reverse().map((s) => (
                <Card key={s.id} style={{ gap: spacing.sm }}>
                  <AppText variant="caption" color={colors.textMuted}>
                    {`${s.submittedBy.displayName} · ${when(s.submittedAt)}`}
                  </AppText>
                  {s.checklistSummary.total > 0 && (
                    <Chip
                      label={`${s.checklistSummary.checked}/${s.checklistSummary.total} STEPS`}
                    />
                  )}
                  {s.photosExpired && <ExpiredPhoto />}
                  {s.photos.map((photo) => {
                    // Pins from the latest review that marked this photo up.
                    const pins = pinsOf(
                      [...s.reviews].reverse().find((r) => r.annotations)?.annotations,
                    );
                    return (
                      <View key={photo.url} style={{ gap: spacing.sm }}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={
                            pins.length > 0 ? "Open the marked-up photo" : "Open photo"
                          }
                          onPress={() => setViewing({ url: photo.url, pins })}
                        >
                          <PhotoWithPins url={photo.url} pins={pins} maxHeight={280} />
                        </Pressable>
                        <PinList pins={pins} />
                      </View>
                    );
                  })}
                  {s.reviews.map((r) => (
                    <View key={r.id} style={{ gap: spacing.xxs }}>
                      <AppText
                        variant="bodyStrong"
                        color={r.action === "APPROVE" ? colors.success : colors.attention}
                      >
                        {r.action === "APPROVE"
                          ? `Approved${r.reviewer ? ` by ${r.reviewer.displayName}` : " automatically"}`
                          : r.action === "REQUEST_REWORK"
                            ? `${r.reviewer?.displayName ?? "A parent"} asked for another try`
                            : `Not accepted by ${r.reviewer?.displayName ?? "a parent"}`}
                      </AppText>
                      {r.note && <AppText>{r.note}</AppText>}
                    </View>
                  ))}
                </Card>
              ))}
            </View>
          )}

          {role === "PARENT" && (
            <Button
              title="Edit chore"
              variant="secondary"
              onPress={() =>
                router.push({ pathname: "/chore-edit/[id]", params: { id: d.choreId } })
              }
            />
          )}

          {d.events.length > 0 && (
            <View style={{ gap: spacing.sm }}>
              <AppText variant="bodyStrong" color={colors.textMuted}>
                History
              </AppText>
              {d.events.map((e, i) => (
                <AppText key={i} variant="caption" color={colors.textMuted}>
                  {`${when(e.createdAt)} · ${e.actor ? `${e.actor.displayName} ${ACTION_LABEL[e.action] ?? e.action}` : (ACTION_LABEL[e.action] ?? e.action)}`}
                </AppText>
              ))}
            </View>
          )}
        </>
      )}
      <DecisionSheet
        target={
          needsWork && d && pending
            ? {
                key: pending.id,
                childName: pending.submittedBy.displayName,
                choreName: d.choreName,
                photoUrl: pending.photos[0]?.url ?? null,
              }
            : null
        }
        submitting={review.isPending}
        error={needsWork ? errorMessage(review.error) : null}
        onSubmit={(body) => review.mutate(body)}
        onClose={() => setNeedsWork(false)}
      />
      <PhotoViewer
        url={viewing?.url ?? null}
        pins={viewing?.pins ?? []}
        onClose={() => setViewing(null)}
      />
    </Screen>
  );
}
