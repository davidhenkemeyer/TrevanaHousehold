/**
 * Connecting Trevana Focus to Claude: the consent screen's request, where
 * sign-in may send people back to, and the words both screens use. The
 * rules (who may connect, which apps, what the tokens allow) are the API's.
 */
import type { ConsentRequest } from "@trevana/contracts";

/** The MCP endpoint people paste into Claude (Settings > Connectors). */
export function connectorUrl(apiBaseUrl: string): string {
  return `${apiBaseUrl.replace(/\/+$/, "")}/mcp/focus`;
}

/** What a connected Claude can do, as the consent screen lists it. */
export const CONNECTOR_CAN = [
  "See your goals, your progress, and what's on Today",
  "Check off steps and log numbers (weigh-ins, pages, dollars)",
  "Start new goals, and pause, finish, or archive them",
] as const;

/** What it can't. */
export const CONNECTOR_CANNOT = [
  "See what Focus's coach has learned about you",
  "See your password, email, or billing",
] as const;

/** Steps for adding the connector in Claude. */
export const CONNECT_STEPS = [
  "In Claude, open Settings, then Connectors.",
  'Choose "Add custom connector", name it Trevana Focus, and paste the address above.',
  "Claude sends you here to sign in and allow it. Then ask Claude about your goals.",
] as const;

type Params = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

/**
 * The authorization request from the page's query (as the API's
 * /oauth/authorize passed it), or null when it's missing its essentials.
 */
export function consentRequestFrom(params: Params): ConsentRequest | null {
  const clientId = one(params.client_id);
  const redirectUri = one(params.redirect_uri);
  const codeChallenge = one(params.code_challenge);
  if (!clientId || !redirectUri || !codeChallenge || one(params.code_challenge_method) !== "S256") {
    return null;
  }
  const state = one(params.state);
  const scope = one(params.scope);
  const resource = one(params.resource);
  return {
    clientId,
    redirectUri,
    codeChallenge,
    codeChallengeMethod: "S256",
    ...(state !== undefined && { state }),
    ...(scope !== undefined && { scope }),
    ...(resource !== undefined && { resource }),
  };
}

/**
 * Where to go after signing in: only back to the consent screen (a path in
 * this app), never anywhere a crafted link names.
 */
export function safeReturnTo(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/authorize?") && value !== "/authorize") return null;
  if (value.includes("\\") || value.startsWith("//")) return null;
  return value;
}

const RETURN_KEY = "trevana.focus.returnTo";

/**
 * Remembers where to come back to after signing in (this tab only). A query
 * parameter wouldn't survive: the sign-in redirects drop it.
 */
export function rememberReturnTo(path: string): void {
  try {
    globalThis.sessionStorage?.setItem(RETURN_KEY, path);
  } catch {
    // Storage off: they'll land on Today and can start again from Claude.
  }
}

/** The remembered way back (checked), or null. */
export function rememberedReturnTo(): string | null {
  try {
    return safeReturnTo(globalThis.sessionStorage?.getItem(RETURN_KEY) ?? undefined);
  } catch {
    return null;
  }
}

/** Forgets it (the consent screen does, once it's back). */
export function forgetReturnTo(): void {
  try {
    globalThis.sessionStorage?.removeItem(RETURN_KEY);
  } catch {
    // Nothing to forget.
  }
}

/** "Connected Dec 20 · last used today" style line for Me > Connected apps. */
export function connectionLine(
  createdAt: string,
  lastUsedAt: string | null,
  now: Date,
  timeZone?: string,
): string {
  const day = (iso: string) => {
    const date = new Date(iso);
    const options: Intl.DateTimeFormatOptions = {
      month: "short",
      day: "numeric",
      ...(timeZone && { timeZone }),
    };
    const sameDay =
      date.toLocaleDateString("en-US", options) === now.toLocaleDateString("en-US", options);
    return sameDay ? "today" : date.toLocaleDateString("en-US", options);
  };
  const connected = `Connected ${day(createdAt)}`;
  return lastUsedAt ? `${connected} · last used ${day(lastUsedAt)}` : connected;
}
