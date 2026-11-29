import {
  billingPricesSchema,
  checkoutBodySchema,
  errorResponseSchema,
  familyParamsSchema,
  planSchema,
  redeemGiftBodySchema,
  redirectSchema,
} from "@trevana/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import * as billing from "./service.js";

/**
 * Stripe's webhook (Developers → Webhooks), at
 * https://api.trevana.app/v1/billing/stripe. Stripe signs the exact bytes it
 * sends, so this route reads the body as raw text, not parsed JSON.
 */
export const billingWebhookRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (
  app,
  { deps },
) => {
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_request, body, done) =>
    done(null, body),
  );
  app.post(
    "/billing/stripe",
    {
      config: { rateLimit: { max: 300, timeWindow: "1 minute" } },
      schema: { response: { 200: z.object({ synced: z.int() }), 400: errorResponseSchema } },
    },
    async (request) => {
      const signature = request.headers["stripe-signature"];
      return billing.handleWebhook(
        deps,
        typeof request.body === "string" ? request.body : "",
        typeof signature === "string" ? signature : undefined,
      );
    },
  );
};

export const billingRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  app.get("/billing/prices", { schema: { response: { 200: billingPricesSchema } } }, async () =>
    billing.prices(deps),
  );

  /** Parents: a Stripe Checkout page for Pro. */
  app.post(
    "/families/:familyId/billing/checkout",
    {
      schema: {
        params: familyParamsSchema,
        body: checkoutBodySchema,
        response: { 200: redirectSchema, 409: errorResponseSchema },
      },
    },
    async (request) =>
      billing.startCheckout(deps, request.userId, request.params.familyId, request.body.interval),
  );

  /** Parents: Stripe's billing portal (change plan or card, cancel). */
  app.post(
    "/families/:familyId/billing/portal",
    { schema: { params: familyParamsSchema, response: { 200: redirectSchema } } },
    async (request) => billing.openPortal(deps, request.userId, request.params.familyId),
  );

  /** Parents: a gift code for free Pro (works without Stripe too). */
  app.post(
    "/families/:familyId/billing/redeem",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        params: familyParamsSchema,
        body: redeemGiftBodySchema,
        response: { 200: planSchema, 400: errorResponseSchema, 409: errorResponseSchema },
      },
    },
    async (request) =>
      billing.redeemGiftCode(deps, request.userId, request.params.familyId, request.body.code),
  );

  /** Back from Checkout or the portal: confirm with Stripe now (the webhook may lag). */
  app.post(
    "/families/:familyId/billing/refresh",
    { schema: { params: familyParamsSchema, response: { 200: planSchema } } },
    async (request) => billing.refreshPlan(deps, request.userId, request.params.familyId),
  );
};
