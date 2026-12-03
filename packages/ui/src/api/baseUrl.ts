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
