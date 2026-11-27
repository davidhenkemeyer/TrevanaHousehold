import {
  confirmPhoneBodySchema,
  errorResponseSchema,
  startPhoneBodySchema,
  textsStatusSchema,
} from "@trevana/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { forbidden } from "../../errors.js";
import { validTwilioSignature } from "../../lib/sms/twilio.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import * as texts from "./service.js";

/** The signed-in person's own number. */
export const textRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  app.get("/me/texts", { schema: { response: { 200: textsStatusSchema } } }, async (request) =>
    texts.textsStatus(deps, request.userId),
  );

  app.post(
    "/me/phone",
    {
      // Each call texts someone: keep it slow, on top of the per-day limits.
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
      schema: {
        body: startPhoneBodySchema,
        response: { 202: z.null(), 400: errorResponseSchema, 429: errorResponseSchema },
      },
    },
    async (request, reply) => {
      await texts.startPhone(deps, request.userId, request.body);
      return reply.status(202).send(null);
    },
  );

  app.post(
    "/me/phone/verify",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        body: confirmPhoneBodySchema,
        response: { 200: textsStatusSchema, 400: errorResponseSchema },
      },
    },
    async (request) => texts.confirmPhone(deps, request.userId, request.body.code),
  );

  app.delete("/me/phone", { schema: { response: { 204: z.null() } } }, async (request, reply) => {
    await texts.removePhone(deps, request.userId);
    return reply.status(204).send(null);
  });
};

/**
 * Twilio's webhook for replies (Messaging → "A message comes in"), at
 * https://api.trevana.app/v1/sms/twilio. Checked against Twilio's signature;
 * answered with empty TwiML (Twilio's Advanced Opt-Out sends the replies).
 */
export const textWebhookRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => done(null, Object.fromEntries(new URLSearchParams(body as string))),
  );
  app.post(
    "/sms/twilio",
    { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const twilio = deps.config.sms;
      const params = (request.body ?? {}) as Record<string, string>;
      const signature = request.headers["x-twilio-signature"];
      const url = `${deps.config.apiUrl}/v1/sms/twilio`;
      if (
        !twilio ||
        !validTwilioSignature(
          twilio.authToken,
          url,
          params,
          typeof signature === "string" ? signature : undefined,
        )
      ) {
        throw forbidden("BAD_SIGNATURE", "Not a request from Twilio.");
      }
      if (typeof params.From === "string" && typeof params.Body === "string") {
        await texts.handleReply(deps, params.From, params.Body);
      }
      return reply.type("text/xml").send('<?xml version="1.0" encoding="UTF-8"?><Response/>');
    },
  );
};
