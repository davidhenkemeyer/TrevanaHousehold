/**
 * Root layout: fonts, app state, and the navigation stack. The (auth) and
 * (app) groups each decide where a signed-out or signed-in user belongs.
 */
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";
import { Unbounded_600SemiBold, Unbounded_700Bold } from "@expo-google-fonts/unbounded";
import { RobotoMono_500Medium } from "@expo-google-fonts/roboto-mono";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { startPwa } from "../src/features/pwa/pwa";
import { AppProvider } from "../src/state/AppProvider";
import { colors } from "../src/theme";

// The service worker and the install dialog listener (see src/features/pwa).
startPwa();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    Unbounded_600SemiBold,
    Unbounded_700Bold,
    RobotoMono_500Medium,
  });
  if (!fontsLoaded && fontError === null) return null;

  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style={colors.dark ? "light" : "dark"} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        />
      </AppProvider>
    </SafeAreaProvider>
  );
}
