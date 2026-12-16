/**
 * A scripted model for tests (`t.ai`): queue the answers a test expects with
 * `reply(...)`, then look at `calls` to see what was asked. With nothing
 * queued, a call fails as if the model were down.
 */
import type { AiUsage } from "@trevana/focus-domain";
import { type Ai, type AiRequest, type AiResult, AiUnavailableError } from "./types.js";

export const FAKE_USAGE: AiUsage = {
  inputTokens: 1000,
  outputTokens: 200,
  cacheWriteTokens: 0,
  cacheReadTokens: 3000,
};

export interface FakeAi extends Ai {
  available: boolean;
  /** Every request made, in order. */
  readonly calls: AiRequest[];
  /** Queues the next answer's JSON (or a refusal, with `{ refusal: true }`). */
  reply(output: unknown, options?: { refusal?: boolean }): void;
  /** Makes the next call fail as if the model were overloaded. */
  failNext(): void;
  reset(): void;
}

type Scripted = { kind: "answer"; output: unknown; refusal: boolean } | { kind: "fail" };

export function createFakeAi(): FakeAi {
  const queue: Scripted[] = [];
  const calls: AiRequest[] = [];
  const fake: FakeAi = {
    available: true,
    calls,
    reply(output, options = {}) {
      queue.push({ kind: "answer", output, refusal: options.refusal ?? false });
    },
    failNext() {
      queue.push({ kind: "fail" });
    },
    reset() {
      queue.length = 0;
      calls.length = 0;
      fake.available = true;
    },
    async complete(request): Promise<AiResult> {
      calls.push(request);
      const next = queue.shift();
      if (!next || next.kind === "fail")
        throw new AiUnavailableError("The fake model is down", 529);
      if (next.refusal) {
        return {
          output: null,
          text: "",
          stopReason: "refusal",
          model: "claude-opus-5-5",
          usage: FAKE_USAGE,
        };
      }
      return {
        output: next.output,
        text: JSON.stringify(next.output),
        stopReason: "end_turn",
        model: "claude-opus-5-5",
        usage: FAKE_USAGE,
      };
    },
  };
  return fake;
}
