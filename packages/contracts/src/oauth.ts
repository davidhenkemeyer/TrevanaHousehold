/**
 * Connecting AI apps (Claude) to Trevana: the consent screen's calls and the
 * list of connected apps. The OAuth endpoints themselves (/oauth/register,
 * /oauth/authorize, /oauth/token, and the /.well-known metadata) follow the
 * OAuth specs' own snake_case shapes and are defined with the API's routes.
 */
import { z } from "zod";
import { idSchema, isoDateTimeSchema } from "./common.js";

/** The apps a connector can reach. */
export const CONNECTOR_APPS = ["focus"] as const;
export const connectorAppSchema = z.enum(CONNECTOR_APPS);
export type ConnectorApp = z.infer<typeof connectorAppSchema>;

/**
 * The authorization request, as /oauth/authorize passed it to the consent
 * screen (camelCase here; the screen renames the query parameters).
 */
export const consentRequestSchema = z.object({
  clientId: z.string().min(1).max(100),
  redirectUri: z.string().min(1).max(2000),
  codeChallenge: z.string().min(43).max(128),
  codeChallengeMethod: z.literal("S256"),
  state: z.string().max(2000).optional(),
  scope: z.string().max(200).optional(),
  resource: z.string().max(2000).optional(),
});
export type ConsentRequest = z.infer<typeof consentRequestSchema>;

/** What the consent screen shows: who is asking, and where they'll be sent back. */
export const consentInfoSchema = z.object({
  app: connectorAppSchema,
  clientName: z.string(),
  redirectHost: z.string(),
  /** False: the person can't connect yet (e.g. Focus isn't started); `reason` says why. */
  canConnect: z.boolean(),
  reason: z.string().nullable(),
});
export type ConsentInfo = z.infer<typeof consentInfoSchema>;

export const consentBodySchema = consentRequestSchema.extend({ approve: z.boolean() });
export type ConsentBody = z.infer<typeof consentBodySchema>;

/** Where to send the browser next: back to the app with a code (or access_denied). */
export const consentResponseSchema = z.object({ redirectTo: z.string() });
export type ConsentResponse = z.infer<typeof consentResponseSchema>;

/** A connected app, for Me > Connected apps. */
export const connectionSchema = z.object({
  id: idSchema,
  app: connectorAppSchema,
  clientName: z.string(),
  redirectHost: z.string(),
  createdAt: isoDateTimeSchema,
  lastUsedAt: isoDateTimeSchema.nullable(),
});
export type Connection = z.infer<typeof connectionSchema>;

export const connectionListSchema = z.object({ connections: z.array(connectionSchema) });
export type ConnectionList = z.infer<typeof connectionListSchema>;

export const connectionListQuerySchema = z.object({ app: connectorAppSchema });
export const connectionParamsSchema = z.object({ connectionId: idSchema });
