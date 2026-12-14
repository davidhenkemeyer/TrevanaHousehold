/**
 * Trevana Focus's HTTP routes, all under /v1/focus. Same conventions as the
 * other apps: schemas from @trevana/focus-contracts, every route behind the
 * authenticate hook, and logic in the services. Everything is the caller's
 * own: there are no shared goals.
 */
import {
  checkInBodySchema,
  checkInResponseSchema,
  createEntryBodySchema,
  createGoalBodySchema,
  createPlanItemBodySchema,
  entryParamsSchema,
  focusProfileResponseSchema,
  goalActionBodySchema,
  goalDetailSchema,
  goalEntrySchema,
  goalListSchema,
  goalParamsSchema,
  goalSchema,
  goalTemplatesSchema,
  planItemParamsSchema,
  planItemSchema,
  todayQuerySchema,
  todaySchema,
  updateFocusProfileBodySchema,
  updateGoalBodySchema,
  updatePlanItemBodySchema,
} from "@trevana/focus-contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import * as goals from "./goals.js";
import * as profile from "./profile.js";
import * as today from "./today.js";

export const focusRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  // Profile (created on first use, which needs the 18+ confirmation)

  app.get(
    "/profile",
    { schema: { response: { 200: focusProfileResponseSchema } } },
    async (request) => profile.getProfile(deps, request.userId),
  );

  app.patch(
    "/profile",
    {
      schema: { body: updateFocusProfileBodySchema, response: { 200: focusProfileResponseSchema } },
    },
    async (request) => profile.updateProfile(deps, request.userId, request.body),
  );

  app.get("/templates", { schema: { response: { 200: goalTemplatesSchema } } }, async (request) =>
    goals.listTemplates(deps, request.userId),
  );

  // Goals

  app.get("/goals", { schema: { response: { 200: goalListSchema } } }, async (request) =>
    goals.listGoals(deps, request.userId),
  );

  app.post(
    "/goals",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 hour" } },
      schema: { body: createGoalBodySchema, response: { 201: goalSchema } },
    },
    async (request, reply) =>
      reply.status(201).send(await goals.createGoal(deps, request.userId, request.body)),
  );

  app.get(
    "/goals/:goalId",
    { schema: { params: goalParamsSchema, response: { 200: goalDetailSchema } } },
    async (request) => goals.getGoal(deps, request.userId, request.params.goalId),
  );

  app.patch(
    "/goals/:goalId",
    {
      schema: {
        params: goalParamsSchema,
        body: updateGoalBodySchema,
        response: { 200: goalSchema },
      },
    },
    async (request) => goals.updateGoal(deps, request.userId, request.params.goalId, request.body),
  );

  app.post(
    "/goals/:goalId/actions",
    {
      schema: {
        params: goalParamsSchema,
        body: goalActionBodySchema,
        response: { 200: goalSchema },
      },
    },
    async (request) => goals.goalAction(deps, request.userId, request.params.goalId, request.body),
  );

  // Plan items (steps)

  app.post(
    "/goals/:goalId/plan-items",
    {
      schema: {
        params: goalParamsSchema,
        body: createPlanItemBodySchema,
        response: { 201: planItemSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await goals.createPlanItem(deps, request.userId, request.params.goalId, request.body),
        ),
  );

  app.patch(
    "/plan-items/:planItemId",
    {
      schema: {
        params: planItemParamsSchema,
        body: updatePlanItemBodySchema,
        response: { 200: planItemSchema },
      },
    },
    async (request) =>
      goals.updatePlanItem(deps, request.userId, request.params.planItemId, request.body),
  );

  app.delete(
    "/plan-items/:planItemId",
    { schema: { params: planItemParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await goals.deletePlanItem(deps, request.userId, request.params.planItemId);
      return reply.status(204).send(null);
    },
  );

  // The log

  app.post(
    "/goals/:goalId/entries",
    {
      schema: {
        params: goalParamsSchema,
        body: createEntryBodySchema,
        response: { 201: goalEntrySchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await goals.createEntry(deps, request.userId, request.params.goalId, request.body)),
  );

  app.delete(
    "/entries/:entryId",
    { schema: { params: entryParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await goals.deleteEntry(deps, request.userId, request.params.entryId);
      return reply.status(204).send(null);
    },
  );

  // Today and check-offs

  app.get(
    "/today",
    { schema: { querystring: todayQuerySchema, response: { 200: todaySchema } } },
    async (request) => today.getToday(deps, request.userId, request.query.date),
  );

  app.post(
    "/check-ins",
    { schema: { body: checkInBodySchema, response: { 200: checkInResponseSchema } } },
    async (request) => today.checkIn(deps, request.userId, request.body),
  );

  app.delete(
    "/check-ins",
    { schema: { body: checkInBodySchema, response: { 200: checkInResponseSchema } } },
    async (request) => today.uncheck(deps, request.userId, request.body),
  );
};
