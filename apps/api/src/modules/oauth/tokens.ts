/**
 * Connector access tokens: what an AI app (Claude) sends to an MCP endpoint.
 * HS256 JWTs like the app's own (lib/accessTokens.ts), but with their own key
 * (derived from JWT_SECRET), issuer (the API's address) and audience (the
 * MCP endpoint's URL), so a connector token can never be used on /v1 and an
 * app token can never be used on an MCP endpoint.
 */
import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

export interface ConnectorClaims {
  userId: string;
  grantId: string;
  scope: string;
}

export interface ConnectorTokenService {
  sign(
    claims: ConnectorClaims,
    audience: string,
    now: Date,
  ): Promise<{ token: string; expiresIn: number }>;
  /** The claims, or null if the token is invalid, expired, or for another audience. */
  verify(token: string, audience: string, now: Date): Promise<ConnectorClaims | null>;
}

/** An hour: Claude refreshes on a 401 or shortly before expiry. */
export const CONNECTOR_TOKEN_TTL_SECONDS = 60 * 60;

export function createConnectorTokenService(
  jwtSecret: string,
  issuer: string,
): ConnectorTokenService {
  // A separate key, so these tokens can't be confused with the app's own even in principle.
  const key = createHmac("sha256", jwtSecret).update("trevana-connector-tokens").digest();
  return {
    async sign(claims, audience, now) {
      const issuedAt = Math.floor(now.getTime() / 1000);
      const token = await new SignJWT({ gid: claims.grantId, scope: claims.scope })
        .setProtectedHeader({ alg: "HS256", typ: "at+jwt" })
        .setSubject(claims.userId)
        .setIssuer(issuer)
        .setAudience(audience)
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + CONNECTOR_TOKEN_TTL_SECONDS)
        .sign(key);
      return { token, expiresIn: CONNECTOR_TOKEN_TTL_SECONDS };
    },
    async verify(token, audience, now) {
      try {
        const { payload } = await jwtVerify(token, key, {
          issuer,
          audience,
          algorithms: ["HS256"],
          currentDate: now,
        });
        const { sub, gid, scope } = payload;
        if (typeof sub !== "string" || typeof gid !== "string" || typeof scope !== "string") {
          return null;
        }
        return { userId: sub, grantId: gid, scope };
      } catch {
        return null;
      }
    },
  };
}
