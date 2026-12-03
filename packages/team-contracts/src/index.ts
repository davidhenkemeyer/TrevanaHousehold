/**
 * Trevana Team's API schemas (routes under /v1/team). Account-level schemas
 * (sign-in, the user, errors) are shared with Family in @trevana/contracts.
 */
import { emailSchema, idSchema, isoDateTimeSchema, timeZoneSchema } from "@trevana/contracts";
import {
  MAX_CHECKLIST_ITEMS,
  MAX_COMMENT_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_ESTIMATE_MINUTES,
  MAX_TIME_ENTRY_MINUTES,
  MAX_TITLE_LENGTH,
  MAX_WEEKLY_CAPACITY_MINUTES,
  TASK_ACTIONS,
  TASK_STATUSES,
  TEAM_PLAN_TIERS,
  TEAM_PRO_FEATURES,
  WORKSPACE_ROLES,
} from "@trevana/team-domain";
import { z } from "zod";

const nameSchema = z.string().trim().min(1).max(80);
const dateSchema = z.iso.date();

export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES);
export const taskStatusSchema = z.enum(TASK_STATUSES);
export const taskActionSchema = z.enum(TASK_ACTIONS);

export const workspaceParamsSchema = z.object({ workspaceId: idSchema });
export const taskParamsSchema = z.object({ workspaceId: idSchema, taskId: idSchema });
export const memberParamsSchema = z.object({ workspaceId: idSchema, memberId: idSchema });
export const teamParamsSchema = z.object({ workspaceId: idSchema, teamId: idSchema });
export const inviteParamsSchema = z.object({ workspaceId: idSchema, inviteId: idSchema });

// Workspaces

/** GET /v1/team/workspaces: the signed-in person's workspaces (none for a Family-only account). */
export const myWorkspacesSchema = z.object({
  workspaces: z.array(
    z.object({ id: idSchema, name: z.string(), role: workspaceRoleSchema, memberId: idSchema }),
  ),
});
export type MyWorkspaces = z.infer<typeof myWorkspacesSchema>;

export const createWorkspaceBodySchema = z.strictObject({
  name: nameSchema,
  timeZone: timeZoneSchema,
});
export type CreateWorkspaceBody = z.infer<typeof createWorkspaceBodySchema>;

export const updateWorkspaceBodySchema = z
  .strictObject({ name: nameSchema, timeZone: timeZoneSchema, timeTracking: z.boolean() })
  .partial();
export type UpdateWorkspaceBody = z.infer<typeof updateWorkspaceBodySchema>;

export const teamPlanSchema = z.object({
  tier: z.enum(TEAM_PLAN_TIERS),
  reason: z.enum(["TRIAL", "SUBSCRIPTION"]).nullable(),
  endsAt: isoDateTimeSchema.nullable(),
  trialUsed: z.boolean(),
  features: z.record(z.enum(TEAM_PRO_FEATURES), z.boolean()),
  limits: z.object({
    maxMembers: z.int().nullable(),
    maxTeams: z.int().nullable(),
    historyDays: z.int().nullable(),
  }),
});
export type TeamPlanDto = z.infer<typeof teamPlanSchema>;

export const workspaceMemberSchema = z.object({
  id: idSchema,
  userId: idSchema,
  displayName: z.string(),
  avatarColor: z.string(),
  /** Shown to everyone in the workspace (it's a workplace directory). */
  email: z.string().nullable(),
  role: workspaceRoleSchema,
  weeklyCapacityMinutes: z.int(),
  joinedAt: isoDateTimeSchema,
});
export type WorkspaceMember = z.infer<typeof workspaceMemberSchema>;

export const teamSchema = z.object({
  id: idSchema,
  name: z.string(),
  memberIds: z.array(idSchema),
  sprintsEnabled: z.boolean(),
});
export type Team = z.infer<typeof teamSchema>;

export const workspaceSchema = z.object({
  id: idSchema,
  name: z.string(),
  timeZone: z.string(),
  timeTracking: z.boolean(),
  plan: teamPlanSchema,
  createdAt: isoDateTimeSchema,
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const workspaceDetailSchema = z.object({
  workspace: workspaceSchema,
  me: z.object({ memberId: idSchema, role: workspaceRoleSchema }),
  members: z.array(workspaceMemberSchema),
  teams: z.array(teamSchema),
});
export type WorkspaceDetail = z.infer<typeof workspaceDetailSchema>;

export const updateMemberBodySchema = z
  .strictObject({
    role: workspaceRoleSchema,
    weeklyCapacityMinutes: z.int().min(0).max(MAX_WEEKLY_CAPACITY_MINUTES),
  })
  .partial();
export type UpdateMemberBody = z.infer<typeof updateMemberBodySchema>;

export const createTeamBodySchema = z.strictObject({
  name: nameSchema,
  memberIds: z.array(idSchema).max(500).optional(),
});
export type CreateTeamBody = z.infer<typeof createTeamBodySchema>;

export const updateTeamBodySchema = z
  .strictObject({ name: nameSchema, memberIds: z.array(idSchema).max(500) })
  .partial();
export type UpdateTeamBody = z.infer<typeof updateTeamBodySchema>;

// Invites

export const createWorkspaceInviteBodySchema = z.strictObject({
  email: emailSchema,
  role: workspaceRoleSchema.default("MEMBER"),
});
export type CreateWorkspaceInviteBody = z.input<typeof createWorkspaceInviteBodySchema>;

export const workspaceInviteSchema = z.object({
  id: idSchema,
  email: z.string(),
  role: workspaceRoleSchema,
  expiresAt: isoDateTimeSchema,
  createdAt: isoDateTimeSchema,
});
export type WorkspaceInvite = z.infer<typeof workspaceInviteSchema>;

export const createWorkspaceInviteResponseSchema = z.object({
  invite: workspaceInviteSchema,
  /** The join link, to share another way when email is off or slow. Shown once. */
  url: z.string(),
  emailed: z.boolean(),
});
export type CreateWorkspaceInviteResponse = z.infer<typeof createWorkspaceInviteResponseSchema>;

export const workspaceInviteListSchema = z.object({ invites: z.array(workspaceInviteSchema) });
export type WorkspaceInviteList = z.infer<typeof workspaceInviteListSchema>;

export const inviteTokenBodySchema = z.strictObject({ token: z.string().min(20).max(200) });
export type InviteTokenBody = z.infer<typeof inviteTokenBodySchema>;

export const invitePreviewSchema = z.object({
  workspaceName: z.string(),
  inviterName: z.string(),
  email: z.string(),
  role: workspaceRoleSchema,
});
export type InvitePreview = z.infer<typeof invitePreviewSchema>;

export const acceptInviteResponseSchema = z.object({ workspaceId: idSchema, memberId: idSchema });
export type AcceptWorkspaceInviteResponse = z.infer<typeof acceptInviteResponseSchema>;

// Tasks

export const checklistItemSchema = z.object({
  text: z.string().trim().min(1).max(200),
  done: z.boolean(),
});
export type ChecklistItem = z.infer<typeof checklistItemSchema>;

export const taskSchema = z.object({
  id: idSchema,
  /** Short number within the workspace ("#42"). */
  number: z.int(),
  teamId: idSchema,
  title: z.string(),
  description: z.string(),
  status: taskStatusSchema,
  dueAt: isoDateTimeSchema.nullable(),
  overdue: z.boolean(),
  assigneeIds: z.array(idSchema),
  reviewerId: idSchema.nullable(),
  createdById: idSchema,
  estimateMinutes: z.int().nullable(),
  /** Total time logged, or null when the workspace has time tracking off. */
  loggedMinutes: z.int().nullable(),
  checklist: z.array(checklistItemSchema),
  commentCount: z.int(),
  /** For concurrent edits: send it back with an action. */
  version: z.int(),
  availableActions: z.array(taskActionSchema),
  createdAt: isoDateTimeSchema,
  completedAt: isoDateTimeSchema.nullable(),
});
export type Task = z.infer<typeof taskSchema>;

const checklistInputSchema = z.array(checklistItemSchema).max(MAX_CHECKLIST_ITEMS);

export const createTaskBodySchema = z.strictObject({
  teamId: idSchema,
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
  description: z.string().max(MAX_DESCRIPTION_LENGTH).optional(),
  dueAt: isoDateTimeSchema.nullable().optional(),
  assigneeIds: z.array(idSchema).max(20).optional(),
  reviewerId: idSchema.nullable().optional(),
  estimateMinutes: z.int().min(1).max(MAX_ESTIMATE_MINUTES).nullable().optional(),
  checklist: checklistInputSchema.optional(),
});
export type CreateTaskBody = z.infer<typeof createTaskBodySchema>;

export const updateTaskBodySchema = z
  .strictObject({
    teamId: idSchema,
    title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
    description: z.string().max(MAX_DESCRIPTION_LENGTH),
    dueAt: isoDateTimeSchema.nullable(),
    assigneeIds: z.array(idSchema).max(20),
    reviewerId: idSchema.nullable(),
    estimateMinutes: z.int().min(1).max(MAX_ESTIMATE_MINUTES).nullable(),
    checklist: checklistInputSchema,
  })
  .partial();
export type UpdateTaskBody = z.infer<typeof updateTaskBodySchema>;

export const taskActionBodySchema = z.strictObject({
  action: taskActionSchema,
  /** Required when sending work back. */
  note: z.string().trim().max(MAX_COMMENT_LENGTH).optional(),
  /** The task's version as the caller saw it; a stale one gets 409. */
  expectedVersion: z.int().optional(),
});
export type TaskActionBody = z.infer<typeof taskActionBodySchema>;

export const listTasksQuerySchema = z.object({
  teamId: idSchema.optional(),
  /** "me" for the caller's own tasks, or a member id. */
  assignee: z.union([z.literal("me"), idSchema]).optional(),
  /** Include done and canceled tasks (within the plan's history). */
  includeClosed: z.enum(["true", "false"]).optional(),
});
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const taskListSchema = z.object({ tasks: z.array(taskSchema) });
export type TaskList = z.infer<typeof taskListSchema>;

export const taskCommentSchema = z.object({
  id: idSchema,
  authorId: idSchema,
  body: z.string(),
  createdAt: isoDateTimeSchema,
});
export type TaskComment = z.infer<typeof taskCommentSchema>;

export const createCommentBodySchema = z.strictObject({
  body: z.string().trim().min(1).max(MAX_COMMENT_LENGTH),
});
export type CreateCommentBody = z.infer<typeof createCommentBodySchema>;

export const taskEventSchema = z.object({
  id: idSchema,
  actorId: idSchema.nullable(),
  action: z.string(),
  fromStatus: taskStatusSchema.nullable(),
  toStatus: taskStatusSchema.nullable(),
  note: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type TaskEvent = z.infer<typeof taskEventSchema>;

export const timeEntrySchema = z.object({
  id: idSchema,
  memberId: idSchema,
  minutes: z.int(),
  note: z.string().nullable(),
  loggedOn: dateSchema,
  createdAt: isoDateTimeSchema,
});
export type TimeEntry = z.infer<typeof timeEntrySchema>;

export const taskDetailSchema = z.object({
  task: taskSchema,
  comments: z.array(taskCommentSchema),
  events: z.array(taskEventSchema),
  /** Empty when time tracking is off. Each person's entries are only theirs and the task's total. */
  timeEntries: z.array(timeEntrySchema),
});
export type TaskDetail = z.infer<typeof taskDetailSchema>;

export const createTimeEntryBodySchema = z.strictObject({
  minutes: z.int().min(1).max(MAX_TIME_ENTRY_MINUTES),
  note: z.string().trim().max(500).optional(),
  /** The day the work happened (workspace time zone); today if left out. */
  loggedOn: dateSchema.optional(),
});
export type CreateTimeEntryBody = z.infer<typeof createTimeEntryBodySchema>;

/** GET /v1/team/workspaces/:id/today: the home screen. */
export const todaySchema = z.object({
  overdue: z.array(taskSchema),
  dueToday: z.array(taskSchema),
  upcoming: z.array(taskSchema),
  /** Tasks waiting for the caller's review. */
  toReview: z.array(taskSchema),
  /** Unassigned open tasks in the caller's teams. */
  upForGrabs: z.array(taskSchema),
});
export type Today = z.infer<typeof todaySchema>;
