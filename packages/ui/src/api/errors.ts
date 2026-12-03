import { ApiError } from "./http";

/** An error from the app itself whose message is written for people (shown as-is). */
export class UserFacingError extends Error {}

/** The API's messages are written for people; show them as-is. Anything else gets a generic line. */
export function errorMessage(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof ApiError || error instanceof UserFacingError) return error.message;
  return "Something went wrong. Please try again.";
}
