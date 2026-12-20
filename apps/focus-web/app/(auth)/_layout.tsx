import { Redirect, Stack } from "expo-router";
import { rememberedReturnTo } from "../../src/features/connect";
import { useSession } from "../../src/state/AppProvider";

/**
 * Signed-out screens. Anyone already signed in goes to the app, or back to
 * the screen that sent them here (only the Claude consent screen does).
 */
export default function AuthLayout() {
  const { session, loaded } = useSession();
  if (!loaded) return null;
  if (session) return <Redirect href={(rememberedReturnTo() ?? "/") as never} />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
