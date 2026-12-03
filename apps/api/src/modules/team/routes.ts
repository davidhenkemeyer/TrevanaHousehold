/**
 * Trevana Team's HTTP routes, all under /v1/team. Same conventions as
 * Family's: schemas from @trevana/team-contracts, signed-in routes behind the
 * authenticate hook, and logic in the services.
 */
import { errorResponseSchema } from "@trevana/contracts";
import {
  acceptInviteResponseSchema,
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
import * as tasks from "./tasks.js";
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
