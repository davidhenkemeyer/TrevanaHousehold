/**
 * Signed-in screens. Signed out goes to sign-in; an invitation opened before
 * signing in goes back to its join page; someone with no workspace yet goes
 * to the welcome screen to create one.
 */
import { Redirect, Stack, usePathname } from "expo-router";
import { useEffect, useState } from "react";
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

  if (!loaded || join === undefined) return null;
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
