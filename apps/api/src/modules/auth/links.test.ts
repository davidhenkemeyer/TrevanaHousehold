import type { RedeemLinkResponse } from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import type { AppConfig } from "../../config.js";
import { type Session, T0, days, minutes, useTestApp } from "../../test/harness.js";
import { appUrlFor, createLink, deleteExpiredLinks } from "./links.js";

describe("one-tap links", () => {
  const t = useTestApp();

  const redeem = (token: string, session?: Session) =>
    t.request("POST", "/v1/auth/link", { body: { token }, ...(session && { session }) });

  it("sign-up sends a confirmation email whose link signs in and confirms the address", async () => {
    const mom = await t.signup({ email: "mom@example.com", displayName: "Dana Mom" });
    expect(mom.user.emailVerified).toBe(false);
    expect(t.email.messages).toHaveLength(1);
    expect(t.email.messages[0]).toMatchObject({
      to: "mom@example.com",
      subject: "Confirm your email for Trevana Family",
    });
    expect(t.email.messages[0]?.text).toContain("Hi Dana,");

    const res = await redeem(t.lastLinkToken("mom@example.com"));
    expect(res.statusCode).toBe(200);
    const body = res.json<RedeemLinkResponse>();
    expect(body.path).toBe("/");
    expect(body.user).toMatchObject({ id: mom.user.id, emailVerified: true });
    expect(body.tokens?.accessToken).toBeTruthy();
    expect(body.tokens?.refreshToken).toBeTruthy(); // not a web client: token in the body

    const me = await t.request("GET", "/v1/me", { session: mom });
    expect(me.json<{ user: { emailVerified: boolean } }>().user.emailVerified).toBe(true);
  });

  it("a sign-up from Team or Focus gets a welcome that names that app and links to it", async () => {
    for (const [app, name, host] of [
      ["team", "Trevana Team", new URL(appUrlFor(t.deps().config, "team")).host],
      ["focus", "Trevana Focus", new URL(appUrlFor(t.deps().config, "focus")).host],
    ] as const) {
      const email = `${app}@example.com`;
      const res = await t.request("POST", "/v1/auth/signup", {
        body: { email, password: "correct horse battery", displayName: "Pat Lee", app },
      });
      expect(res.statusCode).toBe(201);
      const message = t.email.messages.findLast((m) => m.to === email);
      expect(message?.subject).toBe(`Confirm your email for ${name}`);
      expect(message?.text).toContain(`welcome to ${name}!`);
      expect(message?.text).not.toContain("Family");
      expect(message?.text).toContain(`//${host}/go/`);
    }
  });

  it("works once; the same person signed in can open it again, nobody else can", async () => {
    const mom = await t.signup({ email: "mom@example.com" });
    const dad = await t.signup({ email: "dad@example.com" });
    const token = t.lastLinkToken("mom@example.com");
    expect((await redeem(token)).statusCode).toBe(200);

    const again = await redeem(token);
    expect(again.statusCode).toBe(401);
    expect(again.json<{ error: { code: string } }>().error.code).toBe("LINK_USED");

    // Mom tapping it a second time on a signed-in browser just opens the screen.
    const mine = await redeem(token, mom);
    expect(mine.statusCode).toBe(200);
    expect(mine.json<RedeemLinkResponse>()).toMatchObject({ path: "/", user: { id: mom.user.id } });
    expect(mine.json<RedeemLinkResponse>().tokens).toBeUndefined();

    // Dad can't use Mom's link.
    expect((await redeem(token, dad)).statusCode).toBe(401);
  });

  it("expires, and unknown tokens don't work", async () => {
    await t.signup({ email: "mom@example.com" });
    const token = t.lastLinkToken("mom@example.com");
    t.advance(days(3) + minutes(1));
    const expired = await redeem(token);
    expect(expired.json<{ error: { code: string } }>().error.code).toBe("LINK_EXPIRED");

    const unknown = await redeem("x".repeat(43));
    expect(unknown.statusCode).toBe(401);
    expect(unknown.json<{ error: { code: string } }>().error.code).toBe("LINK_INVALID");
  });

  it("gives the web app its session as a cookie", async () => {
    await t.signup({ email: "mom@example.com" });
    const res = await t.app.inject({
      method: "POST",
      url: "/v1/auth/link",
      headers: { "x-trevana-client": "web" },
      payload: { token: t.lastLinkToken("mom@example.com") },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<RedeemLinkResponse>().tokens?.refreshToken).toBeUndefined();
    expect(res.cookies.find((c) => c.name === "trevana_rt")?.httpOnly).toBe(true);
  });

  it("emails a sign-in link on request, without saying whether the email has an account", async () => {
    const mom = await t.signup({ email: "mom@example.com" });
    t.email.clear();

    const nobody = await t.request("POST", "/v1/auth/email-link", {
      body: { email: "nobody@example.com" },
    });
    expect(nobody.statusCode).toBe(202);
    expect(t.email.messages).toHaveLength(0);

    const res = await t.request("POST", "/v1/auth/email-link", {
      body: { email: " MOM@Example.com " },
    });
    expect(res.statusCode).toBe(202);
    expect(t.email.messages[0]).toMatchObject({
      to: "mom@example.com",
      subject: "Your Trevana sign-in link",
    });
    const signedIn = await redeem(t.lastLinkToken("mom@example.com"));
    expect(signedIn.json<RedeemLinkResponse>().user).toMatchObject({
      id: mom.user.id,
      emailVerified: true,
    });

    // Sign-in links last 15 minutes.
    await t.request("POST", "/v1/auth/email-link", { body: { email: "mom@example.com" } });
    const token = t.lastLinkToken("mom@example.com");
    t.advance(minutes(16));
    expect((await redeem(token)).statusCode).toBe(401);
  });

  it("sends at most 5 sign-in links an hour per account", async () => {
    await t.signup({ email: "mom@example.com" });
    t.email.clear();
    for (let i = 0; i < 7; i++) {
      const res = await t.request("POST", "/v1/auth/email-link", {
        body: { email: "mom@example.com" },
      });
      expect(res.statusCode).toBe(202);
    }
    expect(t.email.messages).toHaveLength(5);
    t.advance(minutes(61));
    await t.request("POST", "/v1/auth/email-link", { body: { email: "mom@example.com" } });
    expect(t.email.messages).toHaveLength(6);
  });

  it("resends the confirmation email a few times an hour, until confirmed", async () => {
    const mom = await t.signup({ email: "mom@example.com" });
    const resend = () => t.request("POST", "/v1/me/verify-email", { session: mom });

    // Sign-up sent the first; two more are allowed this hour.
    expect((await resend()).json()).toEqual({ status: "sent" });
    expect((await resend()).json()).toEqual({ status: "sent" });
    const limited = await resend();
    expect(limited.statusCode).toBe(429);
    expect(limited.json<{ error: { code: string } }>().error.code).toBe("TOO_MANY_EMAILS");

    await redeem(t.lastLinkToken("mom@example.com"));
    expect((await resend()).json()).toEqual({ status: "already-verified" });
  });

  it("still signs up when email is down, and says so when asked to resend", async () => {
    t.email.failing = true;
    const mom = await t.signup({ email: "mom@example.com" });
    const res = await t.request("POST", "/v1/me/verify-email", { session: mom });
    expect(res.statusCode).toBe(502);
    expect(res.json<{ error: { code: string } }>().error.code).toBe("EMAIL_FAILED");
  });

  it("has no email for kid profiles", async () => {
    const mom = await t.signup();
    const family = await t.createFamily(mom);
    const billy = await t.addChild(mom, family.family.id);
    const kid = await t.switchTo(mom, family.family.id, billy.id);
    expect(kid.user.emailVerified).toBe(false);
    const res = await t.request("POST", "/v1/me/verify-email", { session: kid });
    expect(res.statusCode).toBe(404);
  });

  it("opens only allowed screens, and cleans up expired links", async () => {
    const mom = await t.signup({ email: "mom@example.com" });
    const deps = { config: { appUrl: "https://trevana.app" } as AppConfig };
    const evil = await createLink(
      deps,
      t.db,
      { userId: mom.user.id, purpose: "DIGEST", path: "//evil.example.com" },
      T0,
    );
    expect(evil).toMatch(/^https:\/\/trevana\.app\/go\/[A-Za-z0-9_-]{43}$/);
    const review = await createLink(
      deps,
      t.db,
      { userId: mom.user.id, purpose: "DIGEST", path: "/review" },
      T0,
    );
    const tokenOf = (url: string) => url.slice(url.lastIndexOf("/") + 1);
    expect((await redeem(tokenOf(evil))).json<RedeemLinkResponse>().path).toBe("/");
    expect((await redeem(tokenOf(review))).json<RedeemLinkResponse>().path).toBe("/review");

    const removed = await deleteExpiredLinks({
      db: t.db,
      now: () => new Date(T0.getTime() + days(4)),
    });
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(await t.db.messageLink.count()).toBe(0);
  });

  it("shows emails in the dev outbox (development only)", async () => {
    await t.signup({ email: "mom@example.com" });
    const res = await t.request("GET", "/v1/dev/outbox?to=MOM@example.com");
    expect(res.statusCode).toBe(200);
    const [message] = res.json<{ messages: { subject: string; link: string | null }[] }>().messages;
    expect(message?.subject).toBe("Confirm your email for Trevana Family");
    expect(message?.link).toMatch(/\/go\//);
  });
});
