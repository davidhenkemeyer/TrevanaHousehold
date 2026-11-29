/**
 * Where the API lives. EXPO_PUBLIC_API_URL sets it for a deployed build
 * (e.g. https://api.trevana.app), or "same-origin" when the API is served
 * from the web app's own address under /v1 (the self-hosted setup in
 * deploy/selfhost, so one build works at any hostname). In development it's
 * the local API.
 */
export function apiBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv === "same-origin") return globalThis.location?.origin ?? "";
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  return "http://localhost:3000";
}

/** On a shared device, go back to "Who's using this?" after this much inactivity. */
export const SHARED_DEVICE_IDLE_MS = 2 * 60_000;
