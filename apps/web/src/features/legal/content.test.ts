import { TRIAL_DAYS } from "@trevana/domain";
import { describe, expect, it } from "vitest";
import { LEGAL_DETAILS, PRIVACY_POLICY, TERMS_OF_SERVICE, unfilledDetails } from "./content";

const allText = (doc: typeof PRIVACY_POLICY) =>
  [
    ...doc.intro,
    ...doc.sections.flatMap((s) => [
      s.heading,
      ...(s.paragraphs ?? []),
      ...(s.bullets ?? []),
      ...(s.after ?? []),
    ]),
  ].join("\n");

describe("the privacy policy and terms", () => {
  it("state the trial the code gives", () => {
    expect(allText(TERMS_OF_SERVICE)).toContain(`${TRIAL_DAYS} days of Pro free`);
  });

  it("say how long proof photos are kept (the API's photoRetentionDays)", () => {
    expect(allText(PRIVACY_POLICY)).toContain("deleted automatically 90 days after");
  });

  it("have no headings repeated (they're list keys)", () => {
    for (const doc of [PRIVACY_POLICY, TERMS_OF_SERVICE]) {
      const headings = doc.sections.map((s) => s.heading);
      expect(new Set(headings).size).toBe(headings.length);
    }
  });

  it("only use placeholders from LEGAL_DETAILS, which lists what's left to fill in", () => {
    const brackets = [PRIVACY_POLICY, TERMS_OF_SERVICE]
      .map(allText)
      .join("\n")
      .match(/\[[^\]]+\]/g);
    const known = new Set<string>(Object.values(LEGAL_DETAILS));
    for (const b of brackets ?? []) expect(known.has(b), b).toBe(true);
    expect(unfilledDetails().length).toBeLessThanOrEqual(4);
  });
});
