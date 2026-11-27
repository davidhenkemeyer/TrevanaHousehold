/**
 * Where the API lives. EXPO_PUBLIC_API_URL sets it for a deployed build
 * (e.g. https://api.trevana.app); in development it's the local API.
 */
export function apiBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  return "http://localhost:3000";
}

/** On a shared device, go back to "Who's using this?" after this much inactivity. */
export const SHARED_DEVICE_IDLE_MS = 2 * 60_000;
