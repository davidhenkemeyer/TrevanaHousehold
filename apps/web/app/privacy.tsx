/** trevana.app/privacy: the privacy policy (public; Team and Focus link here). */
import { LegalPage } from "../src/features/legal/LegalPage";
import { PRIVACY_POLICY } from "../src/features/legal/content";

export default function Privacy() {
  return (
    <LegalPage document={PRIVACY_POLICY} other={{ href: "/terms", label: "Terms of service" }} />
  );
}
