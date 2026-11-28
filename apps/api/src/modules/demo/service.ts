/**
 * The public demo: "The Riveras" (parents Alex and Jordan, kids Maya and
 * Leo), for anyone who wants to look around without signing up (a portfolio
 * visitor, a curious parent).
 *
 *   - Built through the real services (create family, add kids, starter
 *     chores, submit, approve, a goal, a reward request), so it follows every
 *     rule and shows real data.
 *   - Read-only for visitors: every change is refused with DEMO_READ_ONLY
 *     (plugins/authenticate.ts), except switching between family members, so
 *     the kid's side can be seen too. Nothing is emailed, texted, or pushed:
 *     demo addresses aren't confirmed and no browser subscribes.
 *   - Rebuilt every night (and at start-up if missing), so it's always "today".
 */
import {
  defaultAvatarColor,
  defaultWeeklyCapacity,
  instantToPlainDate,
  suggestedStarterIds,
  type AgeMember,
} from "@trevana/domain";
import { createChoreBodySchema } from "@trevana/contracts";
import type { Deps } from "../../deps.js";
import { plainToDbDate } from "../../lib/dates.js";
import { notFound } from "../../errors.js";
import { type IssuedAuth, issueSession } from "../auth/sessions.js";
import { grantPro } from "../billing/service.js";
import { createChore } from "../chores/service.js";
import { addStarterChores } from "../chores/starter.js";
import { toUserDto } from "../dto.js";
import { createChild, createFamily, updateFamily, updateMember } from "../families/service.js";
import { submitInstance } from "../instances/service.js";
import { startGoal } from "../progress/service.js";
import { reviewSubmission } from "../reviews/service.js";
import { createRewardItem, recordCorrection, requestRedemption } from "../rewards/service.js";

export const DEMO_PARENT_EMAIL = "alex@demo.trevana.app";
/** Shown in the demo banner, so visitors can switch back from a kid to a parent. */
export const DEMO_PARENT_PIN = "1234";
const DAY_MS = 86_400_000;

/** Deletes the old demo (if any) and builds a fresh one. Returns the family id. */
export async function resetDemo(deps: Deps): Promise<string> {
  const old = await deps.db.membership.findMany({
    where: { user: { isDemo: true } },
    select: { familyId: true },
  });
  const oldIds = [...new Set(old.map((m) => m.familyId))];
  // Several rows point at memberships without cascading (who submitted,
  // reviewed, created, or decided), so delete in order: chores (with their
  // occurrences, submissions, reviews, and history), then the ledger and
  // reward requests, then the family itself.
  await deps.db.$transaction(async (tx) => {
    const where = { familyId: { in: oldIds } };
    await tx.chore.deleteMany({ where });
    await tx.ledgerEntry.deleteMany({ where });
    await tx.redemption.deleteMany({ where });
    await tx.family.deleteMany({ where: { id: { in: oldIds } } });
    await tx.user.deleteMany({ where: { isDemo: true } });
  });

  const alex = await deps.db.user.create({
    data: {
      email: DEMO_PARENT_EMAIL,
      displayName: "Alex",
      avatarColor: defaultAvatarColor(0),
      isDemo: true,
    },
  });
  const created = await createFamily(deps, alex.id, {
    name: "The Riveras",
    timeZone: "America/Chicago",
  });
  const familyId = created.family.id;
  // Every Pro feature on show.
  await grantPro(deps, familyId, new Date(deps.now().getTime() + 400 * DAY_MS));
  await updateFamily(deps, alex.id, familyId, { rewardCurrency: "POINTS", gamification: true });
  const alexMember = created.members[0];
  if (alexMember) {
    await updateMember(deps, alex.id, familyId, alexMember.id, { pin: DEMO_PARENT_PIN });
  }

  // A second parent, added directly (an invite would send an email).
  const jordan = await deps.db.user.create({
    data: {
      email: "jordan@demo.trevana.app",
      displayName: "Jordan",
      avatarColor: defaultAvatarColor(1),
      isDemo: true,
    },
  });
  await deps.db.membership.create({
    data: {
      familyId,
      userId: jordan.id,
      role: "PARENT",
      capacity: defaultWeeklyCapacity("PARENT"),
    },
  });
  const maya = await createChild(deps, alex.id, familyId, {
    displayName: "Maya",
    ageGroup: "TWEEN",
  });
  const leo = await createChild(deps, alex.id, familyId, { displayName: "Leo", ageGroup: "KID" });
  await deps.db.user.updateMany({
    where: { memberships: { some: { familyId } } },
    data: { isDemo: true },
  });

  // Chores from the starter list that suit this family, planned for today on.
  const members: AgeMember[] = [
    { id: alexMember?.id ?? "", role: "PARENT", ageGroup: null },
    { id: maya.id, role: "CHILD", ageGroup: "TWEEN" },
    { id: leo.id, role: "CHILD", ageGroup: "KID" },
  ];
  const templateIds = suggestedStarterIds(["EVERYDAY", "KITCHEN", "BEDROOM", "LAUNDRY"], members);
  await addStarterChores(deps, alex.id, familyId, { templateIds: templateIds.slice(0, 14) });

  // Rewards and a shared goal.
  for (const item of [
    { name: "30 minutes of screen time", cost: 50 },
    { name: "Pick tonight's dinner", cost: 100 },
    { name: "Stay up 30 minutes later", cost: 150 },
  ]) {
    await createRewardItem(deps, alex.id, familyId, item);
  }
  await startGoal(deps, alex.id, familyId, { name: "Pizza and movie night", targetXp: 300 });

  // Today's activity: each kid hands in two chores; one is approved, one waits for review.
  const todayLocal = instantToPlainDate(deps.now(), "America/Chicago");
  const kids = [maya, leo];
  for (const kid of kids) {
    const member = await deps.db.membership.findUniqueOrThrow({ where: { id: kid.id } });
    // Two daily chores of their own that start today (the planner may give
    // the starter chores to others on the first day).
    const names =
      kid.id === maya.id
        ? ["Feed the cat", "Practice piano"]
        : ["Water the plants", "Put away toys"];
    for (const name of names) {
      await createChore(
        deps,
        alex.id,
        familyId,
        createChoreBodySchema.parse({
          name,
          effortMinutes: 10,
          recurrence: { freq: "DAILY", startDate: todayLocal },
          deadlineMinutes: 23 * 60,
          assignMode: "FIXED",
          eligibleMembershipIds: [kid.id],
        }),
      );
    }
    const today = await deps.db.choreInstance.findMany({
      where: {
        familyId,
        status: "NEW",
        occurrenceDate: { lte: plainToDbDate(todayLocal) },
        assignees: { some: { membershipId: kid.id } },
        chore: { name: { in: names } },
      },
      orderBy: { dueAt: "asc" },
      take: 2,
    });
    for (const [i, instance] of today.entries()) {
      const { submission } = await submitInstance(deps, member.userId, familyId, instance.id, {
        checklist: [],
        photoUploadIds: [],
      });
      if (i === 0) {
        await reviewSubmission(deps, alex.id, familyId, submission.id, { action: "APPROVE" });
      }
    }
  }

  // Maya saved up points and asks for a reward (it waits in Review).
  await recordCorrection(deps, alex.id, familyId, {
    memberId: maya.id,
    currency: "POINTS",
    amount: 120,
    note: "Points saved up before the demo began",
  });
  const cheapest = await deps.db.rewardItem.findFirst({
    where: { familyId },
    orderBy: { cost: "asc" },
  });
  if (cheapest) {
    const mayaUser = await deps.db.membership.findUniqueOrThrow({ where: { id: maya.id } });
    await requestRedemption(deps, mayaUser.userId, familyId, cheapest.id);
  }
  return familyId;
}

/** Builds the demo if there isn't one (at start-up). */
export async function ensureDemo(deps: Deps): Promise<void> {
  const exists = await deps.db.user.findFirst({
    where: { email: DEMO_PARENT_EMAIL, isDemo: true },
  });
  if (!exists) await resetDemo(deps);
}

/** "Try the demo": a session as Alex. */
export async function demoSession(deps: Deps): Promise<IssuedAuth> {
  const alex = await deps.db.user.findFirst({ where: { email: DEMO_PARENT_EMAIL, isDemo: true } });
  if (!alex)
    throw notFound("DEMO_UNAVAILABLE", "The demo isn't available right now. Try again soon.");
  return { user: toUserDto(alex), tokens: await issueSession(deps, alex.id) };
}
