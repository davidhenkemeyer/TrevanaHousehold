/**
 * Signed-in screens. Signed out, the front page ("/") is the landing page and
 * anything else goes to sign-in; an invitation opened before
 * signing in goes back to its join page; someone with no workspace yet goes
 * to the welcome screen to create one.
 */
import { Redirect, Stack, usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { TeamLanding } from "../../src/features/landing/TeamLanding";
import { useMyWorkspaces, useSession } from "../../src/state/AppProvider";
import { pendingJoin } from "../../src/state/pendingJoin";
import { colors } from "../../src/theme";

export default function AppLayout() {
  const { session, loaded } = useSession();
  const workspaces = useMyWorkspaces();
  const pathname = usePathname();
  const [join, setJoin] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    void pendingJoin.get().then(setJoin);
  }, []);

  // A tab whose session ends (signed out, or expired) goes to sign-in, not the landing page.
  const hadSession = useRef(false);
  if (session) hadSession.current = true;

  if (!loaded || join === undefined) return null;
  if (!session && !join)
    return pathname === "/" && !hadSession.current ? <TeamLanding /> : <Redirect href="/sign-in" />;
  if (!session) return <Redirect href="/sign-in" />;
  if (join) return <Redirect href={`/join/${join}`} />;
  if (workspaces.isLoading) return null;
  const none = (workspaces.data?.workspaces.length ?? 0) === 0;
  // Change password works without a workspace (a reset link can reach anyone).
  if (none && pathname !== "/welcome" && pathname !== "/password") {
    return <Redirect href="/welcome" />;
  }
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    />
  );
}
