import { describe, expect, it } from "vitest";
import { TERMS_OF_SERVICE } from "../legal/content";
import { LANDING, PRO_MONTHLY, PRO_YEARLY } from "./content";

/** Every sentence of the terms, to look prices up in. */
const terms = TERMS_OF_SERVICE.sections
  .flatMap((s) => [...(s.paragraphs ?? []), ...(s.bullets ?? [])])
  .join("\n");

describe("the landing page", () => {
  it("states the same Pro prices as the terms of service", () => {
    expect(terms).toContain(
      `Trevana Family Pro costs ${PRO_MONTHLY} a month or ${PRO_YEARLY} a year`,
    );
    const pro = LANDING.plans.find((p) => p.name === "Pro");
    expect(pro?.price).toBe(PRO_MONTHLY);
    expect(pro?.note).toContain(PRO_YEARLY);
  });

  it("builds Basic's lines from the plan limits", () => {
    const basic = LANDING.plans.find((p) => p.name === "Basic");
    expect(basic?.features).toContain("2 parents and 2 kids");
    expect(basic?.features).toContain("20 starter chores");
    expect(basic?.features).toContain("7 days of history");
  });

  it("points at screenshots and a video served from /landing/", () => {
    for (const f of LANDING.features) expect(f.image).toMatch(/^\/landing\/.+\.jpg$/);
    expect(LANDING.video.src).toBe("/landing/trevana-family.mp4");
  });
});
