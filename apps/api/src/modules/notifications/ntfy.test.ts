import type { Member, NotificationSettings, NtfyStatus } from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import { sendDigests, sendInstantNotifications } from "../../jobs/notifications.js";
import { type Session, TEST_JWT_SECRET, minutes, useTestApp } from "../../test/harness.js";

describe("ntfy", () => {
  const t = useTestApp();
  const quiet = { info: () => undefined, warn: () => undefined };
  let clock = new Date("2026-11-10T12:00:00.000Z"); // 06:00 in Chicago
  const advance = (ms: number) => {
    t.advance(ms);
    clock = new Date(clock.getTime() + ms);
  };
  const jobDeps = () => ({
    db: t.db,
    push: t.push,
    email: t.email,
    sms: t.sms,
    ntfy: t.ntfy,
    now: () => clock,
    config: {
      appUrl: "http://localhost:8081",
      apiUrl: "http://localhost:3000",
      jwtSecret: TEST_JWT_SECRET,
    },
  });
  const setUp = async (session: Session) =>
    (await t.request("POST", "/v1/me/ntfy", { session })).json<NtfyStatus>();

  async function family() {
    clock = new Date("2026-11-10T12:00:00.000Z");
    const mom = await t.signup({ displayName: "Mom" });
    const created = await t.createFamily(mom);
    const familyId = created.family.id;
    const billy = await t.addChild(mom, familyId, { displayName: "Billy" });
    const kid = await t.switchTo(mom, familyId, billy.id);
    return { mom, familyId, billy, kid, momMember: created.members[0] as Member };
  }

  it("gives each person a long random topic, and turns the channel on and off", async () => {
    const { mom, familyId } = await family();
    const before = (await t.request("GET", "/v1/me/ntfy", { session: mom })).json<NtfyStatus>();
    expect(before).toEqual({
      available: true,
      server: "https://ntfy.test",
      topic: null,
      subscribeUrl: null,
    });

    const status = await setUp(mom);
    expect(status.topic).toMatch(/^trevana-[a-z0-9]{20}$/);
    expect(status.subscribeUrl).toBe(`https://ntfy.test/${status.topic}`);
    // Setting up again keeps the same topic.
    expect((await setUp(mom)).topic).toBe(status.topic);
    const settings = await t.request("GET", `/v1/families/${familyId}/notification-settings`, {
      session: mom,
    });
    expect(settings.json<NotificationSettings>().channels.ntfy).toBe(true);

    // A test message right away.
    expect((await t.request("POST", "/v1/me/ntfy/test", { session: mom })).statusCode).toBe(204);
    expect(t.ntfy.messages).toEqual([
      expect.objectContaining({ topic: status.topic, title: "Trevana is connected" }),
    ]);

    // Removing it forgets the topic; a new setup makes a new one.
    await t.request("DELETE", "/v1/me/ntfy", { session: mom });
    const after = (await t.request("GET", "/v1/me/ntfy", { session: mom })).json<NtfyStatus>();
    expect(after.topic).toBeNull();
    expect((await setUp(mom)).topic).not.toBe(status.topic);
  });

  it("publishes the daily digest, opening the app page (never a sign-in link)", async () => {
    const { mom, familyId, billy, kid } = await family();
    const { topic } = await setUp(kid);
    await t.createChore(mom, familyId, {
      name: "Feed the fish",
      assignMode: "FIXED",
      eligibleMembershipIds: [billy.id],
    });
    advance(minutes(90)); // 07:30
    await sendDigests(jobDeps(), quiet);
    expect(t.ntfy.messages).toEqual([
      {
        topic,
        title: "Good morning, Billy!",
        body: "1 chore today · 1 update",
        click: "http://localhost:8081/",
      },
    ]);
    expect(JSON.stringify(t.ntfy.messages)).not.toContain("/go/");
  });

  it("sends instant alerts, and a parent reached there gets no email instead", async () => {
    const { mom, familyId, momMember } = await family();
    await t.db.user.update({ where: { id: mom.user.id }, data: { emailVerifiedAt: new Date() } });
    await t.request("PATCH", `/v1/families/${familyId}/notification-settings`, {
      session: mom,
      body: { byType: { SUBMITTED: "INSTANT" } },
    });
    const { topic } = await setUp(mom);
    const billy = await t.addChild(mom, familyId, { displayName: "Kim" });
    const kid = await t.switchTo(mom, familyId, billy.id);
    const chore = await t.createChore(mom, familyId, {
      assignMode: "FIXED",
      eligibleMembershipIds: [billy.id],
    });
    const today = (await t.agenda(mom, familyId)).items.find((i) => i.choreId === chore.id)!;
    await t.request("POST", `/v1/families/${familyId}/instances/${today.id}/submissions`, {
      session: kid,
      body: {},
    });
    t.email.clear();
    advance(minutes(90));
    await sendInstantNotifications(jobDeps(), quiet);
    expect(t.ntfy.messages).toEqual([
      {
        topic,
        title: "Kim handed in Dishes",
        body: "It's waiting for your review.",
        click: `http://localhost:8081/chore/${today.id}`,
        priority: 4,
      },
    ]);
    expect(t.email.messages).toEqual([]);
    void momMember;
  });
});
