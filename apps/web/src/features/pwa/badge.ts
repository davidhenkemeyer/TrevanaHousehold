/**
 * The number on the installed app's icon (the App Badging API): the
 * person's chores still to do today, plus, for a parent, chores waiting for
 * their review. It replaces the home-screen widget as the at-a-glance count.
 */
import type { Instance } from "@trevana/contracts";

/** Still to do, including late ones and ones sent back to try again. */
const LEFT = new Set<Instance["status"]>(["NEW", "IN_PROGRESS", "DEFERRED", "NEEDS_REWORK"]);

export function badgeCount(
  items: readonly Instance[],
  membershipId: string,
  role: "PARENT" | "CHILD",
): number {
  const left = items.filter(
    (i) => LEFT.has(i.status) && i.assignees.some((a) => a.membershipId === membershipId),
  ).length;
  const waiting = role === "PARENT" ? items.filter((i) => i.status === "PENDING_REVIEW").length : 0;
  return left + waiting;
}
