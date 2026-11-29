import type { Member, NotificationSettings, TextsStatus } from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import { sendDigests } from "../../jobs/notifications.js";
import { codeIn } from "../../lib/sms/outbox.js";
import { twilioSignature } from "../../lib/sms/twilio.js";
import {
  type Session,
  TEST_JWT_SECRET,
  TWILIO_TEST_TOKEN,
  days,
  minutes,
  useTestApp,
} from "../../test/harness.js";

const PHONE = "+15552345678";

describe("daily texts", () => {
  const t = useTestApp();
  const quiet = { info: () => undefined, warn: () => undefined };
  let clock = new Date("2026-11-10T12:00:00.000Z");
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

  const start = (session: Session, phone = "(555) 234-5678", consent: unknown = true) =>
    t.request("POST", "/v1/me/phone", { session, body: { phone, consent } });
  const verify = (session: Session, code: string) =>
    t.request("POST", "/v1/me/phone/verify", { session, body: { code } });
  const lastCode = () => codeIn(t.sms.messages.at(-1)?.body ?? "") ?? "";
  const errorCode = (res: { json: () => unknown }) =>
    (res.json() as { error: { code: string } }).error.code;

  /** Twilio posting a reply to the webhook, signed as Twilio does. */
  function reply(from: string, body: string, signature?: string) {
    const params = { From: from, Body: body, To: "+15005550006" };
    return t.app.inject({
      method: "POST",
      url: "/v1/sms/twilio",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "x-twilio-signature":
          signature ??
          twilioSignature(TWILIO_TEST_TOKEN, "http://localhost:3000/v1/sms/twilio", params),
      },
      payload: new URLSearchParams(params).toString(),
    });
  }

  async function setup(plan: "PRO" | "BASIC" = "PRO") {
    clock = new Date("2026-11-10T12:00:00.000Z");
    const mom = await t.signup({ displayName: "Dana Mom" });
    const family = await t.createFamily(mom, "The Texters", { plan });
    const momMember = family.members[0] as Member;
    return { mom, familyId: family.family.id, momMember };
  }

  async function confirmPhone(session: Session) {
    expect((await start(session)).statusCode).toBe(202);
    return verify(session, lastCode());
  }

  it("adds a number with consent and a code, then sends the carriers' confirmation text", async () => {
    const { mom, familyId } = await setup();
    const status = await t.request("GET", "/v1/me/texts", { session: mom });
    expect(status.json<TextsStatus>()).toMatchObject({
      available: true,
      phone: null,
      optedOut: false,
    });

    expect((await start(mom)).statusCode).toBe(202);
    expect(t.sms.messages).toHaveLength(1);
    expect(t.sms.messages[0]?.to).toBe(PHONE);
    expect(t.sms.messages[0]?.body).toMatch(/^Your Trevana code is \d{6}\./);

    // A wrong code doesn't work; the right one does.
    const code = lastCode();
    const wrong = await verify(mom, code === "000000" ? "111111" : "000000");
    expect(errorCode(wrong)).toBe("WRONG_CODE");
    const ok = await verify(mom, code);
    expect(ok.json<TextsStatus>()).toMatchObject({ phone: PHONE, optedOut: false });
    expect(t.sms.messages.at(-1)?.body).toContain("Reply HELP for help, STOP to opt out.");

    // The consent is on record, and the daily text is now on.
    const user = await t.db.user.findUniqueOrThrow({ where: { id: mom.user.id } });
    expect(user.smsConsentText).toContain("one text a day");
    const settings = await t.request("GET", `/v1/families/${familyId}/notification-settings`, {
      session: mom,
    });
    expect(settings.json<NotificationSettings>().channels.sms).toBe(true);
  });

  it("needs consent, a real US number, Pro, and a parent", async () => {
    const { mom, familyId } = await setup();
    expect((await start(mom, "(555) 234-5678", false)).statusCode).toBe(400);
    expect(errorCode(await start(mom, "+44 20 7946 0958"))).toBe("INVALID_PHONE");
    const billy = await t.addChild(mom, familyId);
    const kid = await t.switchTo(mom, familyId, billy.id);
    expect(errorCode(await start(kid))).toBe("PARENTS_ONLY");

    const dad = await t.signup({ displayName: "Dad" });
    await t.createFamily(dad, "The Basics", { plan: "BASIC" });
    const basic = await start(dad);
    expect(basic.statusCode).toBe(403);
    expect(errorCode(basic)).toBe("PRO_REQUIRED");
    expect(t.sms.messages).toHaveLength(0);
  });

  it("limits codes: 10 minutes, 5 tries, and 5 a day", async () => {
    const { mom } = await setup();
    await start(mom);
    advance(minutes(11));
    expect(errorCode(await verify(mom, lastCode()))).toBe("CODE_EXPIRED");

    const fresh = await t.refresh(mom);
    await start(fresh);
    for (let i = 0; i < 5; i++) await verify(fresh, lastCode() === "000000" ? "111111" : "000000");
    const locked = await verify(fresh, lastCode());
    expect(locked.statusCode).toBe(429);

    for (let i = 0; i < 3; i++) expect((await start(fresh)).statusCode).toBe(202);
    const tooMany = await start(fresh);
    expect(errorCode(tooMany)).toBe("TOO_MANY_CODES");
  });

  it("texts the daily summary on Pro, and stops on STOP until START", async () => {
    const { mom, familyId, momMember } = await setup();
    await confirmPhone(mom);
    await t.createChore(mom, familyId, {
      name: "Water the plants",
      assignMode: "FIXED",
      eligibleMembershipIds: [momMember.id],
    });
    t.sms.clear();
    advance(minutes(90)); // 07:30 in Chicago
    await sendDigests(jobDeps(), quiet);
    expect(t.sms.messages).toHaveLength(1);
    const text = t.sms.messages[0]!;
    expect(text.to).toBe(PHONE);
    expect(text.body).toMatch(
      /^Trevana: Hi Dana! 1 chore today\. http:\/\/localhost:8081\/go\/\S+ Reply STOP to end\.$/,
    );

    // STOP from the phone (via Twilio's signed webhook): no text the next day.
    const stopped = await reply(PHONE, "Stop");
    expect(stopped.statusCode).toBe(200);
    expect(stopped.body).toContain("<Response/>");
    t.sms.clear();
    advance(days(1));
    await sendDigests(jobDeps(), quiet);
    expect(t.sms.messages).toEqual([]);
    const status = await t.request("GET", "/v1/me/texts", { session: await t.refresh(mom) });
    expect(status.json<TextsStatus>().optedOut).toBe(true);

    // START brings it back.
    await reply(PHONE, "START");
    advance(days(1));
    await sendDigests(jobDeps(), quiet);
    expect(t.sms.messages).toHaveLength(1);
  });

  it("doesn't text when Pro has ended, and keeps the number for later", async () => {
    const { mom, familyId, momMember } = await setup();
    await confirmPhone(mom);
    await t.createChore(mom, familyId, {
      assignMode: "FIXED",
      eligibleMembershipIds: [momMember.id],
    });
    // Pro ends.
    await t.db.subscription.deleteMany({ where: { familyId } });
    await t.db.family.update({ where: { id: familyId }, data: { trialEndsAt: clock } });
    t.sms.clear();
    advance(minutes(90));
    await sendDigests(jobDeps(), quiet);
    expect(t.sms.messages).toEqual([]);
    const user = await t.db.user.findUniqueOrThrow({ where: { id: mom.user.id } });
    expect(user.phone).toBe(PHONE);
  });

  it("records a STOP that Twilio reports when sending", async () => {
    const { mom, familyId, momMember } = await setup();
    await confirmPhone(mom);
    await t.createChore(mom, familyId, {
      assignMode: "FIXED",
      eligibleMembershipIds: [momMember.id],
    });
    t.sms.optedOut.add(PHONE);
    advance(minutes(90));
    await sendDigests(jobDeps(), quiet);
    const user = await t.db.user.findUniqueOrThrow({ where: { id: mom.user.id } });
    expect(user.smsOptedOutAt).not.toBeNull();
  });

  it("refuses webhook calls Twilio didn't sign", async () => {
    const { mom } = await setup();
    await confirmPhone(mom);
    const forged = await reply(PHONE, "STOP", "bm90IGEgcmVhbCBzaWduYXR1cmU=");
    expect(forged.statusCode).toBe(403);
    const user = await t.db.user.findUniqueOrThrow({ where: { id: mom.user.id } });
    expect(user.smsOptedOutAt).toBeNull();
  });

  it("removes the number, and the daily text with it", async () => {
    const { mom, familyId } = await setup();
    await confirmPhone(mom);
    const res = await t.request("DELETE", "/v1/me/phone", { session: mom });
    expect(res.statusCode).toBe(204);
    const status = await t.request("GET", "/v1/me/texts", { session: mom });
    expect(status.json<TextsStatus>().phone).toBeNull();
    const settings = await t.request("GET", `/v1/families/${familyId}/notification-settings`, {
      session: mom,
    });
    expect(settings.json<NotificationSettings>().channels.sms).toBe(false);
    const user = await t.db.user.findUniqueOrThrow({ where: { id: mom.user.id } });
    expect(user.smsConsentAt).toBeNull();
  });

  it("shows texts in the dev outbox (development only)", async () => {
    const { mom } = await setup();
    await start(mom);
    const res = await t.request("GET", `/v1/dev/texts?to=${encodeURIComponent(PHONE)}`);
    expect(res.json<{ messages: { body: string }[] }>().messages[0]?.body).toContain(
      "Your Trevana code is",
    );
  });
});
