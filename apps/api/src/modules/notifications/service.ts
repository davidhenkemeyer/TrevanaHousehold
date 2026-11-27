/**
 * Notifications: writing them (`notify`), the inbox, settings, browser push
 * subscriptions, and unsubscribing from emails.
 *
 * `notify` is the only way a notification is created. It writes inbox rows
 * in the caller's transaction and sends nothing: pushes go out from the
 * background jobs (jobs/notifications.ts), instantly or in the daily digest,
 * by browser notification and email, per each person's settings. The person who caused an event is never
 * notified about it.
 */
import type {
  Inbox,
  MarkReadBody,
  Notification as NotificationDto,
  NotificationSettings,
  PushSubscriptionBody,
  UpdateNotificationSettingsBody,
} from "@trevana/contracts";
import {
  NOTIFICATION_TYPES,
  type NotificationDetails,
  type NotificationType,
  deliveryFor,
  notificationText,
  resolvePrefs,
} from "@trevana/domain";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { badRequest } from "../../errors.js";
import { readUnsubscribeToken } from "../../lib/unsubscribe.js";
import type { Notification, Prisma } from "../../generated/prisma/client.js";
import { decodeCursor, encodeCursor } from "../../lib/cursor.js";
import { requireMember } from "../access.js";

type DbOrTx = Deps["db"] | Prisma.TransactionClient;

export interface NotifyInput {
  familyId: string;
  /** Membership ids. */
  to: readonly string[];
  /** The person who caused it; never notified. */
  exclude?: string | undefined;
  type: NotificationType;
  details: NotificationDetails;
  data?: { instanceId?: string; redemptionId?: string };
}

export async function notify(tx: DbOrTx, now: Date, input: NotifyInput): Promise<void> {
  const recipients = [...new Set(input.to)].filter((id) => id !== input.exclude);
  if (recipients.length === 0) return;
  const { title, body } = notificationText(input.type, input.details);
  await tx.notification.createMany({
    data: recipients.map((membershipId) => ({
      familyId: input.familyId,
      membershipId,
      type: input.type,
      title,
      body,
      ...(input.data && { data: input.data }),
      createdAt: now,
    })),
  });
}

/** The family's active parents' membership ids. */
export async function parentsOf(tx: DbOrTx, familyId: string): Promise<string[]> {
  const parents = await tx.membership.findMany({
    where: { familyId, role: "PARENT", active: true },
    select: { id: true },
  });
  return parents.map((p) => p.id);
}

/** Everyone active in the family. */
export async function everyoneIn(tx: DbOrTx, familyId: string): Promise<string[]> {
  const members = await tx.membership.findMany({
    where: { familyId, active: true },
    select: { id: true },
  });
  return members.map((m) => m.id);
}

export async function displayNameOf(tx: DbOrTx, membershipId: string): Promise<string> {
  const m = await tx.membership.findUnique({
    where: { id: membershipId },
    select: { user: { select: { displayName: true } } },
  });
  return m?.user.displayName ?? "Someone";
}

// The inbox

const dataSchema = z
  .object({ instanceId: z.string().optional(), redemptionId: z.string().optional() })
  .catch({});

function toDto(row: Notification): NotificationDto {
  const data = dataSchema.parse(row.data ?? {});
  return {
    id: row.id,
    type: (NOTIFICATION_TYPES as readonly string[]).includes(row.type)
      ? (row.type as NotificationType)
      : "APPROVED",
    title: row.title,
    body: row.body,
    instanceId: data.instanceId ?? null,
    redemptionId: data.redemptionId ?? null,
    createdAt: row.createdAt.toISOString(),
    read: row.readAt !== null,
  };
}

const cursorSchema = z.object({ t: z.string(), id: z.string() });

export async function getInbox(
  deps: Deps,
  userId: string,
  familyId: string,
  query: { cursor?: string | undefined; limit: number },
): Promise<Inbox> {
  const member = await requireMember(deps.db, familyId, userId);
  const after = decodeCursor(query.cursor, cursorSchema);
  const rows = await deps.db.notification.findMany({
    where: {
      membershipId: member.id,
      ...(after && {
        OR: [
          { createdAt: { lt: new Date(after.t) } },
          { createdAt: new Date(after.t), id: { lt: after.id } },
        ],
      }),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
  });
  const unreadCount = await deps.db.notification.count({
    where: { membershipId: member.id, readAt: null },
  });
  const page = rows.slice(0, query.limit);
  const last = page.at(-1);
  return {
    items: page.map(toDto),
    unreadCount,
    nextCursor:
      rows.length > query.limit && last
        ? encodeCursor({ t: last.createdAt.toISOString(), id: last.id })
        : null,
  };
}

export async function markRead(
  deps: Deps,
  userId: string,
  familyId: string,
  body: MarkReadBody,
): Promise<void> {
  const member = await requireMember(deps.db, familyId, userId);
  await deps.db.notification.updateMany({
    where: {
      membershipId: member.id, // only your own
      readAt: null,
      ...(body.ids !== undefined && { id: { in: body.ids } }),
    },
    data: { readAt: deps.now() },
  });
}

// Settings

function toSettings(stored: unknown): NotificationSettings {
  const prefs = resolvePrefs(stored);
  return {
    digestTime: prefs.digestTime,
    quietStart: prefs.quietStart,
    quietEnd: prefs.quietEnd,
    byType: Object.fromEntries(
      NOTIFICATION_TYPES.map((type) => [type, deliveryFor(type, prefs)]),
    ) as NotificationSettings["byType"],
    channels: prefs.channels,
  };
}

export async function getSettings(
  deps: Deps,
  userId: string,
  familyId: string,
): Promise<NotificationSettings> {
  const member = await requireMember(deps.db, familyId, userId);
  return toSettings(member.notificationPrefs);
}

export async function updateSettings(
  deps: Deps,
  userId: string,
  familyId: string,
  body: UpdateNotificationSettingsBody,
): Promise<NotificationSettings> {
  const member = await requireMember(deps.db, familyId, userId);
  const current = resolvePrefs(member.notificationPrefs);
  const next = {
    digestTime: body.digestTime ?? current.digestTime,
    quietStart: body.quietStart ?? current.quietStart,
    quietEnd: body.quietEnd ?? current.quietEnd,
    byType: { ...current.byType, ...body.byType },
    channels: { ...current.channels, ...body.channels },
  };
  await deps.db.membership.update({ where: { id: member.id }, data: { notificationPrefs: next } });
  return toSettings(next);
}

// Browser push subscriptions (per signed-in user, not per family)

/**
 * Saves this browser's subscription for the signed-in user. A browser has one
 * subscription; if someone else signs in on it, it moves to them.
 */
export async function savePushSubscription(
  deps: Deps,
  userId: string,
  body: PushSubscriptionBody,
): Promise<void> {
  const now = deps.now();
  const keys = { p256dh: body.keys.p256dh, auth: body.keys.auth };
  await deps.db.pushSubscription.upsert({
    where: { endpoint: body.endpoint },
    create: { userId, endpoint: body.endpoint, ...keys, createdAt: now, lastSeenAt: now },
    update: { userId, ...keys, lastSeenAt: now },
  });
}

export async function removePushSubscription(
  deps: Deps,
  userId: string,
  endpoint: string,
): Promise<void> {
  await deps.db.pushSubscription.deleteMany({ where: { endpoint, userId } });
}

// Unsubscribing from emails (from a link in one; no sign-in needed)

/** Turns daily and instant emails off for the membership the token is for. */
export async function unsubscribeEmail(deps: Deps, token: string): Promise<void> {
  const membershipId = readUnsubscribeToken(deps.config, token);
  const member = membershipId
    ? await deps.db.membership.findUnique({ where: { id: membershipId } })
    : null;
  if (!member) throw badRequest("INVALID_TOKEN", "This unsubscribe link doesn't work.");
  const current = resolvePrefs(member.notificationPrefs);
  await deps.db.membership.update({
    where: { id: member.id },
    data: { notificationPrefs: { ...current, channels: { ...current.channels, email: false } } },
  });
}
