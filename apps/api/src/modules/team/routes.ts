/**
 * Trevana Team's HTTP routes, all under /v1/team. Same conventions as
 * Family's: schemas from @trevana/team-contracts, signed-in routes behind the
 * authenticate hook, and logic in the services.
 */
import { errorResponseSchema } from "@trevana/contracts";
import {
  acceptInviteResponseSchema,
  backlogSchema,
  createSprintBodySchema,
  createTimeOffBodySchema,
  moveInBacklogBodySchema,
  sprintDetailSchema,
  sprintListSchema,
  sprintParamsSchema,
  sprintSchema,
  sprintTasksBodySchema,
  timeOffListSchema,
  timeOffParamsSchema,
  timeOffSchema,
  updateSprintBodySchema,
  workloadQuerySchema,
  workloadSchema,
  createCommentBodySchema,
  createTaskBodySchema,
  createTeamBodySchema,
  createTimeEntryBodySchema,
  createWorkspaceBodySchema,
  createWorkspaceInviteBodySchema,
  createWorkspaceInviteResponseSchema,
  inviteParamsSchema,
  invitePreviewSchema,
  inviteTokenBodySchema,
  listTasksQuerySchema,
  memberParamsSchema,
  myWorkspacesSchema,
  taskActionBodySchema,
  taskCommentSchema,
  taskDetailSchema,
  taskListSchema,
  taskParamsSchema,
  taskSchema,
  teamParamsSchema,
  teamSchema,
  timeEntrySchema,
  todaySchema,
  updateMemberBodySchema,
  updateTaskBodySchema,
  updateTeamBodySchema,
  updateWorkspaceBodySchema,
  workspaceDetailSchema,
  workspaceInviteListSchema,
  workspaceMemberSchema,
  workspaceParamsSchema,
} from "@trevana/team-contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import * as invites from "./invites.js";
import * as sprints from "./sprints.js";
import * as tasks from "./tasks.js";
import * as workload from "./workload.js";
import * as workspaces from "./workspaces.js";

const ws = "/workspaces/:workspaceId";

export const teamRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  // Workspaces

  app.get("/workspaces", { schema: { response: { 200: myWorkspacesSchema } } }, async (request) =>
    workspaces.listMyWorkspaces(deps, request.userId),
  );

  app.post(
    "/workspaces",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 hour" } },
      schema: { body: createWorkspaceBodySchema, response: { 201: workspaceDetailSchema } },
    },
    async (request, reply) =>
      reply.status(201).send(await workspaces.createWorkspace(deps, request.userId, request.body)),
  );

  app.get(
    ws,
    { schema: { params: workspaceParamsSchema, response: { 200: workspaceDetailSchema } } },
    async (request) => workspaces.getWorkspace(deps, request.userId, request.params.workspaceId),
  );

  app.patch(
    ws,
    {
      schema: {
        params: workspaceParamsSchema,
        body: updateWorkspaceBodySchema,
        response: { 200: workspaceDetailSchema },
      },
    },
    async (request) =>
      workspaces.updateWorkspace(deps, request.userId, request.params.workspaceId, request.body),
  );

  app.patch(
    `${ws}/members/:memberId`,
    {
      schema: {
        params: memberParamsSchema,
        body: updateMemberBodySchema,
        response: { 200: workspaceMemberSchema },
      },
    },
    async (request) =>
      workspaces.updateMember(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.memberId,
        request.body,
      ),
  );

  app.delete(
    `${ws}/members/:memberId`,
    { schema: { params: memberParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await workspaces.removeMember(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.memberId,
      );
      return reply.status(204).send(null);
    },
  );

  // Teams

  app.post(
    `${ws}/teams`,
    {
      schema: {
        params: workspaceParamsSchema,
        body: createTeamBodySchema,
        response: { 201: teamSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await workspaces.createTeam(
            deps,
            request.userId,
            request.params.workspaceId,
            request.body,
          ),
        ),
  );

  app.patch(
    `${ws}/teams/:teamId`,
    {
      schema: {
        params: teamParamsSchema,
        body: updateTeamBodySchema,
        response: { 200: teamSchema },
      },
    },
    async (request) =>
      workspaces.updateTeam(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.teamId,
        request.body,
      ),
  );

  // Sprints (a team's Sprints layer, Pro)

  const team = `${ws}/teams/:teamId`;
  const sprint = `${team}/sprints/:sprintId`;
  const conflictOrPro = { 403: errorResponseSchema, 409: errorResponseSchema };

  app.get(
    `${team}/sprints`,
    { schema: { params: teamParamsSchema, response: { 200: sprintListSchema, ...conflictOrPro } } },
    async (request) =>
      sprints.listSprints(deps, request.userId, request.params.workspaceId, request.params.teamId),
  );

  app.post(
    `${team}/sprints`,
    {
      schema: {
        params: teamParamsSchema,
        body: createSprintBodySchema,
        response: { 201: sprintSchema, ...conflictOrPro },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await sprints.createSprint(
            deps,
            request.userId,
            request.params.workspaceId,
            request.params.teamId,
            request.body,
          ),
        ),
  );

  app.get(
    sprint,
    {
      schema: {
        params: sprintParamsSchema,
        response: { 200: sprintDetailSchema, ...conflictOrPro },
      },
    },
    async (request) =>
      sprints.getSprint(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.teamId,
        request.params.sprintId,
      ),
  );

  app.patch(
    sprint,
    {
      schema: {
        params: sprintParamsSchema,
        body: updateSprintBodySchema,
        response: { 200: sprintSchema, ...conflictOrPro },
      },
    },
    async (request) =>
      sprints.updateSprint(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.teamId,
        request.params.sprintId,
        request.body,
      ),
  );

  app.post(
    `${sprint}/tasks`,
    {
      schema: {
        params: sprintParamsSchema,
        body: sprintTasksBodySchema,
        response: { 200: sprintDetailSchema, ...conflictOrPro },
      },
    },
    async (request) =>
      sprints.setSprintTasks(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.teamId,
        request.params.sprintId,
        request.body,
      ),
  );

  for (const step of ["start", "finish"] as const) {
    app.post(
      `${sprint}/${step}`,
      {
        schema: {
          params: sprintParamsSchema,
          response: { 200: sprintDetailSchema, ...conflictOrPro },
        },
      },
      async (request) =>
        (step === "start" ? sprints.startSprint : sprints.finishSprint)(
          deps,
          request.userId,
          request.params.workspaceId,
          request.params.teamId,
          request.params.sprintId,
        ),
    );
  }

  app.get(
    `${team}/backlog`,
    { schema: { params: teamParamsSchema, response: { 200: backlogSchema, ...conflictOrPro } } },
    async (request) =>
      sprints.backlog(deps, request.userId, request.params.workspaceId, request.params.teamId),
  );

  app.post(
    `${team}/backlog/move`,
    {
      schema: {
        params: teamParamsSchema,
        body: moveInBacklogBodySchema,
        response: { 200: backlogSchema, ...conflictOrPro },
      },
    },
    async (request) =>
      sprints.moveInBacklog(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.teamId,
        request.body,
      ),
  );

  // Workload and time off (Pro)

  app.get(
    `${ws}/workload`,
    {
      schema: {
        params: workspaceParamsSchema,
        querystring: workloadQuerySchema,
        response: { 200: workloadSchema, 403: errorResponseSchema },
      },
    },
    async (request) =>
      workload.workload(deps, request.userId, request.params.workspaceId, request.query),
  );

  app.get(
    `${ws}/time-off`,
    {
      schema: {
        params: workspaceParamsSchema,
        response: { 200: timeOffListSchema, 403: errorResponseSchema },
      },
    },
    async (request) => workload.listTimeOff(deps, request.userId, request.params.workspaceId),
  );

  app.post(
    `${ws}/time-off`,
    {
      schema: {
        params: workspaceParamsSchema,
        body: createTimeOffBodySchema,
        response: { 201: timeOffSchema, 403: errorResponseSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await workload.addTimeOff(deps, request.userId, request.params.workspaceId, request.body),
        ),
  );

  app.delete(
    `${ws}/time-off/:timeOffId`,
    { schema: { params: timeOffParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await workload.removeTimeOff(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.timeOffId,
      );
      return reply.status(204).send(null);
    },
  );

  // Invites

  app.post(
    `${ws}/invites`,
    {
      config: { rateLimit: { max: 30, timeWindow: "1 hour" } },
      schema: {
        params: workspaceParamsSchema,
        body: createWorkspaceInviteBodySchema,
        response: { 201: createWorkspaceInviteResponseSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await invites.createInvite(
            deps,
            request.userId,
            request.params.workspaceId,
            request.body,
          ),
        ),
  );

  app.get(
    `${ws}/invites`,
    { schema: { params: workspaceParamsSchema, response: { 200: workspaceInviteListSchema } } },
    async (request) => invites.listInvites(deps, request.userId, request.params.workspaceId),
  );

  app.delete(
    `${ws}/invites/:inviteId`,
    { schema: { params: inviteParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await invites.revokeInvite(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.inviteId,
      );
      return reply.status(204).send(null);
    },
  );

  app.post(
    "/invites/accept",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: inviteTokenBodySchema, response: { 200: acceptInviteResponseSchema } },
    },
    async (request) => invites.acceptInvite(deps, request.userId, request.body.token),
  );

  // Tasks

  app.get(
    `${ws}/today`,
    { schema: { params: workspaceParamsSchema, response: { 200: todaySchema } } },
    async (request) => tasks.today(deps, request.userId, request.params.workspaceId),
  );

  app.get(
    `${ws}/tasks`,
    {
      schema: {
        params: workspaceParamsSchema,
        querystring: listTasksQuerySchema,
        response: { 200: taskListSchema },
      },
    },
    async (request) =>
      tasks.listTasks(deps, request.userId, request.params.workspaceId, request.query),
  );

  app.post(
    `${ws}/tasks`,
    {
      schema: {
        params: workspaceParamsSchema,
        body: createTaskBodySchema,
        response: { 201: taskSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await tasks.createTask(deps, request.userId, request.params.workspaceId, request.body),
        ),
  );

  app.get(
    `${ws}/tasks/:taskId`,
    { schema: { params: taskParamsSchema, response: { 200: taskDetailSchema } } },
    async (request) =>
      tasks.getTask(deps, request.userId, request.params.workspaceId, request.params.taskId),
  );

  app.patch(
    `${ws}/tasks/:taskId`,
    {
      schema: {
        params: taskParamsSchema,
        body: updateTaskBodySchema,
        response: { 200: taskDetailSchema },
      },
    },
    async (request) =>
      tasks.updateTask(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.taskId,
        request.body,
      ),
  );

  app.post(
    `${ws}/tasks/:taskId/actions`,
    {
      schema: {
        params: taskParamsSchema,
        body: taskActionBodySchema,
        response: { 200: taskDetailSchema, 403: errorResponseSchema, 409: errorResponseSchema },
      },
    },
    async (request) =>
      tasks.actOnTask(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.taskId,
        request.body,
      ),
  );

  app.post(
    `${ws}/tasks/:taskId/comments`,
    {
      schema: {
        params: taskParamsSchema,
        body: createCommentBodySchema,
        response: { 201: taskCommentSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await tasks.addComment(
            deps,
            request.userId,
            request.params.workspaceId,
            request.params.taskId,
            request.body,
          ),
        ),
  );

  app.post(
    `${ws}/tasks/:taskId/time`,
    {
      schema: {
        params: taskParamsSchema,
        body: createTimeEntryBodySchema,
        response: { 201: timeEntrySchema, 409: errorResponseSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await tasks.addTimeEntry(
            deps,
            request.userId,
            request.params.workspaceId,
            request.params.taskId,
            request.body,
          ),
        ),
  );

  app.delete(
    `${ws}/tasks/:taskId/time/:entryId`,
    {
      schema: {
        params: taskParamsSchema.extend({ entryId: z.uuid() }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await tasks.deleteTimeEntry(
        deps,
        request.userId,
        request.params.workspaceId,
        request.params.taskId,
        request.params.entryId,
      );
      return reply.status(204).send(null);
    },
  );
};

/** The join page reads an invitation before the person signs in. */
export const teamPublicRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.post(
    "/invites/preview",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: { body: inviteTokenBodySchema, response: { 200: invitePreviewSchema } },
    },
    async (request) => invites.previewInvite(deps, request.body.token),
  );
};
