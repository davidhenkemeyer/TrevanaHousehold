/**
 * Delivery, run by background jobs (never inside a request):
 *
 *   sendInstantNotifications — every minute: notifications whose recipient
 *     wants that kind instantly, outside their quiet hours. They go to the
 *     person's browsers (Web Push); a parent with no browser reached gets an
 *     email instead (to a confirmed address), with a one-tap link.
 *   sendDigests — every 15 minutes: one morning summary per person once
 *     their local digest time has passed (default 7:30): today's chores,
 *     anything to try again, (parents) what's waiting for review and reward
 *     requests, and how many other updates arrived. It goes to each channel
 *     the person has on: browser notifications, and email to a confirmed
 *     address (with chore names, a one-tap link, and one-click unsubscribe),
 *     and, on Pro, a text to a confirmed number that hasn't replied STOP.
 *     Nothing on an empty day.
 *
 * Everything is in the inbox regardless; these only decide what's sent.
 * Browser subscriptions the push service reports as gone are deleted.
 */
import {
  type DigestSummary,
  type PlainDate,
  type NotificationType,
  deliveryFor,
  digestDue,
  digestEmail,
  digestPath,
  digestParts,
  digestSms,
  digestText,
  inQuietHours,
  instantEmail,
  instantToPlainDate,
  instantToPlainTime,
  notificationPath,
  resolvePrefs,
  textsAllowed,
} from "@trevana/domain";
import type { FastifyBaseLogger } from "fastify";
import type { AppConfig } from "../config.js";
import type { Deps } from "../deps.js";
import { plainToDbDate } from "../lib/dates.js";
import type { EmailMessage } from "../lib/email/types.js";
import { unsubscribeHeaders, unsubscribePageUrl } from "../lib/unsubscribe.js";
import { createLink } from "../modules/auth/links.js";
import { planOf, planSelect } from "../modules/plans/service.js";
import { markOptedOut } from "../modules/texts/service.js";

export type JobDeps = Pick<Deps, "db" | "push" | "email" | "sms" | "ntfy" | "now"> & {
  config: Pick<AppConfig, "appUrl" | "apiUrl" | "jwtSecret">;
};
type Log = Pick<FastifyBaseLogger, "info" | "warn">;

/** Instant notifications older than this are left to the digest instead. */
const INSTANT_MAX_AGE_MS = 12 * 60 * 60_000;
/** Chore names listed per line in the digest email. */
const NAMES_IN_EMAIL = 6;

interface PushItem {
  userId: string;
  title: string;
  body: string;
  url: string;
  tag?: string;
}

/**
 * Sends to every browser of each user and forgets subscriptions that are
 * gone. Returns the users at least one browser accepted for.
 */
async function deliverPush(deps: JobDeps, items: readonly PushItem[]): Promise<Set<string>> {
  const reached = new Set<string>();
  if (items.length === 0) return reached;
  const subscriptions = await deps.db.pushSubscription.findMany({
    where: { userId: { in: [...new Set(items.map((i) => i.userId))] } },
  });
  const userByEndpoint = new Map(subscriptions.map((s) => [s.endpoint, s.userId]));
  const messages = items.flatMap(({ userId, ...item }) =>
    subscriptions
      .filter((s) => s.userId === userId)
      .map((s) => ({ ...item, to: { endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth } })),
  );
  if (messages.length === 0) return reached;
  const results = await deps.push.send(messages);
  const gone = results.filter((r) => r.gone).map((r) => r.endpoint);
  if (gone.length > 0) {
    await deps.db.pushSubscription.deleteMany({ where: { endpoint: { in: gone } } });
  }
  for (const r of results) {
    const userId = userByEndpoint.get(r.endpoint);
    if (r.ok && userId) reached.add(userId);
  }
  return reached;
}

/** Sends one email; false (logged) when the provider refuses or is down. */
async function sendEmail(deps: JobDeps, log: Log, message: EmailMessage): Promise<boolean> {
  try {
    await deps.email.send(message);
    return true;
  } catch (err) {
    log.warn({ err }, "Couldn't send a notification email");
    return false;
  }
}

/** The address daily and instant emails go to, or null (none, or not confirmed). */
const confirmedEmail = (user: { email: string | null; emailVerifiedAt: Date | null }) =>
  user.email !== null && user.emailVerifiedAt !== null ? user.email : null;

export async function sendInstantNotifications(deps: JobDeps, log: Log): Promise<number> {
  const now = deps.now();
  const waiting = await deps.db.notification.findMany({
    where: {
      pushedAt: null,
      digestedAt: null,
      createdAt: { gte: new Date(now.getTime() - INSTANT_MAX_AGE_MS) },
    },
    orderBy: { createdAt: "asc" },
    take: 500,
    include: {
      membership: {
        select: {
          id: true,
          role: true,
          userId: true,
          notificationPrefs: true,
          family: { select: { timeZone: true } },
          user: {
            select: { displayName: true, email: true, emailVerifiedAt: true, ntfyTopic: true },
          },
        },
      },
    },
  });
  const ready = waiting.filter((n) => {
    const prefs = resolvePrefs(n.membership.notificationPrefs);
    return (
      deliveryFor(n.type as NotificationType, prefs) === "INSTANT" &&
      !inQuietHours(instantToPlainTime(now, n.membership.family.timeZone), prefs)
    );
  });
  if (ready.length === 0) return 0;

  // Mark first, so an error part-way can't send the same notification twice.
  await deps.db.notification.updateMany({
    where: { id: { in: ready.map((n) => n.id) }, pushedAt: null },
    data: { pushedAt: now },
  });

  const reached = await deliverPush(
    deps,
    ready
      .filter((n) => resolvePrefs(n.membership.notificationPrefs).channels.push)
      .map((n) => ({
        userId: n.membership.userId,
        title: n.title,
        body: n.body,
        url: notificationPath(n.data),
      })),
  );

  // ntfy, for those who set it up (counts as reaching them, like a browser).
  for (const n of ready) {
    const m = n.membership;
    if (!m.user.ntfyTopic || !resolvePrefs(m.notificationPrefs).channels.ntfy) continue;
    const ok = await deps.ntfy.send({
      topic: m.user.ntfyTopic,
      title: n.title,
      body: n.body,
      click: `${deps.config.appUrl}${notificationPath(n.data)}`,
      priority: 4,
    });
    if (ok) reached.add(m.userId);
  }

  // Parents no browser reached get it by email (kids have no email).
  let emailed = 0;
  for (const n of ready) {
    const m = n.membership;
    const to = confirmedEmail(m.user);
    if (reached.has(m.userId) || m.role !== "PARENT" || to === null) continue;
    if (!resolvePrefs(m.notificationPrefs).channels.email) continue;
    const url = await createLink(
      deps,
      deps.db,
      { userId: m.userId, purpose: "INSTANT", path: notificationPath(n.data) },
      now,
    );
    const content = instantEmail({
      name: m.user.displayName,
      title: n.title,
      body: n.body,
      url,
      unsubscribeUrl: unsubscribePageUrl(deps.config, m.id),
    });
    const ok = await sendEmail(deps, log, {
      to,
      ...content,
      headers: unsubscribeHeaders(deps.config, m.id),
    });
    if (ok) emailed++;
  }
  log.info(
    { instant: ready.length, pushedTo: reached.size, emailed },
    "Sent instant notifications",
  );
  return ready.length;
}

const OUTSTANDING = ["NEW", "IN_PROGRESS", "DEFERRED"] as const;

export async function sendDigests(deps: JobDeps, log: Log): Promise<number> {
  const now = deps.now();
  const members = await deps.db.membership.findMany({
    where: { active: true },
    select: {
      id: true,
      familyId: true,
      role: true,
      userId: true,
      notificationPrefs: true,
      lastDigestOn: true,
      user: {
        select: {
          displayName: true,
          email: true,
          emailVerifiedAt: true,
          phone: true,
          phoneVerifiedAt: true,
          smsOptedOutAt: true,
          ntfyTopic: true,
        },
      },
      family: { select: { timeZone: true, ...planSelect } },
    },
  });

  let digests = 0;
  let emailed = 0;
  let texted = 0;
  let ntfied = 0;
  const pushes: PushItem[] = [];
  for (const m of members) {
    const prefs = resolvePrefs(m.notificationPrefs);
    const localDate = instantToPlainDate(now, m.family.timeZone);
    const localTime = instantToPlainTime(now, m.family.timeZone);
    const last = m.lastDigestOn ? m.lastDigestOn.toISOString().slice(0, 10) : null;
    if (!digestDue(localDate, localTime, prefs, last)) continue;

    // Claim today's digest first: a second job run can't send it twice.
    const claimed = await deps.db.membership.updateMany({
      where: {
        id: m.id,
        OR: [{ lastDigestOn: null }, { lastDigestOn: { lt: plainToDbDate(localDate) } }],
      },
      data: { lastDigestOn: plainToDbDate(localDate) },
    });
    if (claimed.count === 0) continue;
    digests++;

    const summary = await summarize(deps, m, localDate, prefs);
    const text = digestText(summary);
    if (!text) continue;
    const path = digestPath(summary);

    if (prefs.channels.push) {
      pushes.push({ userId: m.userId, ...text, url: path, tag: "digest" });
    }
    const to = confirmedEmail(m.user);
    if (prefs.channels.email && to !== null) {
      const url = await createLink(
        deps,
        deps.db,
        { userId: m.userId, purpose: "DIGEST", path },
        now,
      );
      const content = digestEmail({
        summary,
        url,
        unsubscribeUrl: unsubscribePageUrl(deps.config, m.id),
      });
      if (
        content &&
        (await sendEmail(deps, log, {
          to,
          ...content,
          headers: unsubscribeHeaders(deps.config, m.id),
        }))
      ) {
        emailed++;
      }
    }

    // ntfy: the short version, opening the app page (never a sign-in link: see lib/ntfy).
    if (prefs.channels.ntfy && m.user.ntfyTopic) {
      const ok = await deps.ntfy.send({
        topic: m.user.ntfyTopic,
        ...{ title: text.title, body: text.body },
        click: `${deps.config.appUrl}${path}`,
      });
      if (ok) ntfied++;
    }

    // The daily text (Pro): a confirmed number, the text channel on, not opted out.
    const phone = m.user.phoneVerifiedAt && !m.user.smsOptedOutAt ? m.user.phone : null;
    if (prefs.channels.sms && phone && textsAllowed(planOf(m.family, now))) {
      const url = await createLink(
        deps,
        deps.db,
        { userId: m.userId, purpose: "DIGEST", path },
        now,
      );
      const result = await deps.sms.send(
        phone,
        digestSms({ name: m.user.displayName, parts: digestParts(summary), url }),
      );
      if (result.optedOut) await markOptedOut(deps, phone);
      if (result.ok) texted++;
      else if (!result.optedOut) log.warn({ membershipId: m.id }, "Couldn't send a daily text");
    }
  }

  const reached = await deliverPush(deps, pushes);
  if (digests > 0) {
    log.info({ digests, pushedTo: reached.size, emailed, texted, ntfied }, "Sent daily digests");
  }
  return digests;
}

/** Today's counts for one member, and marks their undelivered news as digested. */
async function summarize(
  deps: JobDeps,
  m: { id: string; familyId: string; role: string; user: { displayName: string } },
  localDate: PlainDate,
  prefs: ReturnType<typeof resolvePrefs>,
): Promise<DigestSummary> {
  const now = deps.now();
  const mine = { assignees: { some: { membershipId: m.id } }, board: { not: "OPEN" as const } };
  const today = plainToDbDate(localDate);
  const dueWhere = { ...mine, status: { in: [...OUTSTANDING] }, occurrenceDate: { lte: today } };
  const choresToday = await deps.db.choreInstance.count({ where: dueWhere });
  const choreNames = (
    await deps.db.choreInstance.findMany({
      where: dueWhere,
      orderBy: { dueAt: "asc" },
      take: NAMES_IN_EMAIL,
      select: { chore: { select: { name: true } } },
    })
  ).map((i) => i.chore.name);
  const reworkWhere = { ...mine, status: "NEEDS_REWORK" as const };
  const toTryAgain = await deps.db.choreInstance.count({ where: reworkWhere });
  const tryAgainNames = (
    await deps.db.choreInstance.findMany({
      where: reworkWhere,
      take: NAMES_IN_EMAIL,
      select: { chore: { select: { name: true } } },
    })
  ).map((i) => i.chore.name);
  const isParent = m.role === "PARENT";
  const waitingForReview = isParent
    ? await deps.db.choreInstance.count({
        where: { familyId: m.familyId, status: "PENDING_REVIEW" },
      })
    : 0;
  const rewardRequests = isParent
    ? await deps.db.redemption.count({ where: { familyId: m.familyId, status: "REQUESTED" } })
    : 0;

  // News since the last digest that wasn't sent on its own.
  const news = await deps.db.notification.findMany({
    where: { membershipId: m.id, pushedAt: null, digestedAt: null },
    select: { id: true, type: true },
  });
  const updates = news.filter(
    (n) => deliveryFor(n.type as NotificationType, prefs) === "DIGEST",
  ).length;
  if (news.length > 0) {
    await deps.db.notification.updateMany({
      where: { id: { in: news.map((n) => n.id) } },
      data: { digestedAt: now },
    });
  }

  return {
    name: m.user.displayName,
    choresToday,
    toTryAgain,
    waitingForReview,
    rewardRequests,
    updates,
    choreNames,
    tryAgainNames,
  };
}
