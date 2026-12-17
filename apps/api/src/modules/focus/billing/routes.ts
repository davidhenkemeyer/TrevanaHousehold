/**
 * Trevana Focus's plans and billing, under /v1/focus/billing. Everything is
 * the signed-in person's own plan; the webhook is separate (no sign-in).
 */
import {
  focusChoosePlanBodySchema,
  focusPlanSchema,
  focusPricesSchema,
  focusRedeemGiftBodySchema,
  focusRedirectSchema,
} from "@trevana/focus-contracts";
import { errorResponseSchema } from "@trevana/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Deps } from "../../../deps.js";
import * as billing from "./service.js";

/** Registered inside focusRoutes (behind its sign-in hook), at /billing. */
export const focusBillingRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.get("/prices", { schema: { response: { 200: focusPricesSchema } } }, async () =>
    billing.prices(deps),
  );

  app.post(
    "/checkout",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        body: focusChoosePlanBodySchema,
        response: { 200: focusRedirectSchema, 409: errorResponseSchema },
      },
    },
    async (request) => billing.startCheckout(deps, request.userId, request.body),
  );

  app.post(
    "/change",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: { body: focusChoosePlanBodySchema, response: { 200: focusPlanSchema } },
    },
    async (request) => billing.changePlan(deps, request.userId, request.body),
  );

  app.post("/portal", { schema: { response: { 200: focusRedirectSchema } } }, async (request) =>
    billing.openPortal(deps, request.userId),
  );

  app.post("/refresh", { schema: { response: { 200: focusPlanSchema } } }, async (request) =>
    billing.refreshPlan(deps, request.userId),
  );

  app.post(
    "/redeem",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        body: focusRedeemGiftBodySchema,
        response: { 200: focusPlanSchema, 400: errorResponseSchema, 409: errorResponseSchema },
      },
    },
    async (request) => billing.redeemFocusGiftCode(deps, request.userId, request.body.code),
  );
};

/**
 * Stripe's webhook for Focus (its own endpoint and signing secret), at
 * https://api.trevana.app/v1/focus/billing/stripe. Stripe signs the exact
 * bytes it sends, so the body is read as raw text.
 */
export const focusBillingWebhookRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (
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
