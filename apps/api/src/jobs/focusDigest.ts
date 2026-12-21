/**
 * Trevana Focus's daily email: once a day, after the person's chosen time
 * (07:30 by default) in their time zone. It leads with the streak, then each
 * active goal with its pace and today's steps, and one button that signs the
 * person in to Today (a one-tap DIGEST link). Steps are checked off in the
 * app: a link that checked one off by itself could be "clicked" by an email
 * scanner.
 *
 * Only to confirmed addresses, only with the email turned on, and only when
 * there's at least one active goal. The day is claimed before sending, so a
 * second run can't send it twice.
 */
import { instantToPlainTime } from "@trevana/domain";
import {
  focusDigestDue,
  focusDigestEmail,
  itemsDueOn,
  progressFor,
  stepLine,
} from "@trevana/focus-domain";
import type { FastifyBaseLogger } from "fastify";
import type { AppConfig } from "../config.js";
import type { Deps } from "../deps.js";
import { dbDateToPlain, plainToDbDate } from "../lib/dates.js";
import { focusUnsubscribeHeaders, focusUnsubscribePageUrl } from "../lib/unsubscribe.js";
import { createLink } from "../modules/auth/links.js";
import { isLive, loadGoalStateFor, streaksOf } from "../modules/focus/goals.js";
import { todayFor } from "../modules/focus/profile.js";
import { toGoalSpec, toPlanItemSpec } from "../modules/focus/views.js";

export type FocusJobDeps = Pick<Deps, "db" | "email" | "now"> & {
  config: Pick<AppConfig, "appUrl" | "apiUrl" | "jwtSecret" | "focusAppUrl">;
};
type Log = Pick<FastifyBaseLogger, "info" | "warn">;

/** Sends every Focus daily email that's due. Returns how many went out. */
export async function sendFocusDigests(deps: FocusJobDeps, log: Log): Promise<number> {
  const now = deps.now();
  const profiles = await deps.db.focusProfile.findMany({
    where: {
      digestEmail: true,
      user: { email: { not: null }, emailVerifiedAt: { not: null } },
      // Only people working on something.
      AND: [{ user: { focusGoals: { some: { status: "ACTIVE" } } } }],
    },
    include: { user: { select: { email: true, displayName: true } } },
  });

  let sent = 0;
  for (const profile of profiles) {
    const today = todayFor(profile, now);
    const localTime = instantToPlainTime(now, profile.timeZone);
    const last = profile.lastDigestOn ? dbDateToPlain(profile.lastDigestOn) : null;
    if (!focusDigestDue(today, localTime, profile.digestTime, last)) continue;

    // Claim today's email first.
    const claimed = await deps.db.focusProfile.updateMany({
      where: {
        userId: profile.userId,
        OR: [{ lastDigestOn: null }, { lastDigestOn: { lt: plainToDbDate(today) } }],
      },
      data: { lastDigestOn: plainToDbDate(today) },
    });
    if (claimed.count === 0 || !profile.user.email) continue;

    const state = await loadGoalStateFor(deps, profile, today);
    const { overall } = streaksOf(state, today);
    // Goals over the plan's limit are paused by it: not in the email.
    const goals = state.goals
      .filter((g) => isLive(state, g) && dbDateToPlain(g.startDate) <= today)
      .map((g) => ({
        title: g.title,
        paceText: progressFor(
          toGoalSpec(g),
          (state.entries.get(g.id) ?? []).map((e) => ({
            date: dbDateToPlain(e.date),
            value: e.value,
          })),
          today,
        ).paceText,
        items: itemsDueOn(g.planItems.map(toPlanItemSpec), today, state.oneOffDoneOn).map((i) =>
          stepLine(i, today),
        ),
      }));

    const url = await createLink(
      deps,
      deps.db,
      { userId: profile.userId, purpose: "DIGEST", path: "/", app: "focus" },
      now,
    );
    const content = focusDigestEmail({
      name: profile.user.displayName,
      streak: overall.current,
      goals,
      url,
      unsubscribeUrl: focusUnsubscribePageUrl(deps.config, profile.userId),
    });
    if (!content) continue;
    try {
      await deps.email.send({
        to: profile.user.email,
        ...content,
        headers: focusUnsubscribeHeaders(deps.config, profile.userId),
      });
      sent++;
    } catch (err) {
      log.warn({ err }, "Couldn't send a Focus daily email");
    }
  }
  if (sent > 0) log.info({ sent }, "Sent Focus daily emails");
  return sent;
}
