/**
 * Notifications: the in-app inbox, per-person settings, browser push
 * subscriptions, and unsubscribing from emails. Pushes and emails themselves
 * are sent by the server's background jobs.
 */
import { DELIVERIES, NOTIFICATION_TYPES, isPushServiceEndpoint } from "@trevana/domain";
import { z } from "zod";
import { idSchema, isoDateTimeSchema } from "./common.js";

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (00:00–23:59)");

export const notificationSchema = z.object({
  id: idSchema,
  type: z.enum(NOTIFICATION_TYPES),
  title: z.string(),
  body: z.string(),
  /** What it's about, for opening it: a chore occurrence or a reward request. */
  instanceId: idSchema.nullable(),
  redemptionId: idSchema.nullable(),
  createdAt: isoDateTimeSchema,
  read: z.boolean(),
});
export type Notification = z.infer<typeof notificationSchema>;

export const inboxQuerySchema = z.object({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export const inboxSchema = z.object({
  items: z.array(notificationSchema),
  unreadCount: z.int(),
  nextCursor: z.string().nullable(),
});
export type Inbox = z.infer<typeof inboxSchema>;

export const markReadBodySchema = z.strictObject({
  /** Omit to mark everything read. */
  ids: z.array(idSchema).max(100).optional(),
});
export type MarkReadBody = z.infer<typeof markReadBodySchema>;

const channelsSchema = z.object({
  email: z.boolean(),
  push: z.boolean(),
  sms: z.boolean(),
  ntfy: z.boolean(),
});

const byTypeSchema = z.partialRecord(z.enum(NOTIFICATION_TYPES), z.enum(DELIVERIES));

export const notificationSettingsSchema = z.object({
  digestTime: timeSchema,
  quietStart: timeSchema,
  quietEnd: timeSchema,
  /** Every kind, with this person's choice (or its default). */
  byType: z.record(z.enum(NOTIFICATION_TYPES), z.enum(DELIVERIES)),
  /** Email (to a confirmed address) and browser notifications (where turned on). */
  channels: channelsSchema,
});
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

export const updateNotificationSettingsBodySchema = z.strictObject({
  digestTime: timeSchema.optional(),
  quietStart: timeSchema.optional(),
  quietEnd: timeSchema.optional(),
  /** Only the kinds being changed. */
  byType: byTypeSchema.optional(),
  channels: channelsSchema.partial().optional(),
});
export type UpdateNotificationSettingsBody = z.infer<typeof updateNotificationSettingsBodySchema>;

/** A browser's push subscription (PushSubscription.toJSON() in the browser). */
export const pushSubscriptionBodySchema = z.strictObject({
  endpoint: z
    .string()
    .max(1000)
    .refine(isPushServiceEndpoint, "Not a browser push service address"),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
});
export type PushSubscriptionBody = z.infer<typeof pushSubscriptionBodySchema>;

export const removePushSubscriptionBodySchema = z.strictObject({
  endpoint: z.string().max(1000),
});
export type RemovePushSubscriptionBody = z.infer<typeof removePushSubscriptionBodySchema>;

/** The server's VAPID public key, for PushManager.subscribe; null when push isn't set up. */
export const pushPublicKeySchema = z.object({ publicKey: z.string().nullable() });
export type PushPublicKey = z.infer<typeof pushPublicKeySchema>;

/** One-click unsubscribe from emails (the token is in every email's footer link). */
export const unsubscribeBodySchema = z.strictObject({ token: z.string().min(10).max(300) });
export type UnsubscribeBody = z.infer<typeof unsubscribeBodySchema>;

/**
 * Notifications in the ntfy app (https://ntfy.sh), on the person's own
 * random topic. Available only when the server has an ntfy server set.
 */
export const ntfyStatusSchema = z.object({
  available: z.boolean(),
  /** The ntfy server, e.g. "https://ntfy.sh". */
  server: z.string().nullable(),
  /** This person's topic, or null until they set it up. */
  topic: z.string().nullable(),
  /** Opens (or subscribes in) the ntfy app: "<server>/<topic>". */
  subscribeUrl: z.string().nullable(),
});
export type NtfyStatus = z.infer<typeof ntfyStatusSchema>;
