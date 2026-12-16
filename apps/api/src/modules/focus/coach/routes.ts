/**
 * The coach's routes, under /v1/focus/coach (registered by the Focus routes,
 * so they share its authenticate hook). Everything is the caller's own.
 */
import {
  coachMessageBodySchema,
  coachThreadParamsSchema,
  coachThreadSchema,
  factParamsSchema,
  goalSchema,
  profileFactsSchema,
  startCoachThreadBodySchema,
  startProposedGoalBodySchema,
} from "@trevana/focus-contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Deps } from "../../../deps.js";
import * as coach from "./service.js";

/** Each turn costs a model call: a burst limit on top of the daily fair-use count. */
const TURN_LIMIT = { rateLimit: { max: 10, timeWindow: "1 minute" } };

export const coachRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.post(
    "/threads",
    {
      config: TURN_LIMIT,
      schema: { body: startCoachThreadBodySchema, response: { 201: coachThreadSchema } },
    },
    async (request, reply) =>
      reply.status(201).send(await coach.startThread(deps, request.userId, request.body)),
  );

  app.get(
    "/threads/:threadId",
    { schema: { params: coachThreadParamsSchema, response: { 200: coachThreadSchema } } },
    async (request) => coach.getThread(deps, request.userId, request.params.threadId),
  );

  app.post(
    "/threads/:threadId/messages",
    {
      config: TURN_LIMIT,
      schema: {
        params: coachThreadParamsSchema,
        body: coachMessageBodySchema,
        response: { 200: coachThreadSchema },
      },
    },
    async (request) =>
      coach.sendMessage(deps, request.userId, request.params.threadId, request.body.message),
  );

  app.post(
    "/threads/:threadId/retry",
    {
      config: TURN_LIMIT,
      schema: { params: coachThreadParamsSchema, response: { 200: coachThreadSchema } },
    },
    async (request) => coach.retryTurn(deps, request.userId, request.params.threadId),
  );

  app.post(
    "/threads/:threadId/start",
    {
      schema: {
        params: coachThreadParamsSchema,
        body: startProposedGoalBodySchema,
        response: { 201: goalSchema },
      },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await coach.startProposedGoal(
            deps,
            request.userId,
            request.params.threadId,
            request.body,
          ),
        ),
  );

  app.get("/facts", { schema: { response: { 200: profileFactsSchema } } }, async (request) =>
    coach.listFacts(deps, request.userId),
  );

  app.delete(
    "/facts/:factId",
    { schema: { params: factParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await coach.deleteFact(deps, request.userId, request.params.factId);
      return reply.status(204).send(null);
    },
  );
};
