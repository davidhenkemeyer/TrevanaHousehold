/**
 * Signed-in screens. Signed out goes to sign-in; someone who hasn't set up
 * Focus yet (no profile: the 18+ confirmation and time zone) goes to the
 * welcome screen first.
 */
import { Redirect, Stack, usePathname } from "expo-router";
import { useFocusProfile, useSession } from "../../src/state/AppProvider";
import { colors } from "../../src/theme";

export default function AppLayout() {
  const { session, loaded } = useSession();
  const profile = useFocusProfile();
  const pathname = usePathname();

  if (!loaded) return null;
  if (!session) return <Redirect href="/sign-in" />;
  if (profile.isLoading) return null;
  // Change password works without a profile (a reset link can reach anyone).
  if (profile.data === null && pathname !== "/welcome" && pathname !== "/password") {
    return <Redirect href="/welcome" />;
  }
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    />
  );
}
