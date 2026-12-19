/** trevana.app for signed-out visitors: the landing page, with the demo family a tap away. */
import { useMutation } from "@tanstack/react-query";
import { LandingPage, errorMessage } from "@trevana/ui";
import { useRouter } from "expo-router";
import { useApi, useSession } from "../../state/AppProvider";
import { LANDING } from "./content";

export function FamilyLanding() {
  const api = useApi();
  const router = useRouter();
  const { start } = useSession();
  // The public demo family (read-only), as on the sign-in screen.
  const demo = useMutation({
    mutationFn: () => api.demoSession(),
    onSuccess: (auth) => start(auth),
  });
  return (
    <LandingPage
      content={LANDING}
      onStart={() => router.push("/sign-up")}
      onSignIn={() => router.push("/sign-in")}
      demo={{
        onPress: () => demo.mutate(),
        loading: demo.isPending,
        error: demo.error ? errorMessage(demo.error) : null,
      }}
      legalBaseUrl=""
    />
  );
}
