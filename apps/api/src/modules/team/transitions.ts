/**
 * The only way a task's status changes (like Family's transition()).
 *
 * It asks the domain state machine whether the action is allowed, applies
 * the result with an optimistic version check (a stale change gets 409
 * instead of silently overwriting someone else's), assigns whoever took an
 * unassigned task, and writes the audit event. Run it inside a transaction.
 */
import {
  type TaskAction,
  type TaskStatus,
  type WorkspaceRole,
  applyTaskAction,
} from "@trevana/team-domain";
import { AppError, badRequest, conflict } from "../../errors.js";
import type { Prisma, WorkspaceMember } from "../../generated/prisma/client.js";

export interface TransitionInput {
  taskId: string;
  actor: WorkspaceMember;
  action: TaskAction;
  note?: string | undefined;
  /** The version the caller saw; omitted means "whatever is current". */
  expectedVersion?: number | undefined;
  now: Date;
}

export async function transitionTask(
  tx: Prisma.TransactionClient,
  input: TransitionInput,
): Promise<void> {
  const task = await tx.task.findUniqueOrThrow({
    where: { id: input.taskId },
    include: { assignees: { select: { memberId: true } } },
  });
  if (input.expectedVersion !== undefined && input.expectedVersion !== task.version) {
    throw conflict("STALE_TASK", "Someone else just changed this task. Refresh and try again.");
  }
  const assigneeIds = task.assignees.map((a) => a.memberId);
  const result = applyTaskAction(
    {
      status: task.status as TaskStatus,
      hasAssignees: assigneeIds.length > 0,
      hasReviewer: task.reviewerId !== null,
    },
    input.action,
    {
      role: input.actor.role as WorkspaceRole,
      isAssignee: assigneeIds.includes(input.actor.id),
      isReviewer: task.reviewerId === input.actor.id,
      isCreator: task.createdById === input.actor.id,
    },
  );
  if (!result.ok) {
    throw new AppError(
      result.code === "INVALID_TRANSITION" ? 409 : 403,
      result.code,
      result.message,
    );
  }
  if (input.action === "sendBack" && !input.note) {
    throw badRequest("NOTE_REQUIRED", "Add a note saying what needs to change.");
  }

  const { count } = await tx.task.updateMany({
    where: { id: task.id, version: task.version },
    data: {
      status: result.status,
      version: { increment: 1 },
      completedAt:
        result.status === "DONE"
          ? input.now
          : result.status === "CANCELED"
            ? task.completedAt
            : null,
    },
  });
  if (count === 0) {
    throw conflict("STALE_TASK", "Someone else just changed this task. Refresh and try again.");
  }
  if (result.assignActor) {
    await tx.taskAssignee.createMany({
      data: [{ taskId: task.id, memberId: input.actor.id }],
      skipDuplicates: true,
    });
  }
  await tx.taskEvent.create({
    data: {
      taskId: task.id,
      actorId: input.actor.id,
      action: input.action,
      fromStatus: task.status,
      toStatus: result.status,
      note: input.note ?? null,
      createdAt: input.now,
    },
  });
  // A note sent with the work back is also a comment, so it's in the conversation.
  if (input.action === "sendBack" && input.note) {
    await tx.taskComment.create({
      data: { taskId: task.id, authorId: input.actor.id, body: input.note, createdAt: input.now },
    });
  }
}
