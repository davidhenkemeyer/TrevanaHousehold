/**
 * Email invitations to a workspace (Trevana Team).
 *
 * An admin invites an address; the invitee gets an email with a link to the
 * Team app's join page (`/join/<token>`). The token is a 256-bit secret; only
 * its hash is stored. To accept, the invitee signs in (or signs up) with the
 * invited address: one Trevana account works for Family and Team.
 * Pending invitations count toward the plan's people limit.
 */
import type {
  AcceptWorkspaceInviteResponse,
  CreateWorkspaceInviteBody,
  CreateWorkspaceInviteResponse,
  InvitePreview,
  WorkspaceInviteList,
} from "@trevana/team-contracts";
import { workspaceInviteEmail } from "@trevana/team-domain";
import type { Deps } from "../../deps.js";
import { AppError, conflict, forbidden, notFound } from "../../errors.js";
import { randomToken, sha256 } from "../../lib/secrets.js";
import { requireWorkspaceAdmin } from "./access.js";
import { requireRoomForMember } from "./plans.js";
import { toInviteDto } from "./views.js";

const MS_PER_DAY = 86_400_000;
const pending = (now: Date) => ({ acceptedAt: null, revokedAt: null, expiresAt: { gt: now } });

export async function createInvite(
  deps: Deps,
  userId: string,
  workspaceId: string,
  body: CreateWorkspaceInviteBody,
): Promise<CreateWorkspaceInviteResponse> {
  const me = await requireWorkspaceAdmin(deps.db, workspaceId, userId);
  const now = deps.now();
  const email = body.email;
  const role = body.role ?? "MEMBER";

  const existing = await deps.db.workspaceMember.findFirst({
    where: { workspaceId, active: true, user: { email } },
  });
  if (existing) throw conflict("ALREADY_MEMBER", "That person is already in this workspace.");

  const token = randomToken();
  const invite = await deps.db.$transaction(async (tx) => {
    // A new invite replaces an earlier pending one for the same address.
    await tx.workspaceInvite.updateMany({
      where: { workspaceId, email, ...pending(now) },
      data: { revokedAt: now },
    });
    await requireRoomForMember(tx, workspaceId, now, { countingInvites: true });
    return tx.workspaceInvite.create({
      data: {
        workspaceId,
        email,
        role,
        tokenHash: sha256(token),
        expiresAt: new Date(now.getTime() + deps.config.inviteTtlDays * MS_PER_DAY),
        createdByMemberId: me.id,
        createdAt: now,
      },
    });
  });

  const url = `${deps.config.teamAppUrl}/join/${token}`;
  const workspace = await deps.db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
  const inviter = await deps.db.user.findUniqueOrThrow({ where: { id: userId } });
  let emailed = false;
  try {
    const content = workspaceInviteEmail({
      inviterName: inviter.displayName,
      workspaceName: workspace.name,
      url,
      expiresInDays: deps.config.inviteTtlDays,
    });
    await deps.email.send({ to: email, ...content });
    emailed = true;
  } catch {
    // The admin still gets the link to share another way.
  }
  return { invite: toInviteDto(invite), url, emailed };
}

export async function listInvites(
  deps: Deps,
  userId: string,
  workspaceId: string,
): Promise<WorkspaceInviteList> {
  await requireWorkspaceAdmin(deps.db, workspaceId, userId);
  const invites = await deps.db.workspaceInvite.findMany({
    where: { workspaceId, ...pending(deps.now()) },
    orderBy: { createdAt: "desc" },
  });
  return { invites: invites.map(toInviteDto) };
}

export async function revokeInvite(
  deps: Deps,
  userId: string,
  workspaceId: string,
  inviteId: string,
): Promise<void> {
  await requireWorkspaceAdmin(deps.db, workspaceId, userId);
  const { count } = await deps.db.workspaceInvite.updateMany({
    where: { id: inviteId, workspaceId, ...pending(deps.now()) },
    data: { revokedAt: deps.now() },
  });
  if (count === 0) throw notFound("INVITE_NOT_FOUND", "That invitation isn't pending.");
}

async function findPending(deps: Deps, token: string) {
  const invite = await deps.db.workspaceInvite.findUnique({
    where: { tokenHash: sha256(token) },
    include: { workspace: true, createdBy: { include: { user: true } } },
  });
  const now = deps.now();
  if (!invite || invite.revokedAt || invite.acceptedAt || invite.expiresAt <= now) {
    throw notFound(
      "INVITE_NOT_FOUND",
      "This invitation has expired or was already used. Ask for a new one.",
    );
  }
  return invite;
}

/** What the join page shows before accepting. */
export async function previewInvite(deps: Deps, token: string): Promise<InvitePreview> {
  const invite = await findPending(deps, token);
  return {
    workspaceName: invite.workspace.name,
    inviterName: invite.createdBy.user.displayName,
    email: invite.email,
    role: invite.role,
  };
}

export async function acceptInvite(
  deps: Deps,
  userId: string,
  token: string,
): Promise<AcceptWorkspaceInviteResponse> {
  const invite = await findPending(deps, token);
  const user = await deps.db.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.email?.toLowerCase() !== invite.email.toLowerCase()) {
    throw forbidden(
      "INVITE_EMAIL_MISMATCH",
      `This invitation is for ${invite.email}. Sign in with that address to accept it.`,
    );
  }
  const now = deps.now();
  return deps.db.$transaction(async (tx) => {
    // Claim the invite first, so two tabs can't both accept it.
    const claimed = await tx.workspaceInvite.updateMany({
      where: { id: invite.id, acceptedAt: null, revokedAt: null },
      data: { acceptedAt: now },
    });
    if (claimed.count === 0) {
      throw new AppError(404, "INVITE_NOT_FOUND", "This invitation was already used.");
    }
    const existing = await tx.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId } },
    });
    if (existing?.active) {
      return { workspaceId: invite.workspaceId, memberId: existing.id };
    }
    // The invite already counted toward the plan, so no new limit check here.
    const member = existing
      ? await tx.workspaceMember.update({
          where: { id: existing.id },
          data: { active: true, role: invite.role },
        })
      : await tx.workspaceMember.create({
          data: { workspaceId: invite.workspaceId, userId, role: invite.role, createdAt: now },
        });
    // In a one-team workspace, join that team.
    const teams = await tx.team.findMany({
      where: { workspaceId: invite.workspaceId, archivedAt: null },
      select: { id: true },
    });
    if (teams.length === 1) {
      await tx.teamMember.createMany({
        data: [{ teamId: teams[0]!.id, memberId: member.id }],
        skipDuplicates: true,
      });
    }
    return { workspaceId: invite.workspaceId, memberId: member.id };
  });
}
