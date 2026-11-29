/**
 * Notifications in the ntfy app: setting up a person's topic, removing it,
 * and a test message. The digest and alerts themselves are published by the
 * jobs (jobs/notifications.ts).
 *
 * A topic is long and random ("trevana-" + 24 characters): on a public ntfy
 * server, knowing a topic's name is all it takes to read it.
 */
import { randomBytes } from "node:crypto";
import type { NtfyStatus } from "@trevana/contracts";
import { resolvePrefs } from "@trevana/domain";
import type { Deps } from "../../deps.js";
import { AppError, notFound } from "../../errors.js";

const newTopic = () =>
  `trevana-${randomBytes(15).toString("base64url").replace(/[-_]/g, "x").toLowerCase()}`;

export async function ntfyStatus(deps: Deps, userId: string): Promise<NtfyStatus> {
  const user = await deps.db.user.findUnique({
    where: { id: userId },
    select: { ntfyTopic: true },
  });
  if (!user) throw notFound("USER_NOT_FOUND", "Account not found.");
  const server = deps.ntfy.server;
  const topic = deps.ntfy.available ? user.ntfyTopic : null;
  return {
    available: deps.ntfy.available,
    server,
    topic,
    subscribeUrl: server && topic ? `${server}/${topic}` : null,
  };
}

/** Sets the ntfy channel in every family the person belongs to. */
async function setChannel(deps: Deps, userId: string, on: boolean): Promise<void> {
  const memberships = await deps.db.membership.findMany({ where: { userId } });
  for (const m of memberships) {
    const prefs = resolvePrefs(m.notificationPrefs);
    await deps.db.membership.update({
      where: { id: m.id },
      data: { notificationPrefs: { ...prefs, channels: { ...prefs.channels, ntfy: on } } },
    });
  }
}

/** Gives the person a topic (keeping one they already have) and turns ntfy on. */
export async function setUpNtfy(deps: Deps, userId: string): Promise<NtfyStatus> {
  if (!deps.ntfy.available) {
    throw new AppError(503, "NTFY_UNAVAILABLE", "ntfy isn't set up on this server.");
  }
  const user = await deps.db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.ntfyTopic) {
    await deps.db.user.update({ where: { id: userId }, data: { ntfyTopic: newTopic() } });
  }
  await setChannel(deps, userId, true);
  return ntfyStatus(deps, userId);
}

/** Forgets the topic (a new one is made if they set it up again) and turns ntfy off. */
export async function removeNtfy(deps: Deps, userId: string): Promise<void> {
  await deps.db.user.update({ where: { id: userId }, data: { ntfyTopic: null } });
  await setChannel(deps, userId, false);
}

/**
 * "Send a test": the one notification sent from a request rather than a job,
 * so a person can check their subscription right away. Rate-limited by the route.
 */
export async function testNtfy(deps: Deps, userId: string): Promise<void> {
  const user = await deps.db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!deps.ntfy.available || !user.ntfyTopic) {
    throw notFound("NTFY_NOT_SET_UP", "Set up ntfy first.");
  }
  const ok = await deps.ntfy.send({
    topic: user.ntfyTopic,
    title: "Trevana is connected",
    body: `Hi ${user.displayName}! Your daily summary will arrive here.`,
    click: deps.config.appUrl,
  });
  if (!ok) throw new AppError(502, "NTFY_FAILED", "The ntfy server didn't accept the message.");
}
