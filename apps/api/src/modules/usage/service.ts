/**
 * Usage numbers for the owner: how many people signed up and used Trevana in
 * a time window, overall and per app (Family, Team, Focus). Read-only counts
 * over data the apps already keep; nothing extra is tracked about anyone.
 *
 * This module reads Family, Team, and Focus tables directly (it never imports
 * their modules) because it's an operator's report across the whole suite.
 * The public demo's people and family are left out everywhere; demo sign-ins
 * are counted on their own.
 *
 * "Active" means someone used an app in the window: their session was renewed
 * (a refresh token is made each time an app is opened or used for more than
 * 15 minutes, and they're never deleted), or, per app, they did something
 * there (a chore action, a task change, a Focus check-off or entry).
 */
import { Prisma } from "../../generated/prisma/client.js";
import type { Db } from "../../db.js";

export interface UsageWindow {
  from: Date;
  to: Date;
}

export interface UsageReport extends UsageWindow {
  accounts: {
    /** New sign-ups with an email (people who can sign in on their own). */
    new: number;
    /** New kid profiles (no email; a parent added them). */
    newKidProfiles: number;
    /** All accounts with an email, as of `to`. */
    total: number;
  };
  people: {
    /** Different people (any account, kids included) who used any app. */
    active: number;
    /** Sessions started (sign-ins, one-tap links, kid devices), not renewals. */
    signIns: number;
  };
  /** Sessions started in the public demo. */
  demoSignIns: number;
  family: {
    new: number;
    /** Families where someone did a chore action (done, approved, claimed, ...). */
    active: number;
    total: number;
    /** Pro: paying through Stripe, on a gift, or in the free trial (as of `to`). */
    paying: number;
    gifted: number;
    trialing: number;
  };
  team: {
    new: number;
    /** Workspaces where someone created or moved a task. */
    active: number;
    total: number;
  };
  focus: {
    new: number;
    /** People who checked off a step or logged something. */
    active: number;
    total: number;
    /** Focus people whose trial is still running. */
    trialing: number;
    /** People with a running paid plan, by plan. */
    paying: { BASIC: number; SILVER: number; GOLD: number };
    /** People with a running gift (gift codes, focus:grant). */
    gifted: number;
    /** Calls to the AI model (the coach) and what they cost, in millionths of a dollar. */
    aiCalls: number;
    aiCostMicros: number;
  };
  /** Feedback messages received (Me > Send feedback). */
  feedback: number;
}

/** Families with no demo members: the public demo family isn't a customer. */
const realFamily = { memberships: { none: { user: { isDemo: true } } } } as const;

const count = async (db: Db, query: Prisma.Sql): Promise<number> => {
  const rows = await db.$queryRaw<{ n: bigint }[]>(query);
  return Number(rows[0]?.n ?? 0);
};

export async function collectUsage(db: Db, window: UsageWindow): Promise<UsageReport> {
  const { from, to } = window;
  const inWindow = { gte: from, lt: to };

  // A session started (not a renewal): no other token was replaced by it.
  const started = (demo: boolean) => Prisma.sql`
    SELECT count(*) AS n FROM "RefreshToken" t JOIN "User" u ON u.id = t."userId"
    WHERE u."isDemo" = ${demo} AND t."createdAt" >= ${from} AND t."createdAt" < ${to}
      AND NOT EXISTS (SELECT 1 FROM "RefreshToken" p WHERE p."replacedById" = t.id)`;

  return {
    from,
    to,
    accounts: {
      new: await db.user.count({
        where: { isDemo: false, email: { not: null }, createdAt: inWindow },
      }),
      newKidProfiles: await db.user.count({
        where: { isDemo: false, email: null, createdAt: inWindow },
      }),
      total: await db.user.count({
        where: { isDemo: false, email: { not: null }, createdAt: { lt: to } },
      }),
    },
    people: {
      active: await count(
        db,
        Prisma.sql`
          SELECT count(DISTINCT t."userId") AS n FROM "RefreshToken" t JOIN "User" u ON u.id = t."userId"
          WHERE NOT u."isDemo" AND t."createdAt" >= ${from} AND t."createdAt" < ${to}`,
      ),
      signIns: await count(db, started(false)),
    },
    demoSignIns: await count(db, started(true)),
    family: {
      new: await db.family.count({ where: { ...realFamily, createdAt: inWindow } }),
      active: await count(
        db,
        Prisma.sql`
          SELECT count(DISTINCT m."familyId") AS n FROM "InstanceEvent" e
          JOIN "Membership" m ON m.id = e."actorMembershipId" JOIN "User" u ON u.id = m."userId"
          WHERE NOT u."isDemo" AND e."createdAt" >= ${from} AND e."createdAt" < ${to}`,
      ),
      total: await db.family.count({ where: { ...realFamily, createdAt: { lt: to } } }),
      paying: await db.subscription.count({
        where: { store: "STRIPE", expiresAt: { gt: to }, family: realFamily },
      }),
      gifted: await db.subscription.count({
        where: { store: "PROMOTIONAL", expiresAt: { gt: to }, family: realFamily },
      }),
      trialing: await db.family.count({
        where: { ...realFamily, createdAt: { lt: to }, trialEndsAt: { gt: to } },
      }),
    },
    team: {
      new: await db.workspace.count({ where: { createdAt: inWindow } }),
      active: await count(
        db,
        Prisma.sql`
          SELECT count(DISTINCT k."workspaceId") AS n FROM "TaskEvent" e JOIN "Task" k ON k.id = e."taskId"
          WHERE e."actorId" IS NOT NULL AND e."createdAt" >= ${from} AND e."createdAt" < ${to}`,
      ),
      total: await db.workspace.count({ where: { createdAt: { lt: to } } }),
    },
    focus: {
      new: await db.focusProfile.count({ where: { createdAt: inWindow } }),
      active: await count(
        db,
        Prisma.sql`
          SELECT count(DISTINCT g."userId") AS n FROM "FocusGoal" g
          WHERE EXISTS (
              SELECT 1 FROM "FocusEntry" x
              WHERE x."goalId" = g.id AND x."createdAt" >= ${from} AND x."createdAt" < ${to})
            OR EXISTS (
              SELECT 1 FROM "FocusPlanItem" p JOIN "FocusCheckIn" c ON c."planItemId" = p.id
              WHERE p."goalId" = g.id AND c."createdAt" >= ${from} AND c."createdAt" < ${to})`,
      ),
      total: await db.focusProfile.count({ where: { createdAt: { lt: to } } }),
      trialing: await db.focusProfile.count({
        where: { createdAt: { lt: to }, trialEndsAt: { gt: to } },
      }),
      paying: {
        BASIC: await db.focusSubscription.count({
          where: { tier: "BASIC", expiresAt: { gt: to } },
        }),
        SILVER: await db.focusSubscription.count({
          where: { tier: "SILVER", expiresAt: { gt: to } },
        }),
        GOLD: await db.focusSubscription.count({ where: { tier: "GOLD", expiresAt: { gt: to } } }),
      },
      gifted: await db.focusSubscription.count({ where: { giftEndsAt: { gt: to } } }),
      ...(await aiUsage(db, inWindow)),
    },
    feedback: await db.feedback.count({ where: { createdAt: inWindow } }),
  };
}

/** Someone who signed up in a window, and which apps they've set up so far. */
export interface NewAccount {
  displayName: string;
  email: string;
  createdAt: Date;
  apps: ("Family" | "Team" | "Focus")[];
}

/** Accounts with an email made in the window, oldest first (for the sign-up alert). */
export async function newAccounts(db: Db, window: UsageWindow): Promise<NewAccount[]> {
  const users = await db.user.findMany({
    where: { isDemo: false, email: { not: null }, createdAt: { gte: window.from, lt: window.to } },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      displayName: true,
      email: true,
      createdAt: true,
      memberships: { where: { active: true }, select: { id: true }, take: 1 },
      workspaceMembers: { where: { active: true }, select: { id: true }, take: 1 },
      focusProfile: { select: { userId: true } },
    },
  });
  return users.map((u) => ({
    displayName: u.displayName,
    email: u.email ?? "",
    createdAt: u.createdAt,
    apps: [
      ...(u.memberships.length > 0 ? (["Family"] as const) : []),
      ...(u.workspaceMembers.length > 0 ? (["Team"] as const) : []),
      ...(u.focusProfile ? (["Focus"] as const) : []),
    ],
  }));
}

/** The AI coach's calls and their cost in a window. */
async function aiUsage(
  db: Db,
  createdAt: { gte: Date; lt: Date },
): Promise<{ aiCalls: number; aiCostMicros: number }> {
  const sum = await db.focusAiUsage.aggregate({
    where: { createdAt },
    _count: true,
    _sum: { costMicros: true },
  });
  return { aiCalls: sum._count, aiCostMicros: sum._sum.costMicros ?? 0 };
}
