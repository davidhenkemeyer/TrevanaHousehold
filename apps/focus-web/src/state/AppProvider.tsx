/**
 * App-wide state for Trevana Focus: the API client, the signed-in session,
 * and the person's Focus profile. Screens use the hooks below.
 *
 * One login for every Trevana app: the API keeps the sign-in as an httpOnly
 * cookie shared by trevana.app, team.trevana.app, and focus.trevana.app. When
 * this app has no session of its own yet, it asks the API with that cookie,
 * so someone already signed in to another Trevana app arrives here signed in.
 */
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AuthResponse } from "@trevana/contracts";
import {
  SessionManager,
  type SessionStorage,
  type StoredSession,
  apiBaseUrl,
  createHttpClient,
  kv,
  persistable,
} from "@trevana/ui/client";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { type Api, createApi } from "../api/endpoints";

const SESSION_KEY = "trevana.focus.session";

/** Nothing secret is stored: the refresh token is a cookie, the access token stays in memory. */
const sessionStorage: SessionStorage = {
  async load() {
    const raw = await kv.get(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  },
  save: (session) => kv.set(SESSION_KEY, JSON.stringify(persistable(session, true))),
  clear: () => kv.remove(SESSION_KEY),
};

interface AppContextValue {
  api: Api;
  manager: SessionManager;
}

const AppContext = createContext<AppContextValue | null>(null);

function createServices() {
  const holder: { api?: Api; adopting: string | null } = { adopting: null };
  const manager = new SessionManager(sessionStorage, (refreshToken) => {
    if (!holder.api) throw new Error("API not ready");
    return holder.api.refresh(refreshToken);
  });
  const api = createApi(
    createHttpClient({
      baseUrl: apiBaseUrl(),
      getAccessToken: () => manager.accessToken() || holder.adopting,
      refreshAccessToken: () => manager.refreshAccessToken(),
      browser: true,
    }),
  );
  holder.api = api;

  /** Starts a session from the shared sign-in cookie, if there is one. */
  async function adoptSharedSession(): Promise<void> {
    try {
      const tokens = await api.refresh();
      holder.adopting = tokens.accessToken;
      const me = await api.me();
      await manager.start({ user: me.user, tokens });
    } catch {
      // Not signed in anywhere: the sign-in screen shows.
    } finally {
      holder.adopting = null;
    }
  }
  return { api, manager, adoptSharedSession };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [{ api, manager, adoptSharedSession }] = useState(createServices);
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } }),
  );
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void (async () => {
      await manager.init();
      if (!manager.current) await adoptSharedSession();
      setReady(true);
    })();
  }, [manager, adoptSharedSession]);

  // A different person means different data: drop everything cached.
  useEffect(() => {
    let userId = manager.current?.user.id;
    return manager.subscribe(() => {
      const next = manager.current?.user.id;
      if (next !== userId) {
        userId = next;
        queryClient.clear();
      }
    });
  }, [manager, queryClient]);

  const value = useMemo(() => ({ api, manager }), [api, manager]);
  if (!ready) return null;
  return (
    <AppContext.Provider value={value}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </AppContext.Provider>
  );
}

function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

export function useApi(): Api {
  return useApp().api;
}

/** The signed-in session (or null), re-rendering when it changes. */
export function useSession() {
  const { api, manager } = useApp();
  const session = useSyncExternalStore(
    (cb) => manager.subscribe(cb),
    () => manager.current,
    () => manager.current,
  );
  const loaded = useSyncExternalStore(
    (cb) => manager.subscribe(cb),
    () => manager.isLoaded,
    () => manager.isLoaded,
  );
  const start = useCallback((auth: AuthResponse) => manager.start(auth), [manager]);
  const signOut = useCallback(async () => {
    await manager.signOut();
    // Ends the shared sign-in too (the API clears the cookie for both apps).
    await api.logout().catch(() => undefined);
  }, [api, manager]);
  return { session, loaded, start, signOut };
}

/** The person's Focus profile (null until they've set Focus up). */
export function useFocusProfile() {
  const api = useApi();
  const { session } = useSession();
  return useQuery({
    queryKey: ["profile", session?.user.id],
    queryFn: () => api.profile(),
    enabled: session !== null,
    select: (r) => r.profile,
  });
}

/** Refreshes everything Focus shows after a change (goals, Today, the profile). */
export function useRefreshFocus() {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
        queryClient.invalidateQueries({ queryKey: ["today"] }),
        queryClient.invalidateQueries({ queryKey: ["goals"] }),
        queryClient.invalidateQueries({ queryKey: ["goal"] }),
      ]),
    [queryClient],
  );
}
