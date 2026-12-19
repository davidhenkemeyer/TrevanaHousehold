/** focus.trevana.app for signed-out visitors: the landing page. */
import { LEGAL_BASE_URL, LandingPage } from "@trevana/ui";
import { useRouter } from "expo-router";
import { LANDING } from "./content";

export function FocusLanding() {
  const router = useRouter();
  return (
    <LandingPage
      content={LANDING}
      onStart={() => router.push("/sign-up")}
      onSignIn={() => router.push("/sign-in")}
      legalBaseUrl={LEGAL_BASE_URL}
    />
  );
}
