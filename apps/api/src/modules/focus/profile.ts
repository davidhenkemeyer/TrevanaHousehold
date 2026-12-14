/**
 * A person's Trevana Focus profile: their time zone, the daily email, and
 * the trial. It's made the first time they use Focus, which needs their
 * confirmation that they're 18 or older (Focus is for adults at launch).
 */
import type { FocusProfileResponse, UpdateFocusProfileBody } from "@trevana/focus-contracts";
import { type PlainDate, instantToPlainDate } from "@trevana/domain";
import { focusTrialEndsAt } from "@trevana/focus-domain";
import type { Deps } from "../../deps.js";
import { AppError, notFound } from "../../errors.js";
import type { FocusProfile } from "../../generated/prisma/client.js";
import { countActiveGoals, planForProfile } from "./plans.js";
import { toPlanDto } from "./views.js";

type ProfileDeps = Pick<Deps, "db" | "now">;

/** The caller's profile, or 404 FOCUS_NOT_STARTED before they've set Focus up. */
export async function requireProfile(deps: ProfileDeps, userId: string): Promise<FocusProfile> {
  const profile = await deps.db.focusProfile.findUnique({ where: { userId } });
  if (!profile) throw notFound("FOCUS_NOT_STARTED", "Set up Trevana Focus first.");
  return profile;
}

/** The person's local date now. */
export function todayFor(profile: Pick<FocusProfile, "timeZone">, now: Date): PlainDate {
  return instantToPlainDate(now, profile.timeZone);
}

export async function getProfile(deps: ProfileDeps, userId: string): Promise<FocusProfileResponse> {
  const profile = await deps.db.focusProfile.findUnique({ where: { userId } });
  if (!profile) return { profile: null };
  return {
    profile: {
      timeZone: profile.timeZone,
      digestTime: profile.digestTime,
      digestEmail: profile.digestEmail,
      ageConfirmedAt: profile.ageConfirmedAt.toISOString(),
      plan: toPlanDto(planForProfile(profile, deps.now())),
      activeGoals: await countActiveGoals(deps.db, userId),
    },
  };
}

/** Creates the profile on first use (time zone and 18+ needed), or updates it. */
export async function updateProfile(
  deps: ProfileDeps,
  userId: string,
  body: UpdateFocusProfileBody,
): Promise<FocusProfileResponse> {
  const existing = await deps.db.focusProfile.findUnique({ where: { userId } });
  const settings = {
    ...(body.timeZone !== undefined && { timeZone: body.timeZone }),
    ...(body.digestTime !== undefined && { digestTime: body.digestTime }),
    ...(body.digestEmail !== undefined && { digestEmail: body.digestEmail }),
  };
  if (existing) {
    await deps.db.focusProfile.update({ where: { userId }, data: settings });
  } else {
    if (body.ageConfirmed !== true) {
      throw new AppError(
        400,
        "AGE_CONFIRMATION_REQUIRED",
        "Trevana Focus is for adults (18 or older).",
      );
    }
    if (!body.timeZone) throw new AppError(400, "TIME_ZONE_REQUIRED", "Choose your time zone.");
    const now = deps.now();
    await deps.db.focusProfile.create({
      data: {
        userId,
        ...settings,
        timeZone: body.timeZone,
        ageConfirmedAt: now,
        trialEndsAt: focusTrialEndsAt(now),
      },
    });
  }
  return getProfile(deps, userId);
}
