import type { PasswordStatus, RedeemLinkResponse } from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import { type Session, minutes, useTestApp } from "../../test/harness.js";

const PASSWORD = "correct-horse-battery";

describe("changing a password", () => {
  const t = useTestApp();

  const change = (session: Session, body: Record<string, unknown>) =>
    t.request("POST", "/v1/auth/password", { body, session });
  const status = (session: Session) =>
    t.request("GET", "/v1/auth/password", { session }).then((r) => r.json<PasswordStatus>());
  const login = (email: string, password: string) =>
    t.request("POST", "/v1/auth/login", { body: { email, password } });
  const code = (res: { json: <T>() => T }) => res.json<{ error: { code: string } }>().error.code;

  /** Signs in from an emailed sign-in link, as the native client would (token in the body). */
  async function signInByLink(email: string): Promise<Session> {
    await t.request("POST", "/v1/auth/email-link", { body: { email } });
    const res = await t.request("POST", "/v1/auth/link", {
      body: { token: t.lastLinkToken(email) },
    });
    const body = res.json<RedeemLinkResponse>();
    return {
      user: body.user,
      tokens: body.tokens as Session["tokens"],
      headers: { authorization: `Bearer ${body.tokens?.accessToken}` },
    };
  }

  it("needs the current password; signs out other devices but not this one; emails a notice", async () => {
    const mom = await t.signup({ email: "mom@example.com", password: PASSWORD });
    // Confirm the address, so the notice can be emailed.
    await t.request("POST", "/v1/auth/link", {
      body: { token: t.lastLinkToken("mom@example.com") },
    });
    const otherDevice = await login("mom@example.com", PASSWORD);
    expect(await status(mom)).toEqual({ hasPassword: true, needsCurrentPassword: true });

    const missing = await change(mom, { newPassword: "a-new-password" });
    expect(missing.statusCode).toBe(400);
    expect(code(missing)).toBe("CURRENT_PASSWORD_REQUIRED");
    const wrong = await change(mom, { currentPassword: "not-it", newPassword: "a-new-password" });
    expect(code(wrong)).toBe("WRONG_PASSWORD");

    const ok = await change(mom, {
      currentPassword: PASSWORD,
      newPassword: "a-new-password",
      refreshToken: mom.tokens.refreshToken,
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ emailed: true });

    expect((await login("mom@example.com", PASSWORD)).statusCode).toBe(401);
    expect((await login("mom@example.com", "a-new-password")).statusCode).toBe(200);

    // This session keeps working; the other device's session ended.
    const keep = await t.request("POST", "/v1/auth/refresh", {
      body: { refreshToken: mom.tokens.refreshToken },
    });
    expect(keep.statusCode).toBe(200);
    const other = await t.request("POST", "/v1/auth/refresh", {
      body: { refreshToken: otherDevice.json<Session>().tokens.refreshToken },
    });
    expect(other.statusCode).toBe(401);

    const notice = t.email.messages.at(-1);
    expect(notice).toMatchObject({
      to: "mom@example.com",
      subject: "Your Trevana password was changed",
    });
  });

  it("forgot it: just after an emailed sign-in link, the current password isn't needed, once", async () => {
    await t.signup({ email: "mom@example.com", password: PASSWORD });
    const viaLink = await signInByLink("mom@example.com");

    const ok = await change(viaLink, {
      newPassword: "a-new-password",
      refreshToken: viaLink.tokens.refreshToken,
    });
    expect(ok.statusCode).toBe(200);
    expect((await login("mom@example.com", "a-new-password")).statusCode).toBe(200);

    // The head start is used up, even after a refresh.
    const refreshed = await t.request("POST", "/v1/auth/refresh", {
      body: { refreshToken: viaLink.tokens.refreshToken },
    });
    const again = await change(viaLink, {
      newPassword: "another-password",
      refreshToken: refreshed.json<Session["tokens"]>().refreshToken,
    });
    expect(code(again)).toBe("CURRENT_PASSWORD_REQUIRED");
  });

  it("the head start lasts 15 minutes, carries through refreshes, and only for emailed links", async () => {
    const mom = await t.signup({ email: "mom@example.com", password: PASSWORD });
    const viaLink = await signInByLink("mom@example.com");
    t.advance(minutes(10));
    const refreshed = await t.request("POST", "/v1/auth/refresh", {
      body: { refreshToken: viaLink.tokens.refreshToken },
    });
    const tokens = refreshed.json<Session["tokens"]>();
    const session: Session = {
      ...viaLink,
      tokens,
      headers: { authorization: `Bearer ${tokens.accessToken}` },
    };
    t.advance(minutes(6));
    const late = await change(session, {
      newPassword: "a-new-password",
      refreshToken: tokens.refreshToken,
    });
    expect(code(late)).toBe("CURRENT_PASSWORD_REQUIRED");

    // A password sign-in never skips it; nor does someone else's session token.
    const fresh = await t.refresh(mom);
    const noSkip = await change(fresh, {
      newPassword: "a-new-password",
      refreshToken: fresh.tokens.refreshToken,
    });
    expect(code(noSkip)).toBe("CURRENT_PASSWORD_REQUIRED");
    const dad = await t.signup({ email: "dad@example.com" });
    const dadLink = await signInByLink("dad@example.com");
    const borrowed = await change(fresh, {
      newPassword: "a-new-password",
      refreshToken: dadLink.tokens.refreshToken,
    });
    expect(code(borrowed)).toBe("CURRENT_PASSWORD_REQUIRED");
    expect(dad.user.id).not.toBe(mom.user.id);
  });

  it("tells the web app (by its cookie) when the current password can be skipped", async () => {
    await t.signup({ email: "mom@example.com", password: PASSWORD });
    await t.request("POST", "/v1/auth/email-link", { body: { email: "mom@example.com" } });
    const web = { "x-trevana-client": "web" };
    const res = await t.app.inject({
      method: "POST",
      url: "/v1/auth/link",
      headers: web,
      payload: { token: t.lastLinkToken("mom@example.com") },
    });
    const cookie = res.cookies.find((c) => c.name === "trevana_rt");
    const access = res.json<RedeemLinkResponse>().tokens?.accessToken;
    const get = await t.app.inject({
      method: "GET",
      url: "/v1/auth/password",
      headers: { ...web, authorization: `Bearer ${access}` },
      cookies: { trevana_rt: cookie?.value ?? "" },
    });
    expect(get.json<PasswordStatus>()).toEqual({ hasPassword: true, needsCurrentPassword: false });
  });

  it("cancels emailed links that haven't been used yet", async () => {
    const mom = await t.signup({ email: "mom@example.com", password: PASSWORD });
    await t.request("POST", "/v1/auth/email-link", { body: { email: "mom@example.com" } });
    const pending = t.lastLinkToken("mom@example.com");
    await change(mom, { currentPassword: PASSWORD, newPassword: "a-new-password" });
    const res = await t.request("POST", "/v1/auth/link", { body: { token: pending } });
    expect(res.statusCode).toBe(401);
  });

  it("a kid profile without its own login has no password to change", async () => {
    const mom = await t.signup();
    const family = await t.createFamily(mom);
    const kid = await t.addChild(mom, family.family.id, { displayName: "Billy" });
    const billy = await t.switchTo(mom, family.family.id, kid.id);
    expect(await status(billy)).toEqual({ hasPassword: false, needsCurrentPassword: true });
    const res = await change(billy, { currentPassword: "x", newPassword: "a-new-password" });
    expect(code(res)).toBe("NO_PASSWORD");
  });
});

describe("forgot your password? (a reset link)", () => {
  const t = useTestApp();
  const PASSWORD = "correct-horse-battery";

  it("emails a link that opens Change password, where the old password isn't needed", async () => {
    await t.signup({ email: "mom@example.com", password: PASSWORD });
    const res = await t.request("POST", "/v1/auth/password-reset", {
      body: { email: "mom@example.com" },
    });
    expect(res.statusCode).toBe(202);
    expect(t.email.messages.at(-1)).toMatchObject({
      to: "mom@example.com",
      subject: "Reset your Trevana password",
    });

    const link = await t.request("POST", "/v1/auth/link", {
      body: { token: t.lastLinkToken("mom@example.com") },
    });
    const body = link.json<RedeemLinkResponse>();
    expect(body.path).toBe("/password");
    expect(body.user.emailVerified).toBe(true); // a link sent by email confirms the address

    const session = {
      user: body.user,
      tokens: body.tokens as Session["tokens"],
      headers: { authorization: `Bearer ${body.tokens?.accessToken}` },
    };
    const change = await t.request("POST", "/v1/auth/password", {
      session,
      body: { newPassword: "a-new-password", refreshToken: session.tokens.refreshToken },
    });
    expect(change.statusCode).toBe(200);
    const login = await t.request("POST", "/v1/auth/login", {
      body: { email: "mom@example.com", password: "a-new-password" },
    });
    expect(login.statusCode).toBe(200);
  });

  it("asked for from Trevana Team, names Team and opens Team's own pages", async () => {
    await t.signup({ email: "olivia@example.com", password: PASSWORD });
    const { teamAppUrl } = t.deps().config;
    const res = await t.request("POST", "/v1/auth/password-reset", {
      body: { email: "olivia@example.com", app: "team" },
    });
    expect(res.statusCode).toBe(202);
    const reset = t.email.messages.at(-1)!;
    expect(reset.text).toContain("in Trevana Team");
    expect(reset.text).toContain(`${teamAppUrl}/go/`);
    expect(reset.html).not.toContain("Trevana Family");

    // The same token works from Team's /go page, and opens Team's /password.
    const link = await t.request("POST", "/v1/auth/link", {
      body: { token: t.lastLinkToken("olivia@example.com") },
    });
    const body = link.json<RedeemLinkResponse>();
    expect(body.path).toBe("/password");
    const session = {
      user: body.user,
      tokens: body.tokens as Session["tokens"],
      headers: { authorization: `Bearer ${body.tokens?.accessToken}` },
    };
    const change = await t.request("POST", "/v1/auth/password", {
      session,
      body: {
        newPassword: "a-new-password",
        refreshToken: session.tokens.refreshToken,
        app: "team",
      },
    });
    expect(change.json()).toEqual({ emailed: true });
    const notice = t.email.messages.at(-1)!;
    expect(notice.subject).toBe("Your Trevana password was changed");
    expect(notice.text).toContain(`Open Trevana Team: ${teamAppUrl}/sign-in`);
  });

  it("answers the same for unknown addresses, sends nothing, and limits requests", async () => {
    const unknown = await t.request("POST", "/v1/auth/password-reset", {
      body: { email: "nobody@example.com" },
    });
    expect(unknown.statusCode).toBe(202);
    expect(t.email.messages).toHaveLength(0);

    await t.signup({ email: "mom@example.com" });
    const before = t.email.messages.length;
    for (let i = 0; i < 6; i++) {
      t.advance(minutes(1));
      await t.request("POST", "/v1/auth/password-reset", { body: { email: "mom@example.com" } });
    }
    expect(t.email.messages.length - before).toBe(5);
  });
});
