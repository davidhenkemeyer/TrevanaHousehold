/**
 * Bearer-token authentication. Register routes that need a signed-in user
 * inside a plugin that adds this hook; `request.userId` is then guaranteed.
 */
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Deps } from "../deps.js";
import { forbidden, unauthorized } from "../errors.js";

declare module "fastify" {
  interface FastifyRequest {
    /** Set by the authenticate hook. Empty string on routes that don't use it. */
    userId: string;
  }
}

/**
 * Who a request on a public route is signed in as, if anyone: the user id
 * from a valid access token, or null (no header, or an invalid or expired
 * token). Never throws.
 */
export async function optionalUserId(deps: Deps, request: FastifyRequest): Promise<string | null> {
  const header = request.headers.authorization;
  const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
  return match?.[1] ? deps.accessTokens.verify(match[1], deps.now()) : null;
}

export function createAuthenticateHook(deps: Deps) {
  return async function authenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    const header = request.headers.authorization;
    const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
    if (!match?.[1]) {
      throw unauthorized("AUTH_REQUIRED", "Sign in to continue.");
    }
    const userId = await deps.accessTokens.verify(match[1], deps.now());
    if (!userId) {
      throw unauthorized("INVALID_ACCESS_TOKEN", "Your session has expired. Sign in again.");
    }
    request.userId = userId;
    await refuseDemoChanges(deps, request);
  };
}

/** Changes a demo visitor may still make: switching person, and marking the inbox read. */
const DEMO_ALLOWED = [/\/members\/:membershipId\/session$/, /\/notifications\/read$/];

/**
 * The public demo is read-only (modules/demo): any change by a demo user is
 * refused, so visitors can't send email or texts, upload photos, or change
 * what the next visitor sees. Reads cost nothing extra; only writes look up
 * the user.
 */
async function refuseDemoChanges(deps: Deps, request: FastifyRequest): Promise<void> {
  if (request.method === "GET" || request.method === "HEAD") return;
  const route = request.routeOptions.url ?? "";
  if (DEMO_ALLOWED.some((pattern) => pattern.test(route))) return;
  const user = await deps.db.user.findUnique({
    where: { id: request.userId },
    select: { isDemo: true },
  });
  if (user?.isDemo) {
    throw forbidden(
      "DEMO_READ_ONLY",
      "This is the demo, so changes are turned off. Sign up free to use Trevana with your family.",
    );
  }
}
