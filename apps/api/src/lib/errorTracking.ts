/**
 * Error tracking (Sentry), off unless SENTRY_DSN is set. Reports only what
 * we need to fix bugs: unexpected server errors (500s) and failed background
 * jobs, with the route *pattern* (never the full URL, which can carry
 * one-time tokens) and no request bodies, headers, or personal data.
 */
import * as Sentry from "@sentry/node";

let enabled = false;

export function initErrorTracking(options: {
  dsn: string | undefined;
  environment: string;
  release?: string | undefined;
}): void {
  if (!options.dsn) return;
  Sentry.init({
    dsn: options.dsn,
    environment: options.environment,
    ...(options.release && { release: options.release }),
    tracesSampleRate: 0, // errors only, no performance tracing
    // Integrations that read requests could attach URLs or headers; keep only
    // the basics (stack traces, context lines, process info).
    defaultIntegrations: false,
    integrations: [
      Sentry.linkedErrorsIntegration(),
      Sentry.contextLinesIntegration(),
      Sentry.nodeContextIntegration(),
      Sentry.onUncaughtExceptionIntegration(),
      Sentry.onUnhandledRejectionIntegration(),
    ],
  });
  enabled = true;
}

/** Reports an unexpected error. `where` is a route pattern or a job name. */
export function reportError(error: unknown, where: Record<string, string>): void {
  if (!enabled) return;
  Sentry.captureException(error, { tags: where });
}

/** Sends anything queued (call before the process exits). */
export async function flushErrors(): Promise<void> {
  if (enabled) await Sentry.flush(2_000);
}
