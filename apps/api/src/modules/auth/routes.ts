import {
  authResponseSchema,
  changePasswordBodySchema,
  emailLinkBodySchema,
  errorResponseSchema,
  loginBodySchema,
  meResponseSchema,
  passwordResetBodySchema,
  passwordStatusSchema,
  redeemLinkBodySchema,
  redeemLinkResponseSchema,
  refreshBodySchema,
  signupBodySchema,
  tokensSchema,
  updateMeBodySchema,
  userSchema,
} from "@trevana/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { createAuthenticateHook, optionalUserId } from "../../plugins/authenticate.js";
import {
  clearRefreshCookie,
  deliverTokens,
  presentedRefreshToken,
} from "../../plugins/webSession.js";
import { AppError, unauthorized } from "../../errors.js";
import * as demo from "../demo/service.js";
import * as links from "./links.js";
import * as password from "./password.js";
import * as auth from "./service.js";

/** Tight limits on credential endpoints to slow down password guessing. */
const credentialLimit = { rateLimit: { max: 10, timeWindow: "1 minute" } };

/** Public routes: no access token needed. */
export const authRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.post(
    "/auth/signup",
    {
      config: credentialLimit,
      schema: {
        body: signupBodySchema,
        response: { 201: authResponseSchema, 409: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const result = await auth.signup(deps, request.body);
      const tokens = deliverTokens(request, reply, deps.config, result.tokens);
      return reply.status(201).send({ ...result, tokens });
    },
  );

  app.post(
    "/auth/login",
    {
      config: credentialLimit,
      schema: {
        body: loginBodySchema,
        response: { 200: authResponseSchema, 401: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const result = await auth.login(deps, request.body);
      return { ...result, tokens: deliverTokens(request, reply, deps.config, result.tokens) };
    },
  );

  app.post(
    "/auth/refresh",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        body: refreshBodySchema,
        response: { 200: tokensSchema, 401: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const token = presentedRefreshToken(request, request.body);
      if (!token)
        throw unauthorized("INVALID_REFRESH_TOKEN", "Your session has ended. Sign in again.");
      return deliverTokens(request, reply, deps.config, await auth.refresh(deps, token));
    },
  );

  // A one-tap link from an email or text (the web app's /go/<token> page).
  app.post(
    "/auth/link",
    {
      config: credentialLimit,
      schema: {
        body: redeemLinkBodySchema,
        response: { 200: redeemLinkResponseSchema, 401: errorResponseSchema },
      },
    },
    async (request, reply) => {
      const caller = await optionalUserId(deps, request);
      const result = await links.redeemLink(deps, request.body.token, caller);
      if (!result.tokens) return { user: result.user, path: result.path };
      return { ...result, tokens: deliverTokens(request, reply, deps.config, result.tokens) };
    },
  );

  // "Try the demo": a session in the public, read-only demo family.
  app.post(
    "/auth/demo",
    {
      config: credentialLimit,
      schema: { response: { 200: authResponseSchema, 404: errorResponseSchema } },
    },
    async (request, reply) => {
      const result = await demo.demoSession(deps);
      return { ...result, tokens: deliverTokens(request, reply, deps.config, result.tokens) };
    },
  );

  // "Email me a sign-in link". Always 202, so it never says whether an email has an account.
  app.post(
    "/auth/email-link",
    {
      config: credentialLimit,
      schema: { body: emailLinkBodySchema, response: { 202: z.null() } },
    },
    async (request, reply) => {
      const outcome = await links.requestSignInLink(deps, request.body.email);
      if (outcome === "send-failed") request.log.warn("Couldn't send a sign-in link email");
      return reply.status(202).send(null);
    },
  );

  // "Forgot your password?". Always 202, so it never says whether an email has an account.
  app.post(
    "/auth/password-reset",
    {
      config: credentialLimit,
      schema: { body: passwordResetBodySchema, response: { 202: z.null() } },
    },
    async (request, reply) => {
      const { email, app } = request.body;
      const outcome = await links.requestPasswordReset(deps, email, app);
      if (outcome === "send-failed") request.log.warn("Couldn't send a password reset email");
      return reply.status(202).send(null);
    },
  );

  app.post(
    "/auth/logout",
    { schema: { body: refreshBodySchema, response: { 204: z.null() } } },
    async (request, reply) => {
      const token = presentedRefreshToken(request, request.body);
      if (token) await auth.logout(deps, token);
      clearRefreshCookie(reply, deps.config);
      return reply.status(204).send(null);
    },
  );
};

/** The signed-in user's own account. */
export const meRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  app.get("/me", { schema: { response: { 200: meResponseSchema } } }, async (request) =>
    auth.getMe(deps, request.userId),
  );

  app.patch(
    "/me",
    { schema: { body: updateMeBodySchema, response: { 200: userSchema } } },
    async (request) => auth.updateMe(deps, request.userId, request.body),
  );

  // Send the "confirm your email" email again.
  app.post(
    "/me/verify-email",
    {
      schema: {
        response: {
          200: z.object({ status: z.enum(["sent", "already-verified"]) }),
          429: errorResponseSchema,
          502: errorResponseSchema,
        },
      },
    },
    async (request) => {
      const status = await links.sendVerification(deps, request.userId, { limit: true });
      if (status === "send-failed") {
        throw new AppError(
          502,
          "EMAIL_FAILED",
          "Couldn't send the email. Try again in a few minutes.",
        );
      }
      return { status };
    },
  );
};

/**
 * Changing the password. Signed in, and under /auth so the web app's
 * sign-in cookie (path /v1/auth) arrives: it identifies the session making
 * the change (kept signed in) and whether it started from an emailed link.
 */
export const passwordRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  app.get(
    "/auth/password",
    { schema: { response: { 200: passwordStatusSchema } } },
    async (request) =>
      password.passwordStatus(deps, request.userId, presentedRefreshToken(request, undefined)),
  );

  app.post(
    "/auth/password",
    {
      config: credentialLimit,
      schema: {
        body: changePasswordBodySchema,
        response: { 200: z.object({ emailed: z.boolean() }), 400: errorResponseSchema },
      },
    },
    async (request) => {
      const { refreshToken, ...body } = request.body;
      const token = presentedRefreshToken(request, { refreshToken });
      return password.changePassword(deps, request.userId, body, token);
    },
  );
};
