/**
 * OAuth routes for connecting AI apps (Claude) through MCP connectors.
 *
 *   - oauthPublicRoutes, at the API's root: the /.well-known metadata
 *     (RFC 8414 and RFC 9728), registration, the authorize redirect, and the
 *     token endpoint. These speak the OAuth specs' own shapes (snake_case,
 *     `{ error, error_description }`), not the app's.
 *   - oauthRoutes, under /v1/oauth for signed-in people: the consent screen's
 *     calls and the connected-apps list.
 */
import {
  connectionListQuerySchema,
  connectionListSchema,
  connectionParamsSchema,
  consentBodySchema,
  consentInfoSchema,
  consentRequestSchema,
  consentResponseSchema,
} from "@trevana/contracts";
import type { FastifyReply } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Deps } from "../../deps.js";
import { createAuthenticateHook } from "../../plugins/authenticate.js";
import {
  AuthorizePageError,
  type ConnectChecks,
  OAuthError,
  checkAuthorizeRequest,
  connectorResources,
  decideConsent,
  disconnect,
  exchangeToken,
  getConsentInfo,
  listConnections,
  redirectWith,
  registerClient,
} from "./service.js";

/** Never cache token responses or metadata about a person (RFC 6749 §5.1). */
function noStore(reply: FastifyReply) {
  return reply.header("cache-control", "no-store").header("pragma", "no-cache");
}

function sendOAuthError(reply: FastifyReply, error: OAuthError) {
  return noStore(reply)
    .code(error.statusCode)
    .send({ error: error.error, error_description: error.description });
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

/** A plain page for a request we can't send back to the app. */
function errorPage(reply: FastifyReply, message: string) {
  return reply
    .code(400)
    .type("text/html; charset=utf-8")
    .send(
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
        `<title>Can't connect</title><body style="font-family:system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem">` +
        `<h1>Can't connect to Trevana</h1><p>${escapeHtml(message)}</p>` +
        `<p>Go back to the app you came from and try connecting again.</p></body>`,
    );
}

const optionalString = z.string().max(4000).optional();

export const oauthPublicRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  const { config } = deps;
  const resources = connectorResources(config);

  // The token endpoint takes form bodies (RFC 6749 §4.1.3).
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) =>
      done(null, Object.fromEntries(new URLSearchParams(body as string).entries())),
  );

  // Authorization server metadata (RFC 8414).
  app.get("/.well-known/oauth-authorization-server", async () => ({
    issuer: config.apiUrl,
    authorization_endpoint: `${config.apiUrl}/oauth/authorize`,
    token_endpoint: `${config.apiUrl}/oauth/token`,
    registration_endpoint: `${config.apiUrl}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: resources.map((r) => r.scope),
    authorization_response_iss_parameter_supported: true,
  }));

  // Protected resource metadata (RFC 9728): at the path-specific address for
  // each MCP endpoint, and at the root (Focus's, the first and only one).
  const resourceMetadata = (resource: (typeof resources)[number]) => ({
    resource: resource.resource,
    authorization_servers: [config.apiUrl],
    scopes_supported: [resource.scope],
    bearer_methods_supported: ["header"],
    resource_name: resource.name,
  });
  for (const resource of resources) {
    app.get(
      `/.well-known/oauth-protected-resource${new URL(resource.resource).pathname}`,
      async () => resourceMetadata(resource),
    );
  }
  app.get("/.well-known/oauth-protected-resource", async () => resourceMetadata(resources[0]!));

  // Dynamic client registration (RFC 7591). Claude registers each time someone starts connecting.
  app.post(
    "/oauth/register",
    { config: { rateLimit: { max: 600, timeWindow: "1 hour" } } },
    async (request, reply) => {
      try {
        const client = await registerClient(deps, (request.body ?? {}) as object);
        return noStore(reply).code(201).send(client);
      } catch (error) {
        if (error instanceof OAuthError) return sendOAuthError(reply, error);
        throw error;
      }
    },
  );

  // The browser arrives here from Claude; after the checks, it goes to the app's consent screen.
  app.get(
    "/oauth/authorize",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        querystring: z.object({
          response_type: optionalString,
          client_id: optionalString,
          redirect_uri: optionalString,
          code_challenge: optionalString,
          code_challenge_method: optionalString,
          state: optionalString,
          scope: optionalString,
          resource: optionalString,
        }),
      },
    },
    async (request, reply) => {
      const q = request.query;
      try {
        const checked = await checkAuthorizeRequest(deps, {
          responseType: q.response_type,
          clientId: q.client_id,
          redirectUri: q.redirect_uri,
          codeChallenge: q.code_challenge,
          codeChallengeMethod: q.code_challenge_method,
          resource: q.resource,
        });
        const consent = new URL(checked.resource.consentUrl);
        const pass = {
          client_id: checked.client.id,
          redirect_uri: checked.redirectUri,
          code_challenge: q.code_challenge,
          code_challenge_method: "S256",
          state: q.state,
          scope: q.scope,
          resource: checked.resource.resource,
        };
        for (const [name, value] of Object.entries(pass)) {
          if (value !== undefined) consent.searchParams.set(name, value);
        }
        return reply.redirect(consent.toString(), 302);
      } catch (error) {
        if (error instanceof AuthorizePageError) return errorPage(reply, error.message);
        if (error instanceof OAuthError && q.redirect_uri) {
          return reply.redirect(
            redirectWith(config, q.redirect_uri, {
              error: error.error,
              error_description: error.description,
              state: q.state,
            }),
            302,
          );
        }
        throw error;
      }
    },
  );

  // Codes and refresh tokens for access tokens. Calls come from Claude's
  // servers (shared addresses), so the limit is generous; codes and tokens
  // are 256-bit random values, so guessing them isn't a concern.
  app.post(
    "/oauth/token",
    { config: { rateLimit: { max: 600, timeWindow: "1 minute" } } },
    async (request, reply) => {
      try {
        const tokens = await exchangeToken(deps, (request.body ?? {}) as object);
        return noStore(reply).send(tokens);
      } catch (error) {
        if (error instanceof OAuthError) return sendOAuthError(reply, error);
        throw error;
      }
    },
  );
};

/** The consent screen and connected apps, for signed-in people. `checks` are each app's own. */
export const oauthRoutes: FastifyPluginAsyncZod<{ deps: Deps; checks: ConnectChecks }> = async (
  app,
  { deps, checks },
) => {
  app.addHook("onRequest", createAuthenticateHook(deps));

  app.get(
    "/consent",
    { schema: { querystring: consentRequestSchema, response: { 200: consentInfoSchema } } },
    async (request) => getConsentInfo(deps, checks, request.userId, request.query),
  );

  app.post(
    "/consent",
    {
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: { body: consentBodySchema, response: { 200: consentResponseSchema } },
    },
    async (request) => decideConsent(deps, checks, request.userId, request.body),
  );

  app.get(
    "/connections",
    {
      schema: { querystring: connectionListQuerySchema, response: { 200: connectionListSchema } },
    },
    async (request) => listConnections(deps, request.userId, request.query.app),
  );

  app.delete(
    "/connections/:connectionId",
    { schema: { params: connectionParamsSchema, response: { 204: z.null() } } },
    async (request, reply) => {
      await disconnect(deps, request.userId, request.params.connectionId);
      return reply.status(204).send(null);
    },
  );
};
