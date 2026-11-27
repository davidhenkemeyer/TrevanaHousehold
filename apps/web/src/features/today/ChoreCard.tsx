/**
 * One chore on the Today view. Buttons come straight from the instance's
 * `availableActions` (computed by the API from the domain rules), so the app
 * never decides on its own what someone may do.
 */
import type { Instance } from "@trevana/contracts";
import { Pressable, View } from "react-native";
import { AppText, Avatar, Button, Card, Chip } from "../../components/ui";
import { colors, spacing } from "../../theme";
import { pinsOf } from "../photos/pins";
import { dueLabel } from "./sections";

export type CardAction = "start" | "defer" | "reset" | "complete" | "claim" | "release";

export function ChoreCard({
  item,
  showAssignees,
  busy,
  rewardText,
  xpText,
  onAction,
  onOpen,
}: {
  item: Instance;
  showAssignees: boolean;
  busy: boolean;
  /** The reward in the family's currency ("+$2.00"); omitted when there's none to show. */
  rewardText?: string | undefined;
  /** "+15 XP", when the family shows XP. */
  xpText?: string | undefined;
  onAction: (action: CardAction) => void;
  onOpen: () => void;
}) {
  const can = (a: CardAction) => item.availableActions.includes(a);
  const steps = item.checklist.length;
  const pinCount = pinsOf(item.latestReview?.annotations).length;

  return (
    <Card style={{ gap: spacing.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${item.choreName}`}
        onPress={onOpen}
        style={{ gap: spacing.xs }}
      >
        {item.cue && (
          <AppText variant="caption" color={colors.info}>
            {`When: ${item.cue}`}
          </AppText>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <AppText variant="h2" style={{ flex: 1 }} numberOfLines={2}>
            {item.choreName}
          </AppText>
          {showAssignees &&
            item.assignees.map((a) => (
              <Avatar key={a.membershipId} name={a.displayName} color={a.avatarColor} size={28} />
            ))}
        </View>
        <View
          style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, alignItems: "center" }}
        >
          <AppText variant="caption" color={item.isLate ? colors.attention : colors.textMuted}>
            {dueLabel(item.dueAt)}
          </AppText>
          {item.isLate && <Chip label="LATE" color={colors.attention} filled />}
          {item.status === "NEEDS_REWORK" && (
            <Chip label="TRY AGAIN" color={colors.attention} filled />
          )}
          {item.status === "IN_PROGRESS" && <Chip label="IN PROGRESS" color={colors.info} />}
          {item.status === "DEFERRED" && <Chip label="LATER" color={colors.textMuted} />}
          {steps > 0 && <Chip label={`${steps} ${steps === 1 ? "STEP" : "STEPS"}`} />}
          {item.kind === "EXTRA_JOB" && <Chip label="EXTRA JOB" color={colors.info} />}
          {rewardText !== undefined && <Chip label={rewardText} color={colors.success} />}
          {xpText !== undefined && <Chip label={xpText} color={colors.info} />}
        </View>
      </Pressable>

      {item.status === "NEEDS_REWORK" && (item.latestReview?.note || pinCount > 0) && (
        <View
          style={{ backgroundColor: `${colors.attention}14`, borderRadius: 8, padding: spacing.md }}
        >
          <AppText variant="caption" color={colors.textMuted}>
            {`${item.latestReview?.reviewer?.displayName ?? "A parent"} says:`}
          </AppText>
          {item.latestReview?.note && <AppText>{item.latestReview.note}</AppText>}
          {pinCount > 0 && (
            <Pressable accessibilityRole="button" onPress={onOpen}>
              <AppText variant="bodyStrong" color={colors.primary}>
                {`See ${pinCount === 1 ? "the spot" : `${pinCount} spots`} marked on your photo ›`}
              </AppText>
            </Pressable>
          )}
        </View>
      )}

      {can("claim") && (
        <Button
          title="I'll do it"
          accessibilityLabel={`Claim ${item.choreName}`}
          onPress={() => onAction("claim")}
          loading={busy}
        />
      )}
      {(can("complete") || can("start") || can("defer") || can("reset") || can("release")) && (
        <View style={{ flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" }}>
          {can("complete") && (
            <Button
              title="Done ✓"
              onPress={() => onAction("complete")}
              loading={busy}
              style={{ flexGrow: 1 }}
            />
          )}
          {can("start") && item.status !== "NEEDS_REWORK" && (
            <Button
              title="Start"
              variant="secondary"
              onPress={() => onAction("start")}
              disabled={busy}
            />
          )}
          {can("defer") && (
            <Button
              title="Later"
              variant="ghost"
              onPress={() => onAction("defer")}
              disabled={busy}
            />
          )}
          {can("reset") && item.status === "IN_PROGRESS" && (
            <Button
              title="Stop"
              variant="ghost"
              onPress={() => onAction("reset")}
              disabled={busy}
            />
          )}
          {can("release") && (
            <Button
              title="Give back"
              accessibilityLabel={`Give ${item.choreName} back to the job board`}
              variant="ghost"
              onPress={() => onAction("release")}
              disabled={busy}
            />
          )}
        </View>
      )}
    </Card>
  );
}
