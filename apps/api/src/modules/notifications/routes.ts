import {
  errorResponseSchema,
  familyParamsSchema,
  inboxQuerySchema,
  inboxSchema,
  markReadBodySchema,
  ntfyStatusSchema,
  notificationSettingsSchema,
  pushPublicKeySchema,
  pushSubscriptionBodySchema,
  removePushSubscriptionBodySchema,
  updateNotificationSettingsBodySchema,
} from "@trevana/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import * as ntfy from "./ntfy.js";
import * as notifications from "./service.js";

export const notificationRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  app.get(
    "/families/:familyId/notifications",
    {
      schema: {
        params: familyParamsSchema,
        querystring: inboxQuerySchema,
        response: { 200: inboxSchema },
      },
    },
    async (request) =>
      notifications.getInbox(deps, request.userId, request.params.familyId, request.query),
  );

  app.post(
    "/families/:familyId/notifications/read",
    {
      schema: { params: familyParamsSchema, body: markReadBodySchema, response: { 204: z.null() } },
    },
    async (request, reply) => {
      await notifications.markRead(deps, request.userId, request.params.familyId, request.body);
      return reply.status(204).send(null);
    },
  );

  app.get(
    "/families/:familyId/notification-settings",
    { schema: { params: familyParamsSchema, response: { 200: notificationSettingsSchema } } },
    async (request) => notifications.getSettings(deps, request.userId, request.params.familyId),
  );

  app.patch(
    "/families/:familyId/notification-settings",
    {
      schema: {
        params: familyParamsSchema,
        body: updateNotificationSettingsBodySchema,
        response: { 200: notificationSettingsSchema },
      },
    },
    async (request) =>
      notifications.updateSettings(deps, request.userId, request.params.familyId, request.body),
  );

  // This browser's push subscription (browser notifications).
  app.post(
    "/me/push-subscriptions",
    { schema: { body: pushSubscriptionBodySchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await notifications.savePushSubscription(deps, request.userId, request.body);
      return reply.status(204).send(null);
    },
  );

  app.delete(
    "/me/push-subscriptions",
    { schema: { body: removePushSubscriptionBodySchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await notifications.removePushSubscription(deps, request.userId, request.body.endpoint);
      return reply.status(204).send(null);
    },
  );

  // Notifications in the ntfy app (the person's own topic).
  app.get("/me/ntfy", { schema: { response: { 200: ntfyStatusSchema } } }, async (request) =>
    ntfy.ntfyStatus(deps, request.userId),
  );
  app.post("/me/ntfy", { schema: { response: { 200: ntfyStatusSchema } } }, async (request) =>
    ntfy.setUpNtfy(deps, request.userId),
  );
  app.delete("/me/ntfy", { schema: { response: { 204: z.null() } } }, async (request, reply) => {
    await ntfy.removeNtfy(deps, request.userId);
    return reply.status(204).send(null);
  });
  app.post(
    "/me/ntfy/test",
    {
      config: { rateLimit: { max: 3, timeWindow: "1 minute" } },
      schema: { response: { 204: z.null() } },
    },
    async (request, reply) => {
      await ntfy.testNtfy(deps, request.userId);
      return reply.status(204).send(null);
    },
  );
};

/** No sign-in: the push key browsers subscribe with, and unsubscribing from emails. */
export const notificationPublicRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (
  app,
  { deps },
) => {
  app.get("/push/public-key", { schema: { response: { 200: pushPublicKeySchema } } }, async () => ({
    publicKey: deps.push.publicKey,
  }));

  // Mail apps' one-click unsubscribe (RFC 8058) POSTs a form body; the web
  // app's /unsubscribe page posts JSON. Either way the token is in the query.
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => done(null, body),
  );
  app.post(
    "/email/unsubscribe",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        querystring: z.object({ token: z.string().min(10).max(300) }),
        response: {
          200: z.object({ status: z.literal("unsubscribed") }),
          400: errorResponseSchema,
        },
      },
    },
    async (request) => {
      await notifications.unsubscribeEmail(deps, request.query.token);
      return { status: "unsubscribed" as const };
    },
  );
};
