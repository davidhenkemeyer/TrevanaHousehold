import type { AgendaResponse, AuthResponse, FamilyDetail, ReviewQueue } from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import { type Session, useTestApp } from "../../test/harness.js";
import { DEMO_PARENT_PIN, ensureDemo, resetDemo } from "./service.js";

describe("the public demo", () => {
  const t = useTestApp();
  async function tryDemo(): Promise<Session> {
    const res = await t.request("POST", "/v1/auth/demo");
    expect(res.statusCode).toBe(200);
    const auth = res.json<AuthResponse>();
    return { ...auth, headers: { authorization: `Bearer ${auth.tokens.accessToken}` } } as Session;
  }

  it("isn't there until it's built", async () => {
    const res = await t.request("POST", "/v1/auth/demo");
    expect(res.statusCode).toBe(404);
  });

  it("builds a lively family: Pro, chores, work to review, a goal, and a reward request", async () => {
    await resetDemo(t.deps());
    const alex = await tryDemo();
    expect(alex.user).toMatchObject({ displayName: "Alex", isDemo: true });

    const me = await t.request("GET", "/v1/me", { session: alex });
    const familyId = me.json<{ memberships: { familyId: string }[] }>().memberships[0]!.familyId;
    const family = (
      await t.request("GET", `/v1/families/${familyId}`, { session: alex })
    ).json<FamilyDetail>();
    expect(family.family.plan.tier).toBe("PRO");
    expect(family.members.map((m) => m.displayName).sort()).toEqual([
      "Alex",
      "Jordan",
      "Leo",
      "Maya",
    ]);

    const agenda = (
      await t.request("GET", `/v1/families/${familyId}/agenda`, { session: alex })
    ).json<AgendaResponse>();
    const statuses = agenda.items.map((i) => i.status);
    expect(statuses).toContain("APPROVED");
    expect(statuses).toContain("PENDING_REVIEW");

    const queue = (
      await t.request("GET", `/v1/families/${familyId}/review-queue`, { session: alex })
    ).json<ReviewQueue>();
    expect(queue.total).toBe(2);
  });

  it("is read-only, except for switching between family members", async () => {
    await resetDemo(t.deps());
    const alex = await tryDemo();
    const me = await t.request("GET", "/v1/me", { session: alex });
    const familyId = me.json<{ memberships: { familyId: string }[] }>().memberships[0]!.familyId;

    const change = await t.request("PATCH", `/v1/families/${familyId}`, {
      session: alex,
      body: { name: "Hacked" },
    });
    expect(change.statusCode).toBe(403);
    expect(change.json<{ error: { code: string } }>().error.code).toBe("DEMO_READ_ONLY");
    const chore = await t.request("POST", `/v1/families/${familyId}/chores`, {
      session: alex,
      body: { name: "x", effortMinutes: 5, recurrence: { freq: "DAILY", startDate: "2026-11-10" } },
    });
    expect(chore.statusCode).toBe(403);

    // Seeing the kid's side works, and so does switching back with the shown PIN.
    const family = (
      await t.request("GET", `/v1/families/${familyId}`, { session: alex })
    ).json<FamilyDetail>();
    const maya = family.members.find((m) => m.displayName === "Maya")!;
    const mayaSession = await t.switchTo(alex, familyId, maya.id);
    expect(mayaSession.user.displayName).toBe("Maya");
    const alexMember = family.members.find((m) => m.displayName === "Alex")!;
    const back = await t.switchTo(mayaSession, familyId, alexMember.id, DEMO_PARENT_PIN);
    expect(back.user.displayName).toBe("Alex");
  });

  it("is rebuilt fresh, and built once at start-up", async () => {
    await ensureDemo(t.deps());
    await ensureDemo(t.deps());
    expect(await t.db.family.count()).toBe(1);
    await resetDemo(t.deps());
    expect(await t.db.family.count()).toBe(1);
    expect(await t.db.user.count({ where: { isDemo: true } })).toBe(4);
    // Real families are never touched.
    const mom = await t.signup();
    await t.createFamily(mom);
    await resetDemo(t.deps());
    expect(await t.db.family.count()).toBe(2);
  });
});
