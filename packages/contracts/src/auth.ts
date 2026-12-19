import { FEEDBACK_KINDS, FEEDBACK_MAX_LENGTH } from "@trevana/domain";
import { z } from "zod";
import {
  avatarColorSchema,
  displayNameSchema,
  emailSchema,
  idSchema,
  isoDateTimeSchema,
  passwordSchema,
  roleSchema,
} from "./common.js";

/** Which Trevana web app a request comes from, so emails name it and links open it. */
export const appSchema = z.enum(["family", "team", "focus"]);
export type AppName = z.infer<typeof appSchema>;

export const signupBodySchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  /** The app signed up from: the welcome email names it and links to it (Family by default). */
  app: appSchema.optional(),
});
export type SignupBody = z.infer<typeof signupBodySchema>;

export const loginBodySchema = z.strictObject({
  email: emailSchema,
  // Not passwordSchema: never tell a caller their password breaks today's rules.
  password: z.string().min(1).max(128),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

/**
 * Native apps send the refresh token in the body. The web app sends none: its
 * token is in an httpOnly cookie (with the `X-Trevana-Client: web` header).
 */
export const refreshBodySchema = z.strictObject({
  refreshToken: z.string().min(1).max(200).optional(),
});
export type RefreshBody = z.infer<typeof refreshBodySchema>;

export const tokensSchema = z.object({
  /** Short-lived JWT; send as `Authorization: Bearer <token>`. */
  accessToken: z.string(),
  accessTokenExpiresAt: isoDateTimeSchema,
  /**
   * Long-lived, single-use; exchange at /v1/auth/refresh for a new pair.
   * Absent for the web app, which gets it as an httpOnly cookie instead.
   */
  refreshToken: z.string().optional(),
  refreshTokenExpiresAt: isoDateTimeSchema,
});
export type Tokens = z.infer<typeof tokensSchema>;

export const userSchema = z.object({
  id: idSchema,
  /** Null for kid profiles, which sign in by PIN on a family device. */
  email: z.string().nullable(),
  /** Whether the email address is confirmed (daily emails go only to confirmed ones). */
  emailVerified: z.boolean(),
  /** The public demo: read-only, rebuilt every night. */
  isDemo: z.boolean(),
  displayName: z.string(),
  avatarColor: z.string(),
});
export type User = z.infer<typeof userSchema>;

export const authResponseSchema = z.object({ user: userSchema, tokens: tokensSchema });
export type AuthResponse = z.infer<typeof authResponseSchema>;

/**
 * A one-tap link from an email or text (https://trevana.app/go/<token>). The
 * web app posts the token; the API signs the person in and says which
 * screen to open.
 */
export const redeemLinkBodySchema = z.strictObject({
  token: z.string().min(20).max(200),
});
export type RedeemLinkBody = z.infer<typeof redeemLinkBodySchema>;

export const redeemLinkResponseSchema = z.object({
  user: userSchema,
  /**
   * A new session. Absent when the caller was already signed in as this
   * person and the link was used or expired: the app just opens `path`.
   */
  tokens: tokensSchema.optional(),
  /** The app screen to open, e.g. "/" or "/review". */
  path: z.string(),
});
export type RedeemLinkResponse = z.infer<typeof redeemLinkResponseSchema>;

/** "Email me a sign-in link". Always answered 202, whether or not the email has an account. */
export const emailLinkBodySchema = z.strictObject({ email: emailSchema });
export type EmailLinkBody = z.infer<typeof emailLinkBodySchema>;

/** "Forgot your password?". Always answered 202; `app` defaults to Family. */
export const passwordResetBodySchema = z.strictObject({
  email: emailSchema,
  app: appSchema.optional(),
});
export type PasswordResetBody = z.infer<typeof passwordResetBodySchema>;

export const meResponseSchema = z.object({
  user: userSchema,
  memberships: z.array(
    z.object({
      membershipId: idSchema,
      familyId: idSchema,
      familyName: z.string(),
      role: roleSchema,
    }),
  ),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

export const updateMeBodySchema = z
  .strictObject({ displayName: displayNameSchema, avatarColor: avatarColorSchema })
  .partial();
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

/**
 * GET /v1/auth/password: what changing the password needs right now. The
 * current password is skipped only just after signing in from an emailed
 * link (the "forgot my password" path); the app shows the field from this.
 */
export const passwordStatusSchema = z.object({
  /** False for a kid profile without its own login: there's no password to change. */
  hasPassword: z.boolean(),
  needsCurrentPassword: z.boolean(),
});
export type PasswordStatus = z.infer<typeof passwordStatusSchema>;

/** POST /v1/auth/password. Signs out every other session. */
export const changePasswordBodySchema = z.strictObject({
  currentPassword: z.string().min(1).max(128).optional(),
  newPassword: passwordSchema,
  /** Native clients: their refresh token, so their own session stays signed in. */
  refreshToken: refreshBodySchema.shape.refreshToken,
  /** The app it's changed from: the notice email names it and links to it. */
  app: appSchema.optional(),
});
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;

/** POST /v1/feedback (Me > Send feedback). */
export const sendFeedbackBodySchema = z.strictObject({
  kind: z.enum(FEEDBACK_KINDS),
  message: z.string().trim().min(1, "Write a message first").max(FEEDBACK_MAX_LENGTH),
});
export type SendFeedbackBody = z.infer<typeof sendFeedbackBodySchema>;

/** "sent": emailed to the team; "saved": kept, but email isn't available right now. */
export const sendFeedbackResponseSchema = z.object({ status: z.enum(["sent", "saved"]) });
export type SendFeedbackResponse = z.infer<typeof sendFeedbackResponseSchema>;
