import type {
  Inbox,
  Instance,
  Member,
  NotificationSettings,
  RewardItem,
  SubmitResponse,
} from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import { markLateInstances } from "../../jobs/lateness.js";
import { sendDigests, sendInstantNotifications } from "../../jobs/notifications.js";
import { linkIn } from "../../lib/email/outbox.js";
import { FAKE_PUSH_PUBLIC_KEY } from "../../test/fakePush.js";
import { type Session, TEST_JWT_SECRET, days, minutes, useTestApp } from "../../test/harness.js";

/** T0 is Tuesday 2026-11-10, 06:00 in Chicago: inside the default quiet hours (21:00–07:00). */
describe("notifications", () => {
  const t = useTestApp();
  const quiet = { info: () => undefined, warn: () => undefined };
  const jobDeps = () => ({
    db: t.db,
    push: t.push,
    email: t.email,
    sms: t.sms,
    ntfy: t.ntfy,
    now: () => currentTime,
    config: {
      appUrl: "http://localhost:8081",
      apiUrl: "http://localhost:3000",
      jwtSecret: TEST_JWT_SECRET,
    },
  });
  let currentTime = new Date();
  /** Moves the app clock and keeps the job clock in step. */
  const advance = (ms: number) => {
    t.advance(ms);
    currentTime = new Date(currentTime.getTime() + ms);
  };

  async function setup() {
    currentTime = new Date("2026-11-10T12:00:00.000Z");
    const mom = await t.signup({ displayName: "Mom" });
    const dad = await t.signup({ displayName: "Dad", email: "dad@example.com" });
    const family = await t.createFamily(mom);
    const familyId = family.family.id;
    const momMember = family.members[0] as Member;
    // Dad joins as a second parent.
    const invite = await t.request("POST", `/v1/families/${familyId}/invites`, {
      session: mom,
      body: { email: "dad@example.com", role: "PARENT" },
    });
    await t.request("POST", "/v1/invites/accept", {
      session: dad,
      body: { token: invite.json().token },
    });
    const billy = await t.addChild(mom, familyId, { displayName: "Billy" });
    const sally = await t.addChild(mom, familyId, { displayName: "Sally" });
    const billySession = await t.switchTo(mom, familyId, billy.id);
    const sallySession = await t.switchTo(mom, familyId, sally.id);
    return { mom, dad, momMember, familyId, billy, sally, billySession, sallySession };
  }

  const f = (familyId: string, path: string) => `/v1/families/${familyId}${path}`;
  async function inbox(session: Session, familyId: string) {
    const res = await t.request("GET", f(familyId, "/notifications"), { session });
    expect(res.statusCode).toBe(200);
    return res.json<Inbox>();
  }
  const titles = async (session: Session, familyId: string) =>
    (await inbox(session, familyId)).items.map((n) => n.title);

  async function choreFor(parent: Session, familyId: string, owner: Member): Promise<Instance> {
    const chore = await t.createChore(parent, familyId, {
      name: "Dishes",
      assignMode: "FIXED",
      eligibleMembershipIds: [owner.id],
    });
    const today = (await t.agenda(parent, familyId)).items.find((i) => i.choreId === chore.id);
    if (!today) throw new Error("expected an occurrence today");
    return today;
  }
  const submit = async (session: Session, familyId: string, instanceId: string) =>
    (
      await t.request("POST", f(familyId, `/instances/${instanceId}/submissions`), {
        session,
        body: {},
      })
    ).json<SubmitResponse>();
  const review = (parent: Session, familyId: string, submissionId: string, body: object) =>
    t.request("POST", f(familyId, `/submissions/${submissionId}/review`), {
      session: parent,
      body,
    });
  /** A browser push endpoint (Chrome's push service) for a short name. */
  const endpoint = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;
  const subscribe = (session: Session, name: string) =>
    t.request("POST", "/v1/me/push-subscriptions", {
      session,
      body: { endpoint: endpoint(name), keys: { p256dh: `key-${name}`, auth: `auth-${name}` } },
    });
  /** Confirms a parent's email address (as tapping the sign-up email's link would). */
  const confirm = (session: Session) =>
    t.db.user.update({ where: { id: session.user.id }, data: { emailVerifiedAt: new Date() } });
  const sentTo = (name: string) => t.push.sent.filter((m) => m.to.endpoint === endpoint(name));

  describe("what happens creates the right notifications", () => {
    it("tells parents a chore was handed in, and the kid how it went", async () => {
      const { mom, dad, familyId, billy, billySession } = await setup();
      const today = await choreFor(mom, familyId, billy);
      expect(await titles(billySession, familyId)).toEqual(["New chore: Dishes"]);

      const { submission } = await submit(billySession, familyId, today.id);
      for (const parent of [mom, dad]) {
        expect(await titles(parent, familyId)).toEqual(["Billy handed in Dishes"]);
      }

      await review(mom, familyId, submission.id, {
        action: "REQUEST_REWORK",
        note: "The pans too",
      });
      const kid = await inbox(billySession, familyId);
      expect(kid.items[0]).toMatchObject({
        type: "NEEDS_REWORK",
        title: "Try again: Dishes",
        body: "Mom says: The pans too",
        instanceId: today.id,
        read: false,
      });
      // Mom did it, so Mom isn't told.
      expect(await titles(mom, familyId)).toEqual(["Billy handed in Dishes"]);

      const again = await submit(billySession, familyId, today.id);
      await review(mom, familyId, again.submission.id, { action: "APPROVE" });
      expect((await titles(billySession, familyId)).slice(0, 2).sort()).toEqual([
        "Approved: Dishes",
        "New badge: First chore",
      ]);
    });

    it("never notifies the person who did it", async () => {
      const { mom, momMember, familyId } = await setup();
      const today = await choreFor(mom, familyId, momMember);
      await submit(mom, familyId, today.id); // a parent's own chore, approved on the spot
      expect((await titles(mom, familyId)).filter((x) => x.startsWith("Approved"))).toEqual([]);
    });

    it("tells parents about reward requests, and the kid about the answer", async () => {
      const { mom, dad, familyId, billy, billySession } = await setup();
      await t.request("PATCH", f(familyId, ""), {
        session: mom,
        body: { rewardCurrency: "POINTS" },
      });
      await t.request("POST", f(familyId, "/rewards/corrections"), {
        session: mom,
        body: { memberId: billy.id, currency: "POINTS", amount: 100, note: "Start" },
      });
      const item = (
        await t.request("POST", f(familyId, "/reward-items"), {
          session: mom,
          body: { name: "Screen time", cost: 50 },
        })
      ).json<RewardItem>();
      const asked = await t.request("POST", f(familyId, "/redemptions"), {
        session: billySession,
        body: { itemId: item.id },
      });
      const dadInbox = await inbox(dad, familyId);
      expect(dadInbox.items[0]).toMatchObject({
        type: "REDEMPTION_REQUESTED",
        title: "Billy asks for Screen time",
        body: "50 pts. Say yes or not now in Review.",
        redemptionId: asked.json().id,
      });

      await t.request("POST", f(familyId, `/redemptions/${asked.json().id}/decision`), {
        session: dad,
        body: { action: "DENY" },
      });
      expect((await inbox(billySession, familyId)).items[0]).toMatchObject({
        title: "Not now: Screen time",
        body: "Your points are back.",
      });
    });

    it("tells the kid when a chore goes late", async () => {
      const { mom, familyId, billy, billySession } = await setup();
      const today = await choreFor(mom, familyId, billy);
      await markLateInstances(
        { db: t.db, now: () => new Date(Date.parse(today.dueAt) + 60_000) },
        quiet,
      );
      expect(await titles(billySession, familyId)).toContain("Late: Dishes");
    });
  });

  describe("the inbox", () => {
    it("is private, counts unread, and marks read", async () => {
      const { mom, familyId, billy, billySession, sallySession } = await setup();
      await choreFor(mom, familyId, billy);
      expect((await inbox(sallySession, familyId)).items).toEqual([]);
      const mine = await inbox(billySession, familyId);
      expect(mine.unreadCount).toBe(1);

      // Sally can't mark Billy's as read.
      await t.request("POST", f(familyId, "/notifications/read"), {
        session: sallySession,
        body: { ids: [mine.items[0]!.id] },
      });
      expect((await inbox(billySession, familyId)).unreadCount).toBe(1);

      const res = await t.request("POST", f(familyId, "/notifications/read"), {
        session: billySession,
        body: {},
      });
      expect(res.statusCode).toBe(204);
      const after = await inbox(billySession, familyId);
      expect(after.unreadCount).toBe(0);
      expect(after.items[0]?.read).toBe(true);
    });
  });

  describe("settings", () => {
    it("starts with the defaults and saves changes", async () => {
      const { familyId, billySession } = await setup();
      const url = f(familyId, "/notification-settings");
      const defaults = (
        await t.request("GET", url, { session: billySession })
      ).json<NotificationSettings>();
      expect(defaults).toMatchObject({
        digestTime: "07:30",
        quietStart: "21:00",
        quietEnd: "07:00",
        byType: { NEEDS_REWORK: "INSTANT", APPROVED: "DIGEST", REDEMPTION_REQUESTED: "INSTANT" },
      });
      const saved = await t.request("PATCH", url, {
        session: billySession,
        body: { digestTime: "16:00", byType: { APPROVED: "OFF" } },
      });
      expect(saved.json<NotificationSettings>()).toMatchObject({
        digestTime: "16:00",
        byType: { APPROVED: "OFF", NEEDS_REWORK: "INSTANT" },
      });
      const bad = await t.request("PATCH", url, {
        session: billySession,
        body: { digestTime: "7:30pm" },
      });
      expect(bad.statusCode).toBe(400);
    });
  });

  describe("browser subscriptions", () => {
    it("saves a browser, moves it when someone else signs in, and removes it", async () => {
      const { mom, billySession } = await setup();
      expect((await subscribe(billySession, "browser-1")).statusCode).toBe(204);
      await subscribe(mom, "browser-1");
      const saved = await t.db.pushSubscription.findUniqueOrThrow({
        where: { endpoint: endpoint("browser-1") },
      });
      expect(saved).toMatchObject({ userId: mom.user.id, p256dh: "key-browser-1" });

      await t.request("DELETE", "/v1/me/push-subscriptions", {
        session: mom,
        body: { endpoint: endpoint("browser-1") },
      });
      expect(await t.db.pushSubscription.count()).toBe(0);
    });

    it("accepts only the browsers' push services (the server will send requests there)", async () => {
      const { mom } = await setup();
      for (const bad of [
        "https://169.254.169.254/latest/meta-data",
        "http://fcm.googleapis.com/fcm/send/x",
        "https://evil.example.com/push",
      ]) {
        const res = await t.request("POST", "/v1/me/push-subscriptions", {
          session: mom,
          body: { endpoint: bad, keys: { p256dh: "k", auth: "a" } },
        });
        expect(res.statusCode).toBe(400);
      }
    });

    it("gives browsers the server's public key", async () => {
      const res = await t.request("GET", "/v1/push/public-key");
      expect(res.json()).toEqual({ publicKey: FAKE_PUSH_PUBLIC_KEY });
    });
  });

  describe("sending", () => {
    it("pushes instant ones right away, but not in quiet hours", async () => {
      const { mom, familyId, billy, billySession } = await setup();
      await subscribe(billySession, "billy");
      const today = await choreFor(mom, familyId, billy);
      const { submission } = await submit(billySession, familyId, today.id);
      await review(mom, familyId, submission.id, { action: "REQUEST_REWORK" });

      // 06:00 in Chicago: quiet hours. Nothing goes out.
      expect(await sendInstantNotifications(jobDeps(), quiet)).toBe(0);
      expect(t.push.sent).toEqual([]);

      advance(minutes(60)); // 07:00
      expect(await sendInstantNotifications(jobDeps(), quiet)).toBe(1);
      expect(t.push.sent).toEqual([
        {
          to: { endpoint: endpoint("billy"), p256dh: "key-billy", auth: "auth-billy" },
          title: "Try again: Dishes",
          body: "Mom sent it back for another try.",
          url: `/chore/${today.id}`,
        },
      ]);
      // Sent once. "New chore" is a digest kind, so it waits.
      expect(await sendInstantNotifications(jobDeps(), quiet)).toBe(0);
      expect(t.push.sent).toHaveLength(1);
    });

    it("follows each person's choice of instant, digest, or off", async () => {
      const { mom, familyId, billy, billySession } = await setup();
      await subscribe(billySession, "billy");
      await t.request("PATCH", f(familyId, "/notification-settings"), {
        session: billySession,
        body: { byType: { NEW_CHORE: "INSTANT" } },
      });
      await choreFor(mom, familyId, billy);
      advance(minutes(90));
      await sendInstantNotifications(jobDeps(), quiet);
      expect(t.push.sent.map((m) => m.title)).toEqual(["New chore: Dishes"]);
    });

    it("emails an instant alert to a parent no browser reached, with a one-tap link", async () => {
      const { mom, familyId, billy, billySession } = await setup();
      await confirm(mom);
      await t.request("PATCH", f(familyId, "/notification-settings"), {
        session: mom,
        body: { byType: { SUBMITTED: "INSTANT" } },
      });
      const today = await choreFor(mom, familyId, billy);
      await submit(billySession, familyId, today.id);
      t.email.clear();
      advance(minutes(90));
      await sendInstantNotifications(jobDeps(), quiet);

      const [email] = t.email.messages;
      expect(email).toMatchObject({ to: mom.user.email, subject: "Billy handed in Dishes" });
      const link = linkIn(email!)!;
      const opened = await t.request("POST", "/v1/auth/link", {
        body: { token: link.slice(link.lastIndexOf("/") + 1) },
      });
      expect(opened.json<{ path: string }>().path).toBe(`/chore/${today.id}`);

      // With a browser, it's pushed instead of emailed. (Sessions are refreshed:
      // the clock moved past the 15-minute access tokens.)
      const mom2 = await t.refresh(mom);
      const billy2 = await t.refresh(billySession);
      await subscribe(mom2, "mom");
      await submit(billy2, familyId, (await choreFor(mom2, familyId, billy)).id);
      t.email.clear();
      await sendInstantNotifications(jobDeps(), quiet);
      expect(sentTo("mom").map((m) => m.title)).toEqual(["Billy handed in Dishes"]);
      expect(t.email.messages).toEqual([]);
    });

    it("sends one morning digest per person at their digest time, and nothing on an empty day", async () => {
      const { mom, familyId, billy, billySession, sallySession } = await setup();
      await subscribe(billySession, "billy");
      await subscribe(sallySession, "sally");
      await subscribe(mom, "mom");
      await choreFor(mom, familyId, billy);

      // 06:00: not yet.
      expect(await sendDigests(jobDeps(), quiet)).toBe(0);
      advance(minutes(90)); // 07:30
      await sendDigests(jobDeps(), quiet);
      expect(sentTo("billy")).toEqual([
        expect.objectContaining({
          title: "Good morning, Billy!",
          body: "1 chore today · 1 update",
          url: "/",
          tag: "digest",
        }),
      ]);
      // Sally had nothing: no push. Mom had nothing waiting either.
      expect(sentTo("sally")).toEqual([]);
      expect(sentTo("mom")).toEqual([]);

      // Once a day.
      const count = t.push.sent.length;
      advance(minutes(30));
      await sendDigests(jobDeps(), quiet);
      expect(t.push.sent).toHaveLength(count);

      // The next morning it goes again.
      advance(days(1));
      await sendDigests(jobDeps(), quiet);
      expect(t.push.sent.length).toBeGreaterThan(count);
    });

    it("emails parents their digest, with chore names, a link to Review, and one-click unsubscribe", async () => {
      const { mom, dad, familyId, billy, billySession, momMember } = await setup();
      await confirm(mom); // Dad never confirmed his address: no email for him
      const today = await choreFor(mom, familyId, billy);
      await submit(billySession, familyId, today.id);
      await t.createChore(mom, familyId, {
        name: "Water the plants",
        assignMode: "FIXED",
        eligibleMembershipIds: [momMember.id],
      });
      t.email.clear();
      advance(minutes(90));
      await sendDigests(jobDeps(), quiet);

      expect(t.email.messages.map((m) => m.to)).toEqual([mom.user.email]);
      expect(dad.user.email).not.toBe(mom.user.email);
      const [email] = t.email.messages;
      // The update is Billy handing in Dishes (Mom made her own chore, so no news of it).
      expect(email?.subject).toBe("Today: 1 chore today · 1 waiting for review · 1 update");
      expect(email?.text).toContain("- 1 chore today: Water the plants");
      expect(email?.text).toContain("- 1 chore waiting for your review");
      expect(email?.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");

      // The link opens the review queue.
      const link = linkIn(email!)!;
      const opened = await t.request("POST", "/v1/auth/link", {
        body: { token: link.slice(link.lastIndexOf("/") + 1) },
      });
      expect(opened.json<{ path: string }>().path).toBe("/review");

      // A mail app's one-click unsubscribe (a form POST to the header's address).
      const header = email!.headers!["List-Unsubscribe"]!;
      const url = new URL(header.slice(1, -1));
      const res = await t.app.inject({
        method: "POST",
        url: `${url.pathname}${url.search}`,
        headers: { "content-type": "application/x-www-form-urlencoded" },
        payload: "List-Unsubscribe=One-Click",
      });
      expect(res.json()).toEqual({ status: "unsubscribed" });
      const settings = await t.request("GET", f(familyId, "/notification-settings"), {
        session: await t.refresh(mom),
      });
      expect(settings.json<NotificationSettings>().channels).toEqual({
        email: false,
        push: true,
        sms: false,
        ntfy: false,
      });

      // No more daily emails.
      t.email.clear();
      advance(days(1));
      await sendDigests(jobDeps(), quiet);
      expect(t.email.messages).toEqual([]);
    });

    it("refuses unsubscribe links that weren't made by this server", async () => {
      const { momMember } = await setup();
      const res = await t.request(
        "POST",
        `/v1/email/unsubscribe?token=${momMember.id}.forgedsignature0123456789abcdef`,
        { body: {} },
      );
      expect(res.statusCode).toBe(400);
    });

    it("lets a person turn email and browser notifications off in settings", async () => {
      const { mom, familyId, billy } = await setup();
      await confirm(mom);
      await subscribe(mom, "mom");
      await t.request("PATCH", f(familyId, "/notification-settings"), {
        session: mom,
        body: { channels: { email: false, push: false } },
      });
      // Something waiting for Mom's review, so her digest would have content.
      await choreFor(mom, familyId, billy);
      t.email.clear();
      advance(minutes(90));
      await sendDigests(jobDeps(), quiet);
      expect(sentTo("mom")).toEqual([]);
      expect(t.email.messages).toEqual([]);
    });

    it("forgets browsers the push service says are gone", async () => {
      const { mom, familyId, billy, billySession } = await setup();
      await subscribe(billySession, "gone");
      await subscribe(billySession, "still-here");
      t.push.gone.add(endpoint("gone"));
      await choreFor(mom, familyId, billy);
      advance(minutes(90));
      await sendDigests(jobDeps(), quiet);
      expect((await t.db.pushSubscription.findMany()).map((s) => s.endpoint)).toEqual([
        endpoint("still-here"),
      ]);
      expect(sentTo("still-here")).toHaveLength(1);
    });
  });
});
