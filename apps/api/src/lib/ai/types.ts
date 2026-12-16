/**
 * The AI model, behind an interface so the API stays testable (Trevana Focus's
 * coach; docs/trevana-focus.md, "The AI coach"):
 *   - anthropic.ts: Claude, through the official SDK;
 *   - fake.ts: scripted answers for tests (`t.ai`), so CI never calls the model.
 * Without ANTHROPIC_API_KEY the coach isn't available (`available: false`)
 * and the app hides it.
 *
 * Callers get the model's structured output as plain JSON (`output`) and must
 * check it against their own schema and rules: nothing the model says is
 * trusted as-is.
 */
import type { AiUsage } from "@trevana/focus-domain";
import type { z } from "zod";

export interface AiMessage {
  role: "user" | "assistant";
  text: string;
}

export interface AiRequest {
  /** What the call is for, in logs and error reports ("focus-setup"). */
  purpose: string;
  /** Instructions that rarely change: cached first. */
  system: string;
  /** About this person (their profile, today's date): cached second. */
  context: string;
  messages: AiMessage[];
  /** The JSON the model must answer with. */
  schema: z.ZodType;
  effort: "low" | "medium" | "high";
}

export interface AiResult {
  /** The answer's JSON, or null when there was none (a refusal, a cut-off answer). */
  output: unknown;
  /** The answer as text (what to show the model again on a retry). */
  text: string;
  /** Why the model stopped ("end_turn", "refusal", "max_tokens", ...). */
  stopReason: string;
  model: string;
  usage: AiUsage;
}

export interface Ai {
  /** Whether a model is set up at all. */
  readonly available: boolean;
  /**
   * One answer from the model. Throws AiUnavailableError when the model can't
   * be reached or is overloaded (after the SDK's own retries).
   */
  complete(request: AiRequest): Promise<AiResult>;
}

/** The model couldn't answer now: try again later. Carries no message text. */
export class AiUnavailableError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AiUnavailableError";
  }
}

/** No model is set up (no ANTHROPIC_API_KEY). */
export const unavailableAi: Ai = {
  available: false,
  complete: () =>
    Promise.reject(new AiUnavailableError("The AI coach isn't set up on this server")),
};
