/**
 * Claude through the official Anthropic SDK.
 *
 *   - Model: Claude Opus 5.5 (COACH_MODEL), with adaptive thinking and the
 *     effort each call asks for.
 *   - Structured output: the caller's Zod schema becomes the output format, so
 *     the answer is JSON in that shape (the caller still checks it).
 *   - Prompt caching: the instructions, then the person's context, each end a
 *     cached block, so a conversation's turns re-read them cheaply.
 *   - Streamed, then collected with finalMessage(), so long answers don't hit
 *     request timeouts.
 * Errors carry only the status and the SDK's error type, never message text.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { COACH_MODEL } from "@trevana/focus-domain";
import { type Ai, type AiRequest, type AiResult, AiUnavailableError } from "./types.js";

/** Room for thinking plus the answer; coach answers themselves are short. */
// A coach answer, thinking included, needs far less; the cap bounds a runaway answer's cost ($0.16).
const MAX_TOKENS = 8_000;

export function createAnthropicAi(options: { apiKey: string }): Ai {
  const client = new Anthropic({
    apiKey: options.apiKey,
    // The SDK retries connection errors, 429s and 5xx itself.
    maxRetries: 2,
    timeout: 120_000,
  });

  return {
    available: true,
    async complete(request: AiRequest): Promise<AiResult> {
      let message: Anthropic.Message;
      try {
        const stream = client.messages.stream({
          model: COACH_MODEL,
          max_tokens: MAX_TOKENS,
          thinking: { type: "adaptive" },
          output_config: { effort: request.effort, format: zodOutputFormat(request.schema) },
          system: [
            { type: "text", text: request.system, cache_control: { type: "ephemeral" } },
            { type: "text", text: request.context, cache_control: { type: "ephemeral" } },
          ],
          messages: request.messages.map((m) => ({ role: m.role, content: m.text })),
        });
        message = await stream.finalMessage();
      } catch (error) {
        if (error instanceof Anthropic.APIError) {
          throw new AiUnavailableError(
            `The model call failed (${error.status ?? "no response"}, ${error.name})`,
            error.status,
          );
        }
        throw error;
      }

      const text = message.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("");
      let output: unknown = null;
      if (message.stop_reason === "end_turn" && text) {
        try {
          output = JSON.parse(text);
        } catch {
          output = null;
        }
      }
      return {
        output,
        text,
        stopReason: message.stop_reason ?? "unknown",
        model: message.model,
        usage: {
          inputTokens: message.usage.input_tokens,
          outputTokens: message.usage.output_tokens,
          cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
          cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
        },
      };
    },
  };
}
