/**
 * Trevana Focus's MCP endpoint, POST /mcp/focus at the API's root: the
 * address people paste into Claude (Settings > Connectors). Stateless
 * Streamable HTTP: every request is served by a fresh server acting as the
 * person whose connector token it carries (modules/oauth).
 *
 * Without a valid token the answer is a 401 whose WWW-Authenticate header
 * points at the protected-resource metadata, which is how Claude finds the
 * sign-in (OAuth) and starts it.
 */
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { FastifyReply } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import type { Deps } from "../../../deps.js";
import { reportError } from "../../../lib/errorTracking.js";
import { resourceForApp, verifyConnectorToken } from "../../oauth/service.js";
import { createFocusMcpServer } from "./server.js";

export const MCP_PATH = "/mcp/focus";

export const focusMcpRoutes: FastifyPluginAsyncZod<{ deps: Deps }> = async (app, { deps }) => {
  const { config } = deps;
  const resource = resourceForApp(config, "focus")!;
  const metadataUrl = `${config.apiUrl}/.well-known/oauth-protected-resource${MCP_PATH}`;
  const challenge = (error?: string) =>
    `Bearer resource_metadata="${metadataUrl}", scope="${resource.scope}"` +
    (error ? `, error="${error}"` : "");

  app.post(
    MCP_PATH,
    {
      // Checked before anything else: browsers on other sites can't call it
      // (MCP's DNS-rebinding rule); Claude's servers send no Origin.
      onRequest: async (request, reply) => {
        const origin = request.headers.origin;
        if (origin && !config.corsOrigins.includes(origin)) {
          return reply.code(403).send({ error: "forbidden_origin" });
        }
        const match = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? "");
        const claims = match?.[1] ? await verifyConnectorToken(deps, "focus", match[1]) : null;
        if (!claims) {
          return reply
            .code(401)
            .header("www-authenticate", challenge(match ? "invalid_token" : undefined))
            .send({
              error: match ? "invalid_token" : "unauthorized",
              error_description: "Connect Trevana Focus to sign in.",
            });
        }
        request.userId = claims.userId;
      },
      config: {
        rateLimit: {
          max: 120,
          timeWindow: "1 minute",
          hook: "preHandler",
          keyGenerator: (request) => `mcp:${request.userId}`,
        },
      },
    },
    async (request, reply) => {
      const userId = request.userId;
      const handler = createMcpHandler(() => createFocusMcpServer(deps, userId), {
        responseMode: "json",
        // Rejected or malformed requests: reported without their content.
        onerror: (error) => request.log.warn({ err: error.message }, "MCP request rejected"),
        logger: { debug: () => {}, warn: (...args) => request.log.warn(String(args[0])) },
      });
      try {
        const headers = new Headers();
        for (const [name, value] of Object.entries(request.headers)) {
          if (typeof value === "string") headers.set(name, value);
          else if (Array.isArray(value)) headers.set(name, value.join(", "));
        }
        const web = new Request(resource.resource, {
          method: "POST",
          headers,
          body: JSON.stringify(request.body ?? null),
        });
        const response = await handler.fetch(web, { parsedBody: request.body });
        reply.code(response.status);
        response.headers.forEach((value, name) => {
          if (name !== "content-length" && name !== "transfer-encoding") reply.header(name, value);
        });
        return reply.send(await response.text());
      } catch (error) {
        reportError(error, { route: MCP_PATH });
        throw error;
      } finally {
        await handler.close();
      }
    },
  );

  // Stateless: no 2025-era session streams to open or close.
  const notAllowed = async (_request: unknown, reply: FastifyReply) =>
    reply.code(405).header("allow", "POST").send({ error: "method_not_allowed" });
  app.get(MCP_PATH, notAllowed);
  app.delete(MCP_PATH, notAllowed);
};
