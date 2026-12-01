import {
  errorResponseSchema,
  sendFeedbackBodySchema,
  sendFeedbackResponseSchema,
} from "@trevana/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import type { Deps } from "../../deps.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import * as feedback from "./service.js";

/** POST /v1/feedback: Me > Send feedback (signed in; the demo is read-only). */
export const feedbackRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  app.post(
    "/feedback",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        body: sendFeedbackBodySchema,
        response: {
          200: sendFeedbackResponseSchema,
          403: errorResponseSchema,
          429: errorResponseSchema,
        },
      },
    },
    async (request) =>
      feedback.sendFeedback(deps, request.userId, request.body, request.headers["user-agent"]),
  );
};
