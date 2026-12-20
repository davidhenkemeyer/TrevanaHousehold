/**
 * The OAuth 2.1 authorization server that lets an AI app (Claude) connect to
 * a person's Trevana app through an MCP connector (for now, Focus's).
 *
 *   - Clients register themselves (RFC 7591), public only, and only with
 *     redirects on MCP_REDIRECT_URIS (Claude's callbacks) or loopback.
 *   - /oauth/authorize checks the request and sends the browser to the app's
 *     consent screen; the signed-in person allows it there (POST /v1/oauth/consent),
 *     which makes a grant and a 5-minute, single-use code bound to the
 *     redirect and the PKCE (S256) challenge.
 *   - /oauth/token trades the code (or a refresh token) for an hour-long
 *     access token whose audience is the MCP endpoint, plus a rotating,
 *     single-use refresh token (stored hashed, like the app's own sessions).
 *   - Revoking a grant (Me > Connected apps) cuts off its tokens at once:
 *     every MCP request checks the grant.
 *
 * This module is the only writer of the OAuth tables. It knows nothing about
 * the apps behind it: each app's "can this person connect?" check is passed in.
 */
import { createHash } from "node:crypto";
import type {
  Connection,
  ConnectionList,
  ConnectorApp,
  ConsentBody,
  ConsentInfo,
  ConsentRequest,
} from "@trevana/contracts";
import type { AppConfig } from "../../config.js";
import type { Deps } from "../../deps.js";
import { badRequest, forbidden, notFound } from "../../errors.js";
import { randomToken, sha256 } from "../../lib/secrets.js";
import {
  type ConnectorClaims,
  type ConnectorTokenService,
  createConnectorTokenService,
} from "./tokens.js";

export type OAuthDeps = Pick<Deps, "db" | "config" | "now">;

/** Whether a person can connect an app now: null if so, else why not (shown on the consent screen). */
export type CanConnect = (userId: string) => Promise<string | null>;
export type ConnectChecks = Partial<Record<ConnectorApp, CanConnect>>;

export const CODE_TTL_MS = 5 * 60 * 1000;
export const CONNECTOR_REFRESH_TTL_MS = 60 * 24 * 60 * 60 * 1000;
/** Like the app's sessions (REFRESH_RACE_GRACE_MS): a retried refresh isn't treated as theft. */
export const CONNECTOR_REFRESH_RACE_MS = 30 * 1000;
const TOUCH_EVERY_MS = 60 * 1000;
const MAX_REDIRECT_URIS = 10;
const MAX_CLIENT_NAME = 100;

// ---------------------------------------------------------------------------
// The apps a connector can reach

export interface ConnectorResource {
  app: ConnectorApp;
  /** The MCP endpoint's URL: what people paste into Claude, and the tokens' audience. */
  resource: string;
  /** The app's consent screen. */
  consentUrl: string;
  /** The one scope it has (everything its tools do). */
  scope: string;
  name: string;
}

export function connectorResources(config: AppConfig): ConnectorResource[] {
  return [
    {
      app: "focus",
      resource: `${config.apiUrl}/mcp/focus`,
      consentUrl: `${config.focusAppUrl}/authorize`,
      scope: "focus",
      name: "Trevana Focus",
    },
  ];
}

/** The resource a request names (without one, the only one there is), or null if unknown. */
export function resourceFor(
  config: AppConfig,
  resource: string | undefined,
): ConnectorResource | null {
  const all = connectorResources(config);
  if (!resource) return all.length === 1 ? all[0]! : null;
  const wanted = resource.replace(/\/+$/, "");
  return all.find((r) => r.resource === wanted) ?? null;
}

export function resourceForApp(config: AppConfig, app: string): ConnectorResource | null {
  return connectorResources(config).find((r) => r.app === app) ?? null;
}

const tokenServices = new WeakMap<AppConfig, ConnectorTokenService>();
export function connectorTokens(config: AppConfig): ConnectorTokenService {
  let service = tokenServices.get(config);
  if (!service) {
    service = createConnectorTokenService(config.jwtSecret, config.apiUrl);
    tokenServices.set(config, service);
  }
  return service;
}

// ---------------------------------------------------------------------------
// Errors in the OAuth specs' own shape

/** An error for an OAuth endpoint: `{ error, error_description }` (RFC 6749 §5.2, RFC 7591 §3.2.2). */
export class OAuthError extends Error {
  constructor(
    readonly error: string,
    readonly description: string,
    readonly statusCode = 400,
  ) {
    super(description);
    this.name = "OAuthError";
  }
}

// ---------------------------------------------------------------------------
// Redirects

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parseUrl(uri: string): URL | null {
  try {
    return new URL(uri);
  } catch {
    return null;
  }
}

function isLoopback(url: URL): boolean {
  return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
}

/** Whether people may be sent back to this address: on the allowed list, or loopback (Claude Code). */
export function isAllowedRedirect(config: Pick<AppConfig, "oauthRedirectUris">, uri: string) {
  const url = parseUrl(uri);
  if (!url || url.hash || url.username || url.password) return false;
  return isLoopback(url) || config.oauthRedirectUris.includes(uri);
}

/** Whether a redirect matches one the client registered (loopback ports may differ, RFC 8252 §7.3). */
export function redirectMatches(registered: readonly string[], uri: string): boolean {
  if (registered.includes(uri)) return true;
  const url = parseUrl(uri);
  if (!url || !isLoopback(url)) return false;
  return registered.some((r) => {
    const reg = parseUrl(r);
    return (
      reg !== null &&
      isLoopback(reg) &&
      reg.hostname === url.hostname &&
      reg.pathname === url.pathname &&
      reg.search === url.search
    );
  });
}

/** The redirect with OAuth parameters added (RFC 6749 §4.1.2, with `iss` per RFC 9207). */
export function redirectWith(
  config: AppConfig,
  redirectUri: string,
  params: Record<string, string | undefined>,
): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(name, value);
  }
  url.searchParams.set("iss", config.apiUrl);
  return url.toString();
}

// ---------------------------------------------------------------------------
// Registration (RFC 7591)

export interface RegistrationRequest {
  redirect_uris?: unknown;
  client_name?: unknown;
}

export interface RegisteredClient {
  client_id: string;
  client_id_issued_at: number;
  client_name: string;
  redirect_uris: string[];
  token_endpoint_auth_method: "none";
  grant_types: string[];
  response_types: string[];
}

export async function registerClient(
  deps: OAuthDeps,
  body: RegistrationRequest,
): Promise<RegisteredClient> {
  const uris = body.redirect_uris;
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    uris.length > MAX_REDIRECT_URIS ||
    !uris.every((u): u is string => typeof u === "string" && u.length <= 2000)
  ) {
    throw new OAuthError("invalid_redirect_uri", "Give one to ten redirect_uris.");
  }
  const refused = uris.find((u) => !isAllowedRedirect(deps.config, u));
  if (refused !== undefined) {
    throw new OAuthError(
      "invalid_redirect_uri",
      "Only Claude can connect to Trevana: this redirect URI isn't allowed.",
    );
  }
  const name =
    typeof body.client_name === "string" && body.client_name.trim()
      ? body.client_name.trim().slice(0, MAX_CLIENT_NAME)
      : "AI app";
  // Always a public client (no secret), whatever it asked for: PKCE protects the code.
  const client = await deps.db.oAuthClient.create({ data: { name, redirectUris: uris } });
  return {
    client_id: client.id,
    client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
    client_name: client.name,
    redirect_uris: client.redirectUris,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  };
}

// ---------------------------------------------------------------------------
// Authorization

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A request we can't send back to its redirect (unknown client or redirect): shown as a page. */
export class AuthorizePageError extends Error {}

export interface CheckedRequest {
  client: { id: string; name: string };
  resource: ConnectorResource;
  redirectUri: string;
}

/**
 * Checks an authorization request. A bad client or redirect throws
 * AuthorizePageError (never redirect to an address we can't vouch for);
 * anything else throws an OAuthError meant for the redirect.
 */
export async function checkAuthorizeRequest(
  deps: OAuthDeps,
  request: {
    responseType?: string | undefined;
    clientId?: string | undefined;
    redirectUri?: string | undefined;
    codeChallenge?: string | undefined;
    codeChallengeMethod?: string | undefined;
    resource?: string | undefined;
  },
): Promise<CheckedRequest> {
  const client =
    request.clientId && UUID.test(request.clientId)
      ? await deps.db.oAuthClient.findUnique({ where: { id: request.clientId } })
      : null;
  if (!client) throw new AuthorizePageError("This app isn't registered with Trevana.");
  const redirectUri = request.redirectUri ?? "";
  if (
    !redirectMatches(client.redirectUris, redirectUri) ||
    !isAllowedRedirect(deps.config, redirectUri)
  ) {
    throw new AuthorizePageError("This app's return address doesn't match its registration.");
  }
  if (request.responseType !== undefined && request.responseType !== "code") {
    throw new OAuthError("unsupported_response_type", "Only response_type=code is supported.");
  }
  if (request.codeChallengeMethod !== "S256" || !isPkceValue(request.codeChallenge)) {
    throw new OAuthError("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  }
  const resource = resourceFor(deps.config, request.resource);
  if (!resource) throw new OAuthError("invalid_target", "Unknown resource.");
  return { client: { id: client.id, name: client.name }, resource, redirectUri };
}

/** base64url, 43–128 characters: a PKCE verifier or S256 challenge (RFC 7636 §4.1–4.2). */
function isPkceValue(value: string | undefined): value is string {
  return value !== undefined && /^[A-Za-z0-9\-._~]{43,128}$/.test(value);
}

/** The consent screen's request as an app error (the screen shows it; nothing redirects). */
async function checkConsentRequest(deps: OAuthDeps, request: ConsentRequest) {
  try {
    return await checkAuthorizeRequest(deps, request);
  } catch (error) {
    if (error instanceof AuthorizePageError || error instanceof OAuthError) {
      throw badRequest("INVALID_AUTHORIZATION", error.message);
    }
    throw error;
  }
}

async function cannotConnectReason(
  deps: OAuthDeps,
  checks: ConnectChecks,
  userId: string,
  app: ConnectorApp,
): Promise<string | null> {
  const user = await deps.db.user.findUnique({ where: { id: userId }, select: { isDemo: true } });
  if (!user || user.isDemo) return "The demo can't be connected to other apps.";
  const check = checks[app];
  return check ? check(userId) : null;
}

/** What the consent screen shows. */
export async function getConsentInfo(
  deps: OAuthDeps,
  checks: ConnectChecks,
  userId: string,
  request: ConsentRequest,
): Promise<ConsentInfo> {
  const checked = await checkConsentRequest(deps, request);
  const reason = await cannotConnectReason(deps, checks, userId, checked.resource.app);
  return {
    app: checked.resource.app,
    clientName: checked.client.name,
    redirectHost: new URL(checked.redirectUri).host,
    canConnect: reason === null,
    reason,
  };
}

/**
 * The person's answer. Allowing makes (or reuses) the grant and a code;
 * either way the answer goes back to the app's redirect.
 */
export async function decideConsent(
  deps: OAuthDeps,
  checks: ConnectChecks,
  userId: string,
  body: ConsentBody,
): Promise<{ redirectTo: string }> {
  const checked = await checkConsentRequest(deps, body);
  if (!body.approve) {
    return {
      redirectTo: redirectWith(deps.config, checked.redirectUri, {
        error: "access_denied",
        error_description: "The person didn't allow the connection.",
        state: body.state,
      }),
    };
  }
  const reason = await cannotConnectReason(deps, checks, userId, checked.resource.app);
  if (reason) throw forbidden("CANNOT_CONNECT", reason);

  const now = deps.now();
  const app = checked.resource.app;
  const existing = await deps.db.oAuthGrant.findFirst({
    where: { userId, clientId: checked.client.id, app, revokedAt: null },
  });
  const grant =
    existing ??
    (await deps.db.oAuthGrant.create({
      data: { userId, clientId: checked.client.id, app, scope: checked.resource.scope },
    }));
  const code = randomToken();
  await deps.db.oAuthCode.create({
    data: {
      grantId: grant.id,
      codeHash: sha256(code),
      redirectUri: checked.redirectUri,
      codeChallenge: body.codeChallenge,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
    },
  });
  return {
    redirectTo: redirectWith(deps.config, checked.redirectUri, { code, state: body.state }),
  };
}

// ---------------------------------------------------------------------------
// Tokens

export interface TokenRequest {
  grant_type?: unknown;
  code?: unknown;
  redirect_uri?: unknown;
  client_id?: unknown;
  code_verifier?: unknown;
  refresh_token?: unknown;
  resource?: unknown;
}

export interface TokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

const str = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 && value.length <= 4000 ? value : undefined;

export async function exchangeToken(deps: OAuthDeps, body: TokenRequest): Promise<TokenResponse> {
  const grantType = str(body.grant_type);
  if (grantType === "authorization_code") return exchangeCode(deps, body);
  if (grantType === "refresh_token") return exchangeRefreshToken(deps, body);
  throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}

function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

function checkResourceParam(deps: OAuthDeps, app: string, resource: unknown) {
  const named = str(resource);
  if (named === undefined) return;
  const wanted = resourceFor(deps.config, named);
  if (!wanted || wanted.app !== app) {
    throw new OAuthError("invalid_target", "This token can't be used for that resource.");
  }
}

async function exchangeCode(deps: OAuthDeps, body: TokenRequest): Promise<TokenResponse> {
  const code = str(body.code);
  const verifier = str(body.code_verifier);
  const redirectUri = str(body.redirect_uri);
  const clientId = str(body.client_id);
  if (!code || !verifier || !redirectUri || !clientId) {
    throw new OAuthError(
      "invalid_request",
      "code, code_verifier, redirect_uri and client_id are required.",
    );
  }
  const now = deps.now();
  const stored = await deps.db.oAuthCode.findUnique({
    where: { codeHash: sha256(code) },
    include: { grant: true },
  });
  if (!stored) throw new OAuthError("invalid_grant", "The code is invalid.");
  // Single use. A code presented twice may have been stolen: end the connection (RFC 6749 §4.1.2).
  const claimed = await deps.db.oAuthCode.updateMany({
    where: { id: stored.id, usedAt: null },
    data: { usedAt: now },
  });
  if (claimed.count === 0) {
    await revokeGrant(deps, stored.grantId);
    throw new OAuthError("invalid_grant", "The code was already used.");
  }
  if (
    stored.expiresAt <= now ||
    stored.grant.revokedAt !== null ||
    stored.grant.clientId !== clientId ||
    stored.redirectUri !== redirectUri ||
    pkceChallenge(verifier) !== stored.codeChallenge
  ) {
    throw new OAuthError("invalid_grant", "The code is invalid, expired, or doesn't match.");
  }
  checkResourceParam(deps, stored.grant.app, body.resource);
  return issueTokens(deps, stored.grant, null);
}

async function exchangeRefreshToken(deps: OAuthDeps, body: TokenRequest): Promise<TokenResponse> {
  const presented = str(body.refresh_token);
  if (!presented) throw new OAuthError("invalid_request", "refresh_token is required.");
  const now = deps.now();
  const stored = await deps.db.oAuthRefreshToken.findUnique({
    where: { tokenHash: sha256(presented) },
    include: { grant: true },
  });
  const clientId = str(body.client_id);
  if (
    !stored ||
    stored.expiresAt <= now ||
    stored.grant.revokedAt !== null ||
    (clientId !== undefined && clientId !== stored.grant.clientId)
  ) {
    throw new OAuthError("invalid_grant", "The refresh token is invalid or expired.");
  }
  checkResourceParam(deps, stored.grant.app, body.resource);

  const claimed = await deps.db.oAuthRefreshToken.updateMany({
    where: { id: stored.id, revokedAt: null },
    data: { revokedAt: now },
  });
  if (claimed.count === 1) return issueTokens(deps, stored.grant, stored.id);

  // Already used. A retry right after a rotation whose new token is still
  // unused gets a sibling pair; anything else is treated as a stolen token.
  const since = await deps.db.oAuthRefreshToken.findUnique({ where: { id: stored.id } });
  const replacement = since?.replacedById
    ? await deps.db.oAuthRefreshToken.findUnique({ where: { id: since.replacedById } })
    : null;
  const recent =
    since?.revokedAt != null &&
    now.getTime() - since.revokedAt.getTime() <= CONNECTOR_REFRESH_RACE_MS;
  if (recent && replacement && replacement.revokedAt === null) {
    return issueTokens(deps, stored.grant, null);
  }
  await revokeGrant(deps, stored.grantId);
  throw new OAuthError("invalid_grant", "The refresh token was already used.");
}

async function issueTokens(
  deps: OAuthDeps,
  grant: { id: string; userId: string; app: string; scope: string },
  replacing: string | null,
): Promise<TokenResponse> {
  const resource = resourceForApp(deps.config, grant.app);
  if (!resource) throw new OAuthError("invalid_grant", "This connection's app is gone.");
  const now = deps.now();
  const refreshToken = randomToken();
  const created = await deps.db.oAuthRefreshToken.create({
    data: {
      grantId: grant.id,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(now.getTime() + CONNECTOR_REFRESH_TTL_MS),
    },
  });
  if (replacing) {
    await deps.db.oAuthRefreshToken.update({
      where: { id: replacing },
      data: { replacedById: created.id },
    });
  }
  await deps.db.oAuthGrant.update({ where: { id: grant.id }, data: { lastUsedAt: now } });
  const access = await connectorTokens(deps.config).sign(
    { userId: grant.userId, grantId: grant.id, scope: grant.scope },
    resource.resource,
    now,
  );
  return {
    access_token: access.token,
    token_type: "Bearer",
    expires_in: access.expiresIn,
    refresh_token: refreshToken,
    scope: grant.scope,
  };
}

// ---------------------------------------------------------------------------
// Checking a connector's token (each MCP request)

/**
 * The person behind an MCP request, or null: the token must be valid, for
 * this app's endpoint, and its connection not revoked.
 */
export async function verifyConnectorToken(
  deps: OAuthDeps,
  app: ConnectorApp,
  token: string,
): Promise<ConnectorClaims | null> {
  const resource = resourceForApp(deps.config, app);
  if (!resource) return null;
  const now = deps.now();
  const claims = await connectorTokens(deps.config).verify(token, resource.resource, now);
  if (!claims) return null;
  const grant = await deps.db.oAuthGrant.findUnique({ where: { id: claims.grantId } });
  if (!grant || grant.revokedAt !== null || grant.userId !== claims.userId || grant.app !== app) {
    return null;
  }
  if (!grant.lastUsedAt || now.getTime() - grant.lastUsedAt.getTime() >= TOUCH_EVERY_MS) {
    await deps.db.oAuthGrant.update({ where: { id: grant.id }, data: { lastUsedAt: now } });
  }
  return claims;
}

// ---------------------------------------------------------------------------
// Connected apps (Me > Connected apps)

export async function listConnections(
  deps: OAuthDeps,
  userId: string,
  app: ConnectorApp,
): Promise<ConnectionList> {
  const grants = await deps.db.oAuthGrant.findMany({
    where: { userId, app, revokedAt: null },
    include: { client: true },
    orderBy: { createdAt: "asc" },
  });
  return {
    connections: grants.map((g): Connection => ({
      id: g.id,
      app,
      clientName: g.client.name,
      redirectHost: redirectHost(g.client.redirectUris),
      createdAt: g.createdAt.toISOString(),
      lastUsedAt: g.lastUsedAt?.toISOString() ?? null,
    })),
  };
}

function redirectHost(uris: readonly string[]): string {
  const url = uris[0] ? parseUrl(uris[0]) : null;
  return url ? url.host : "";
}

export async function disconnect(
  deps: OAuthDeps,
  userId: string,
  connectionId: string,
): Promise<void> {
  const grant = await deps.db.oAuthGrant.findFirst({
    where: { id: connectionId, userId, revokedAt: null },
  });
  if (!grant) throw notFound("CONNECTION_NOT_FOUND", "That connection doesn't exist.");
  await revokeGrant(deps, grant.id);
}

/** Ends a connection: the grant and every refresh token it has. */
async function revokeGrant(deps: OAuthDeps, grantId: string): Promise<void> {
  const now = deps.now();
  await deps.db.oAuthGrant.updateMany({
    where: { id: grantId, revokedAt: null },
    data: { revokedAt: now },
  });
  await deps.db.oAuthRefreshToken.updateMany({
    where: { grantId, revokedAt: null },
    data: { revokedAt: now },
  });
}

// ---------------------------------------------------------------------------
// Housekeeping (the daily cleanup job)

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes what's no use any more: codes and refresh tokens past their expiry,
 * connections ended over 30 days ago, and registrations never connected
 * (Claude registers a new client each time someone starts connecting).
 */
export async function cleanUpOAuth(deps: Pick<Deps, "db" | "now">): Promise<number> {
  const now = deps.now();
  const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
  const codes = await deps.db.oAuthCode.deleteMany({ where: { expiresAt: { lt: now } } });
  const tokens = await deps.db.oAuthRefreshToken.deleteMany({ where: { expiresAt: { lt: now } } });
  const grants = await deps.db.oAuthGrant.deleteMany({ where: { revokedAt: { lt: monthAgo } } });
  const clients = await deps.db.oAuthClient.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - DAY_MS) }, grants: { none: {} } },
  });
  return codes.count + tokens.count + grants.count + clients.count;
}
