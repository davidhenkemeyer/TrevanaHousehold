import type {
  Instance,
  LedgerPage,
  Member,
  Plan,
  RewardsSummary,
  SubmitResponse,
} from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import { planAllFamilies } from "../../jobs/planning.js";
import { FAKE_WEBHOOK_SIGNATURE } from "../../test/fakeBilling.js";
import { T0, type Session, days, useTestApp } from "../../test/harness.js";
import { grantPro } from "../billing/service.js";

describe("plans", () => {
  const t = useTestApp();
  const f = (familyId: string, path = "") => `/v1/families/${familyId}${path}`;

  async function family(plan: "PRO" | "TRIAL" | "BASIC", basicTerms?: number) {
    const mom = await t.signup({ displayName: "Mom" });
    const created = await t.createFamily(mom, "The Testers", {
      plan,
      ...(basicTerms !== undefined && { basicTerms }),
    });
    return { mom, familyId: created.family.id, created };
  }

  async function planOf(session: Session, familyId: string): Promise<Plan> {
    const res = await t.request("GET", f(familyId), { session });
    expect(res.statusCode).toBe(200);
    return res.json<{ family: { plan: Plan } }>().family.plan;
  }

  function expectPro(res: { statusCode: number; json: () => unknown }, feature: string) {
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: { code: "PRO_REQUIRED", details: { feature } } });
  }

  describe("the trial", () => {
    it("gives every new family 30 days of Pro, then Basic", async () => {
      const { mom, familyId, created } = await family("TRIAL");
      expect(created.family.plan).toMatchObject({
        tier: "PRO",
        reason: "TRIAL",
        endsAt: new Date(T0.getTime() + days(30)).toISOString(),
        trialUsed: false,
        features: { photos: true, money: true, textMessages: true },
        limits: { maxKids: null },
      });

      t.advance(days(30));
      const later = await t.refresh(mom);
      expect(await planOf(later, familyId)).toMatchObject({
        tier: "BASIC",
        reason: null,
        endsAt: null,
        trialUsed: true,
        features: { photos: false, money: false, badges: false, fullStarterList: false },
        limits: { maxParents: 2, maxKids: 2, historyDays: 7 },
      });
    });

    it("reminds the parents once, 3 days before the trial ends, unless they subscribed", async () => {
      const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };
      const { familyId } = await family("TRIAL");
      const { familyId: paidId } = await family("TRIAL");
      await t.db.subscription.create({
        data: { familyId: paidId, expiresAt: new Date(T0.getTime() + days(40)), checkedAt: T0 },
      });
      const reminders = () =>
        t.db.notification.findMany({
          where: { type: "TRIAL_ENDING" },
          select: { familyId: true, title: true },
        });

      await planAllFamilies({ db: t.db, now: () => new Date(T0.getTime() + days(26)) }, quiet);
      expect(await reminders()).toEqual([]);
      const at = () => new Date(T0.getTime() + days(27) + 60_000);
      await planAllFamilies({ db: t.db, now: at }, quiet);
      await planAllFamilies({ db: t.db, now: at }, quiet);
      expect(await reminders()).toEqual([{ familyId, title: "Your Pro trial ends in 3 days" }]);
    });
  });

  describe("Basic limits", () => {
    it("fits 2 kids; a 3rd needs Pro", async () => {
      const { mom, familyId } = await family("BASIC");
      for (const name of ["A", "B"]) await t.addChild(mom, familyId, { displayName: name });
      const third = await t.request("POST", f(familyId, "/children"), {
        session: mom,
        body: { displayName: "C" },
      });
      expectPro(third, "extraMembers");
      expect(third.json()).toMatchObject({
        error: { message: expect.stringContaining("up to 2 parents and 2 kids") },
      });
      expect((await planOf(mom, familyId)).limits).toEqual({
        maxParents: 2,
        maxKids: 2,
        historyDays: 7,
      });
    });

    it("keeps the first Basic (3 kids, 30 days) for families made before it changed", async () => {
      const { mom, familyId } = await family("BASIC", 1);
      for (const name of ["A", "B", "C"]) await t.addChild(mom, familyId, { displayName: name });
      const fourth = await t.request("POST", f(familyId, "/children"), {
        session: mom,
        body: { displayName: "D" },
      });
      expectPro(fourth, "extraMembers");
      expect(fourth.json()).toMatchObject({
        error: { message: expect.stringContaining("up to 2 parents and 3 kids") },
      });
      const plan = await planOf(mom, familyId);
      expect(plan.limits).toEqual({ maxParents: 2, maxKids: 3, historyDays: 30 });
      expect(plan.features).toMatchObject({ badges: true, fullStarterList: true, photos: false });
    });

    it("offers Basic 20 starter chores, and the first Basic and Pro all of them", async () => {
      type List = { rooms: { chores: { id: string; suggested: boolean; proOnly: boolean }[] }[] };
      const all = async (session: Session, familyId: string) =>
        (await t.request("GET", f(familyId, "/starter-chores"), { session }))
          .json<List>()
          .rooms.flatMap((r) => r.chores);

      const basic = await family("BASIC");
      const list = await all(basic.mom, basic.familyId);
      expect(list).toHaveLength(56);
      expect(list.filter((c) => !c.proOnly)).toHaveLength(20);
      const locked = list.find((c) => c.proOnly)!;
      const open = list.find((c) => !c.proOnly)!;
      expectPro(
        await t.request("POST", f(basic.familyId, "/starter-chores"), {
          session: basic.mom,
          body: { templateIds: [open.id, locked.id] },
        }),
        "fullStarterList",
      );
      const added = await t.request("POST", f(basic.familyId, "/starter-chores"), {
        session: basic.mom,
        body: { templateIds: [open.id] },
      });
      expect(added.statusCode).toBe(201);

      for (const terms of [1, undefined]) {
        const other = await family(terms === 1 ? "BASIC" : "PRO", terms);
        expect((await all(other.mom, other.familyId)).some((c) => c.proOnly)).toBe(false);
      }
    });

    it("fits a second parent; a third needs Pro, when inviting and when accepting", async () => {
      const { mom, familyId } = await family("BASIC");
      const invite = (email: string) =>
        t.request("POST", f(familyId, "/invites"), {
          session: mom,
          body: { email, role: "PARENT" },
        });
      const dadInvite = await invite("dad@example.com");
      expect(dadInvite.statusCode).toBe(201);
      const grandmaInvite = await invite("grandma@example.com");
      expect(grandmaInvite.statusCode).toBe(201);

      // Dad joins: two parents now.
      const dad = await t.signup({ email: "dad@example.com" });
      const dadToken = dadInvite.json<{ token: string }>().token;
      const joined = await t.request("POST", "/v1/invites/accept", {
        session: dad,
        body: { token: dadToken },
      });
      expect(joined.statusCode).toBe(200);

      // Grandma's invite was sent while there was room; accepting it now doesn't fit.
      const grandma = await t.signup({ email: "grandma@example.com" });
      const grandmaToken = grandmaInvite.json<{ token: string }>().token;
      const late = await t.request("POST", "/v1/invites/accept", {
        session: grandma,
        body: { token: grandmaToken },
      });
      expectPro(late, "extraMembers");
      expectPro(await invite("uncle@example.com"), "extraMembers");
    });

    it("keeps photos, the job board, money, the catalog, and the goal for Pro", async () => {
      const { mom, familyId } = await family("BASIC");
      const chore = (body: Record<string, unknown>) =>
        t.request("POST", f(familyId, "/chores"), {
          session: mom,
          body: {
            name: "Dishes",
            effortMinutes: 10,
            recurrence: { freq: "DAILY", startDate: "2026-11-10" },
            deadlineMinutes: 720,
            assignMode: "AUTO",
            ...body,
          },
        });
      expectPro(await chore({ requiresPhoto: true }), "photos");
      expectPro(await chore({ assignMode: "OPEN" }), "jobBoard");
      expect((await chore({})).statusCode).toBe(201);
      expectPro(
        await t.request("PATCH", f(familyId), { session: mom, body: { rewardCurrency: "MONEY" } }),
        "money",
      );
      // Points are free.
      const points = await t.request("PATCH", f(familyId), {
        session: mom,
        body: { rewardCurrency: "POINTS" },
      });
      expect(points.statusCode).toBe(200);
      expectPro(
        await t.request("POST", f(familyId, "/reward-items"), {
          session: mom,
          body: { name: "Screen time", cost: 50 },
        }),
        "catalog",
      );
      expectPro(
        await t.request("POST", f(familyId, "/goal"), {
          session: mom,
          body: { name: "Pizza night", targetXp: 500 },
        }),
        "familyGoal",
      );
    });

    it("lets a parent turn a Pro setting off, but not on", async () => {
      const { mom, familyId } = await family("TRIAL");
      const chore = await t.createChore(mom, familyId, { requiresPhoto: true });
      t.advance(days(31));
      const later = await t.refresh(mom);
      const on = await t.request("PATCH", f(familyId, `/chores/${chore.id}`), {
        session: later,
        body: { requiresPhoto: true },
      });
      expectPro(on, "photos");
      const off = await t.request("PATCH", f(familyId, `/chores/${chore.id}`), {
        session: later,
        body: { requiresPhoto: false },
      });
      expect(off.statusCode).toBe(200);
    });
  });

  describe("after Pro ends", () => {
    /** A trial family with money, a photo chore for Billy, then the trial runs out. */
    async function lapsed(options: { basicTerms?: number; goal?: boolean } = {}) {
      const { mom, familyId } = await family("TRIAL", options.basicTerms);
      const billy = await t.addChild(mom, familyId, { displayName: "Billy" });
      const money = await t.request("PATCH", f(familyId), {
        session: mom,
        body: { rewardCurrency: "MONEY" },
      });
      expect(money.statusCode).toBe(200);
      await t.createChore(mom, familyId, {
        name: "Make the bed",
        assignMode: "FIXED",
        eligibleMembershipIds: [billy.id],
        requiresPhoto: true,
        rewardAmount: 100,
      });
      if (options.goal) {
        const goal = await t.request("POST", f(familyId, "/goal"), {
          session: mom,
          body: { name: "Pizza night", targetXp: 10 },
        });
        expect(goal.statusCode).toBe(201);
      }
      t.advance(days(31));
      const parent = await t.refresh(mom);
      // Plan the new day (the planning job does this every night).
      await t.request("POST", f(familyId, "/schedule/replan"), { session: parent });
      const kid = await t.switchTo(parent, familyId, billy.id);
      return { mom: parent, familyId, billy, kid };
    }

    const todayFor = async (session: Session, familyId: string) => {
      const item = (await t.agenda(session, familyId)).items.find(
        (i) => i.choreName === "Make the bed",
      );
      if (!item) throw new Error("no chore today");
      return item;
    };

    async function approveToday(kid: Session, mom: Session, familyId: string) {
      const today = await todayFor(kid, familyId);
      const submitted = await t.request("POST", f(familyId, `/instances/${today.id}/submissions`), {
        session: kid,
        body: {},
      });
      const submissionId = submitted.json<SubmitResponse>().submission.id;
      const approved = await t.request("POST", f(familyId, `/submissions/${submissionId}/review`), {
        session: mom,
        body: { action: "APPROVE" },
      });
      expect(approved.statusCode).toBe(200);
    }

    type ProgressBody = {
      members: { member: { membershipId: string }; xp: number; badges: { key: string }[] }[];
      goal: { progressXp: number; reachedAt: string | null } | null;
    };
    const progressOf = async (session: Session, familyId: string) =>
      (await t.request("GET", f(familyId, "/progress"), { session })).json<ProgressBody>();

    it("awards no new badges and hides the family goal, keeping both for Pro", async () => {
      const { mom, familyId, billy, kid } = await lapsed({ goal: true });
      await approveToday(kid, mom, familyId);
      let progress = await progressOf(mom, familyId);
      const row = progress.members.find((m) => m.member.membershipId === billy.id);
      expect(row?.xp).toBeGreaterThan(0);
      expect(row?.badges).toEqual([]);
      expect(progress.goal).toBeNull();
      expect(
        (await t.db.familyGoal.findFirstOrThrow({ where: { familyId } })).reachedAt,
      ).toBeNull();

      // Pro again: the goal is back with all the XP since it started.
      await grantPro(t.deps(), familyId, new Date("2100-01-01T00:00:00Z"));
      progress = await progressOf(mom, familyId);
      expect(progress.goal?.progressXp).toBeGreaterThanOrEqual(10);
    });

    it("keeps awarding badges on the first Basic", async () => {
      const { mom, familyId, billy, kid } = await lapsed({ basicTerms: 1 });
      await approveToday(kid, mom, familyId);
      const row = (await progressOf(mom, familyId)).members.find(
        (m) => m.member.membershipId === billy.id,
      );
      expect(row?.badges.map((b) => b.key)).toContain("FIRST_CHORE");
    });

    it("stops asking for photos and keeps the setting", async () => {
      const { mom, familyId, kid } = await lapsed();
      const today: Instance = await todayFor(kid, familyId);
      expect(today.requiresPhoto).toBe(false);
      const done = await t.request("POST", f(familyId, `/instances/${today.id}/submissions`), {
        session: kid,
        body: {},
      });
      expect(done.statusCode).toBe(201);
      const chores = await t.request("GET", f(familyId, "/chores"), { session: mom });
      expect(chores.json<{ chores: { requiresPhoto: boolean }[] }>().chores[0]?.requiresPhoto).toBe(
        true,
      );
    });

    it("stops paying money but still gives XP, and payouts still work", async () => {
      const { mom, familyId, billy, kid } = await lapsed();
      const today = await todayFor(kid, familyId);
      const submitted = await t.request("POST", f(familyId, `/instances/${today.id}/submissions`), {
        session: kid,
        body: {},
      });
      const submissionId = submitted.json<SubmitResponse>().submission.id;
      const approved = await t.request("POST", f(familyId, `/submissions/${submissionId}/review`), {
        session: mom,
        body: { action: "APPROVE" },
      });
      expect(approved.statusCode).toBe(200);

      const summary = await t.request("GET", f(familyId, "/rewards"), { session: mom });
      const row = summary
        .json<RewardsSummary>()
        .members.find((m) => m.member.membershipId === billy.id);
      expect(row?.balance).toBe(0);
      expect(row?.pending).toBe(0);
      const progress = await t.request("GET", f(familyId, "/progress"), { session: kid });
      expect(JSON.stringify(progress.json())).toMatch(/"xp":\s*1\d/);

      // Settling an old balance is always possible.
      const payout = await t.request("POST", f(familyId, "/rewards/payouts"), {
        session: mom,
        body: { memberId: billy.id, amount: 100, currencyCode: "USD" },
      });
      expect(payout.statusCode).toBe(201);
    });

    it("hides history older than 7 days (30 on the first Basic), but balances count everything", async () => {
      const recent = await family("BASIC");
      const kid: Member = await t.addChild(recent.mom, recent.familyId, { displayName: "Kid" });
      await t.request("PATCH", f(recent.familyId), {
        session: recent.mom,
        body: { rewardCurrency: "POINTS" },
      });
      await t.request("POST", f(recent.familyId, "/rewards/corrections"), {
        session: recent.mom,
        body: { memberId: kid.id, currency: "POINTS", amount: 5, note: "Starting points" },
      });

      const { mom, familyId } = await family("BASIC", 1);
      const billy: Member = await t.addChild(mom, familyId, { displayName: "Billy" });
      await t.request("PATCH", f(familyId), { session: mom, body: { rewardCurrency: "POINTS" } });
      const fix = await t.request("POST", f(familyId, "/rewards/corrections"), {
        session: mom,
        body: { memberId: billy.id, currency: "POINTS", amount: 40, note: "Starting points" },
      });
      expect(fix.statusCode).toBe(201);
      t.advance(days(8));
      // 8 days on: gone on today's Basic, kept on the first Basic.
      const recentLater = await t.refresh(recent.mom);
      const recentLedger = await t.request(
        "GET",
        f(recent.familyId, `/rewards/ledger?memberId=${kid.id}`),
        { session: recentLater },
      );
      expect(recentLedger.json<LedgerPage>().items).toEqual([]);
      const firstLater = await t.refresh(mom);
      const kept = await t.request("GET", f(familyId, `/rewards/ledger?memberId=${billy.id}`), {
        session: firstLater,
      });
      expect(kept.json<LedgerPage>().items).toHaveLength(1);

      t.advance(days(23));
      const later = await t.refresh(firstLater);
      const ledger = await t.request("GET", f(familyId, `/rewards/ledger?memberId=${billy.id}`), {
        session: later,
      });
      expect(ledger.json<LedgerPage>().items).toEqual([]);
      const summary = await t.request("GET", f(familyId, "/rewards"), { session: later });
      const row = summary
        .json<RewardsSummary>()
        .members.find((m) => m.member.membershipId === billy.id);
      expect(row?.balance).toBe(40);
    });
  });

  describe("subscriptions (Stripe)", () => {
    const pro = {
      expiresAt: new Date(T0.getTime() + days(30)),
      productId: "price_monthly",
      willRenew: true,
    };
    const checkout = (session: Session, familyId: string, interval = "year") =>
      t.request("POST", f(familyId, "/billing/checkout"), { session, body: { interval } });
    const webhook = (customer: string | null, signature = FAKE_WEBHOOK_SIGNATURE) =>
      t.app.inject({
        method: "POST",
        url: "/v1/billing/stripe",
        headers: { "content-type": "application/json", "stripe-signature": signature },
        payload: JSON.stringify({
          type: "customer.subscription.updated",
          data: { object: { customer } },
        }),
      });

    it("shows the prices", async () => {
      const { mom } = await family("BASIC");
      const res = await t.request("GET", "/v1/billing/prices", { session: mom });
      expect(res.json()).toEqual({
        available: true,
        monthly: { amount: 499, currency: "usd", interval: "month" },
        yearly: { amount: 3499, currency: "usd", interval: "year" },
      });
    });

    it("sends a parent to Checkout, with one Stripe customer per family", async () => {
      const { mom, familyId } = await family("BASIC");
      const res = await checkout(mom, familyId);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ url: "https://checkout.stripe.test/c/cus_test1/year" });
      expect(t.billing.customers).toEqual([
        { id: "cus_test1", familyId, familyName: "The Testers", email: mom.user.email },
      ]);
      expect(t.billing.checkouts[0]).toMatchObject({
        familyId,
        interval: "year",
        successUrl: "http://localhost:8081/pro?checkout=done",
      });
      // A second try (say, monthly) reuses the customer.
      await checkout(mom, familyId, "month");
      expect(t.billing.customers).toHaveLength(1);
    });

    it("is for parents only", async () => {
      const { mom, familyId } = await family("BASIC");
      const billy = await t.addChild(mom, familyId, { displayName: "Billy" });
      const kid = await t.switchTo(mom, familyId, billy.id);
      expect((await checkout(kid, familyId)).statusCode).toBe(403);
      const res = await t.request("POST", f(familyId, "/billing/refresh"), { session: kid });
      expect(res.statusCode).toBe(403);
    });

    it("confirms with Stripe when the parent comes back, then offers the portal instead", async () => {
      const { mom, familyId } = await family("BASIC");
      // No customer yet: nothing to manage.
      const early = await t.request("POST", f(familyId, "/billing/portal"), { session: mom });
      expect(early.statusCode).toBe(404);

      await checkout(mom, familyId);
      t.billing.subscriptions.set("cus_test1", pro);
      const res = await t.request("POST", f(familyId, "/billing/refresh"), { session: mom });
      expect(res.json<Plan>()).toMatchObject({
        tier: "PRO",
        reason: "SUBSCRIPTION",
        endsAt: pro.expiresAt.toISOString(),
        willRenew: true,
        store: "STRIPE",
      });
      expect(t.billing.lookups).toEqual(["cus_test1"]);
      // A 4th kid fits now.
      for (const name of ["A", "B", "C", "D"]) {
        await t.addChild(mom, familyId, { displayName: name });
      }

      // Subscribed: no second Checkout; the portal manages it.
      const again = await checkout(mom, familyId);
      expect(again.statusCode).toBe(409);
      const portal = await t.request("POST", f(familyId, "/billing/portal"), { session: mom });
      expect(portal.json()).toEqual({ url: "https://billing.stripe.test/p/cus_test1" });
    });

    it("follows Stripe's webhook, checking its signature and asking Stripe", async () => {
      const { mom, familyId } = await family("BASIC");
      await checkout(mom, familyId);
      t.billing.subscriptions.set("cus_test1", pro);

      const forged = await webhook("cus_test1", "t=1,v1=forged");
      expect(forged.statusCode).toBe(400);
      expect(t.billing.lookups).toEqual([]);

      const ok = await webhook("cus_test1");
      expect(ok.json()).toEqual({ synced: 1 });
      expect((await planOf(mom, familyId)).tier).toBe("PRO");

      // Cancelled and ended: Stripe now reports a past end.
      t.billing.subscriptions.set("cus_test1", {
        ...pro,
        expiresAt: new Date(T0.getTime() - 1),
        willRenew: false,
      });
      await webhook("cus_test1");
      expect((await planOf(mom, familyId)).tier).toBe("BASIC");

      // Events about customers we don't know (or none) change nothing.
      expect((await webhook("cus_someone_else")).json()).toEqual({ synced: 0 });
      expect((await webhook(null)).json()).toEqual({ synced: 0 });
    });

    it("keeps a gift of Pro that outlasts what Stripe says", async () => {
      const { mom, familyId } = await family("BASIC");
      await checkout(mom, familyId);
      await grantPro({ db: t.db, now: () => T0 }, familyId, new Date("2027-12-31T00:00:00Z"));
      t.billing.subscriptions.set("cus_test1", {
        ...pro,
        expiresAt: new Date(T0.getTime() - 1),
        willRenew: false,
      });
      await webhook("cus_test1");
      expect(await planOf(mom, familyId)).toMatchObject({ tier: "PRO", store: "PROMOTIONAL" });
    });
  });
});
