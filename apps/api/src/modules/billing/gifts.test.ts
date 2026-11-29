import type { Plan } from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import { T0, type Session, days, useTestApp } from "../../test/harness.js";
import { createGiftCode } from "./service.js";

describe("gift codes", () => {
  const t = useTestApp();
  const make = (input: Partial<{ days: number; uses: number; expiresAt: Date | null }> = {}) =>
    createGiftCode(
      { db: t.db, now: () => T0 },
      { days: 30, uses: 1, expiresAt: null, note: "test", ...input },
    );
  const redeem = (session: Session, familyId: string, code: string) =>
    t.request("POST", `/v1/families/${familyId}/billing/redeem`, { session, body: { code } });
  const errorCode = (res: { json: () => unknown }) =>
    (res.json() as { error: { code: string } }).error.code;

  async function basicFamily() {
    const mom = await t.signup();
    const family = await t.createFamily(mom, "The Testers", { plan: "BASIC" });
    return { mom, familyId: family.family.id };
  }

  it("gives free Pro for its days, and a second code adds to the first", async () => {
    const { mom, familyId } = await basicFamily();
    const code = await make({ days: 30 });
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    // Typed loosely: lowercase, spaces instead of dashes.
    const res = await redeem(mom, familyId, code.toLowerCase().replaceAll("-", " "));
    expect(res.statusCode).toBe(200);
    expect(res.json<Plan>()).toMatchObject({
      tier: "PRO",
      reason: "SUBSCRIPTION",
      store: "PROMOTIONAL",
      endsAt: new Date(T0.getTime() + days(30)).toISOString(),
      willRenew: false,
    });

    const another = await make({ days: 60 });
    const stacked = await redeem(mom, familyId, another);
    expect(stacked.json<Plan>().endsAt).toBe(new Date(T0.getTime() + days(90)).toISOString());
  });

  it("works once per family, and only as many times as it allows", async () => {
    const code = await make({ uses: 2 });
    const a = await basicFamily();
    const b = await basicFamily();
    const c = await basicFamily();
    expect((await redeem(a.mom, a.familyId, code)).statusCode).toBe(200);
    expect(errorCode(await redeem(a.mom, a.familyId, code))).toBe("GIFT_ALREADY_USED");
    expect((await redeem(b.mom, b.familyId, code)).statusCode).toBe(200);
    expect(errorCode(await redeem(c.mom, c.familyId, code))).toBe("GIFT_CODE_USED_UP");
  });

  it("refuses unknown, malformed, and expired codes", async () => {
    const { mom, familyId } = await basicFamily();
    expect(errorCode(await redeem(mom, familyId, "AAAA-BBBB-CCCC"))).toBe("INVALID_GIFT_CODE");
    expect((await redeem(mom, familyId, "too-short")).statusCode).toBe(400);
    const old = await make({ expiresAt: new Date(T0.getTime() - 1) });
    expect(errorCode(await redeem(mom, familyId, old))).toBe("GIFT_CODE_EXPIRED");
  });

  it("is for parents, and not needed by families who already pay", async () => {
    const { mom, familyId } = await basicFamily();
    const billy = await t.addChild(mom, familyId);
    const kid = await t.switchTo(mom, familyId, billy.id);
    const code = await make();
    expect((await redeem(kid, familyId, code)).statusCode).toBe(403);

    await t.db.subscription.create({
      data: {
        familyId,
        store: "STRIPE",
        expiresAt: new Date(T0.getTime() + days(30)),
        willRenew: true,
        checkedAt: T0,
      },
    });
    expect(errorCode(await redeem(mom, familyId, code))).toBe("ALREADY_SUBSCRIBED");
  });

  it("refuses silly sizes when making one", async () => {
    await expect(make({ days: 0 })).rejects.toThrow(/days/);
    await expect(make({ uses: 0 })).rejects.toThrow(/uses/);
  });
});

describe("gift codes during the trial", () => {
  const t = useTestApp();
  it("start when the trial ends, not on top of it", async () => {
    const mom = await t.signup();
    const family = await t.createFamily(mom, "The Trials", { plan: "TRIAL" });
    const code = await createGiftCode(
      { db: t.db, now: () => T0 },
      { days: 30, uses: 1, expiresAt: null, note: "" },
    );
    const res = await t.request("POST", `/v1/families/${family.family.id}/billing/redeem`, {
      session: mom,
      body: { code },
    });
    // The trial runs 14 days from T0; the gift adds 30 after that.
    expect(res.json<Plan>().endsAt).toBe(new Date(T0.getTime() + days(44)).toISOString());
  });
});
