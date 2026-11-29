import {
  authResponseSchema,
  claimLoginBodySchema,
  memberParamsSchema,
  pairBodySchema,
  pairingCodeResponseSchema,
} from "@trevana/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import type { Deps } from "../../deps.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import { deliverTokens } from "../../plugins/webSession.js";
import * as pairing from "./service.js";

/** Parent side: issue a code for a kid's phone. */
export const pairingRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  app.post(
    "/families/:familyId/members/:membershipId/pairing-code",
    { schema: { params: memberParamsSchema, response: { 201: pairingCodeResponseSchema } } },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await pairing.createPairingCode(
            deps,
            request.userId,
            request.params.familyId,
            request.params.membershipId,
          ),
        ),
  );

  // A one-time code a kid uses to give their profile its own email and password.
  app.post(
    "/families/:familyId/members/:membershipId/login-code",
    { schema: { params: memberParamsSchema, response: { 201: pairingCodeResponseSchema } } },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await pairing.createLoginCode(
            deps,
            request.userId,
            request.params.familyId,
            request.params.membershipId,
          ),
        ),
  );
};

/** Kid's phone side: public, since the phone isn't signed in yet. Rate-limited against guessing. */
export const pairingPublicRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.post(
    "/auth/pair",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: pairBodySchema, response: { 200: authResponseSchema } },
    },
    async (request, reply) => {
      const result = await pairing.pair(deps, request.body.code);
      return { ...result, tokens: deliverTokens(request, reply, deps.config, result.tokens) };
    },
  );

  // The kid's side of a login code: their new email and password; signs them in.
  app.post(
    "/auth/claim",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: claimLoginBodySchema, response: { 200: authResponseSchema } },
    },
    async (request, reply) => {
      const result = await pairing.claimLogin(deps, request.body);
      return { ...result, tokens: deliverTokens(request, reply, deps.config, result.tokens) };
    },
  );
};
