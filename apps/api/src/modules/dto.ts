/**
 * Database rows → API response shapes (see @trevana/contracts). Keeping this in
 * one place ensures secrets such as password and PIN hashes are never
 * serialized by accident: only the fields listed here leave the server.
 */
import {
  type Family as FamilyDto,
  type Invite as InviteDto,
  type Member as MemberDto,
  type User as UserDto,
  weeklyCapacitySchema,
} from "@trevana/contracts";
import type { Family, Invite, Membership, User } from "../generated/prisma/client.js";
import { type PlanRow, toPlanDto } from "./plans/service.js";

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.email !== null && user.emailVerifiedAt !== null,
    isDemo: user.isDemo,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
  };
}

export function toFamilyDto(family: Family & PlanRow, now: Date): FamilyDto {
  return {
    id: family.id,
    name: family.name,
    timeZone: family.timeZone,
    rewardCurrency: family.rewardCurrency,
    currencyCode: family.currencyCode,
    gamification: family.gamification,
    plan: toPlanDto(family, now),
    createdAt: family.createdAt.toISOString(),
  };
}

export function toMemberDto(membership: Membership & { user: User }): MemberDto {
  return {
    id: membership.id,
    userId: membership.userId,
    displayName: membership.user.displayName,
    avatarColor: membership.user.avatarColor,
    role: membership.role,
    ageGroup: membership.ageGroup,
    // Stored as JSON; validate on the way out so a bad row fails loudly here.
    capacity: weeklyCapacitySchema.parse(membership.capacity),
    hasPin: membership.pinHash !== null,
    hasLogin: membership.user.email !== null && membership.user.passwordHash !== null,
  };
}

export function toInviteDto(invite: Invite): InviteDto {
  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    expiresAt: invite.expiresAt.toISOString(),
    createdAt: invite.createdAt.toISOString(),
  };
}
