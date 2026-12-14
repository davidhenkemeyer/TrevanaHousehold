/** trevana.app/terms: the terms of service (public; Team and Focus link here). */
import { LegalPage } from "../src/features/legal/LegalPage";
import { TERMS_OF_SERVICE } from "../src/features/legal/content";

export default function Terms() {
  return (
    <LegalPage document={TERMS_OF_SERVICE} other={{ href: "/privacy", label: "Privacy policy" }} />
  );
}
