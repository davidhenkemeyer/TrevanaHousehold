import { describe, expect, it } from "vitest";
import {
  escapeHtml,
  feedbackEmail,
  passwordChangedEmail,
  passwordResetEmail,
  signInLinkEmail,
  verifyEmailEmail,
} from "./emails.js";
import {
  canSkipCurrentPassword,
  isLinkPath,
  linkExpiresAt,
  linkState,
  PASSWORD_RESET_PURPOSES,
  safeLinkPath,
} from "./links.js";

const now = new Date("2026-11-10T12:00:00Z");
const ID = "0195f3a2-7b1c-7d4e-8f00-123456789abc";

describe("message links", () => {
  it("expires each kind on its own clock", () => {
    expect(linkExpiresAt("SIGN_IN", now).toISOString()).toBe("2026-11-10T12:15:00.000Z");
    expect(linkExpiresAt("DIGEST", now).toISOString()).toBe("2026-11-12T00:00:00.000Z");
    expect(linkExpiresAt("VERIFY_EMAIL", now).toISOString()).toBe("2026-11-13T12:00:00.000Z");
  });

  it("opens only known app screens", () => {
    for (const path of ["/", "/review", "/notifications", "/rewards", "/pro", `/chore/${ID}`]) {
      expect(isLinkPath(path)).toBe(true);
    }
    for (const path of [
      "",
      "//evil.example.com",
      "https://evil.example.com",
      "/chore/not-an-id",
      "/review?next=//evil.example.com",
      "/../review",
    ]) {
      expect(isLinkPath(path)).toBe(false);
    }
    expect(safeLinkPath("//evil.example.com")).toBe("/");
    expect(safeLinkPath(null)).toBe("/");
    expect(safeLinkPath("/review")).toBe("/review");
  });

  it("is valid until it's used or it expires", () => {
    const later = new Date(now.getTime() + 60_000);
    expect(linkState({ expiresAt: later, usedAt: null }, now)).toBe("valid");
    expect(linkState({ expiresAt: now, usedAt: null }, now)).toBe("expired");
    expect(linkState({ expiresAt: later, usedAt: now }, now)).toBe("used");
  });
});

describe("emails", () => {
  it("escapes inserted text in the HTML", () => {
    expect(escapeHtml(`<b>"Tom" & 'Jerry'</b>`)).toBe(
      "&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;",
    );
    const email = verifyEmailEmail({ name: "<script>Mom</script>", url: "https://x.test/go/a" });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;Mom&lt;/script&gt;");
  });

  it("puts the link in both the text and the HTML", () => {
    const url = "https://trevana.app/go/abc123";
    const email = signInLinkEmail({ name: "Dana Smith", url, minutes: 15 });
    expect(email.subject).toBe("Your Trevana sign-in link");
    expect(email.text).toContain("Hi Dana,");
    expect(email.text).toContain(`Sign in: ${url}`);
    expect(email.text).toContain("next 15 minutes");
    expect(email.html).toContain(`href="${url}"`);
  });
});

describe("changing a password after an emailed link", () => {
  const minutes = (n: number) => new Date(now.getTime() + n * 60_000);

  it("skips the current password for 15 minutes after the sign-in", () => {
    expect(canSkipCurrentPassword(now, now)).toBe(true);
    expect(canSkipCurrentPassword(now, minutes(15))).toBe(true);
    expect(canSkipCurrentPassword(now, minutes(16))).toBe(false);
  });

  it("never skips it without a link sign-in, or for a time in the future", () => {
    expect(canSkipCurrentPassword(null, now)).toBe(false);
    expect(canSkipCurrentPassword(minutes(5), now)).toBe(false);
  });

  it("counts only links that arrive by email", () => {
    expect([...PASSWORD_RESET_PURPOSES].sort()).toEqual([
      "PASSWORD_RESET",
      "SIGN_IN",
      "VERIFY_EMAIL",
    ]);
  });

  it("tells the person, with a way back in if it wasn't them", () => {
    const email = passwordChangedEmail({ name: "Dana Smith", url: "https://trevana.app/sign-in" });
    expect(email.subject).toBe("Your Trevana password was changed");
    expect(email.text).toContain("Hi Dana,");
    expect(email.text).toContain("Forgot your password?");
    expect(email.html).toContain('href="https://trevana.app/sign-in"');
  });
});

describe("password reset links", () => {
  it("open Change password, for 15 minutes", () => {
    expect(isLinkPath("/password")).toBe(true);
    expect(linkExpiresAt("PASSWORD_RESET", now)).toEqual(new Date(now.getTime() + 15 * 60_000));
  });

  it("are emailed with a clear subject, and say ignoring is safe", () => {
    const email = passwordResetEmail({
      name: "Dana Smith",
      url: "https://trevana.app/go/abc",
      minutes: 15,
    });
    expect(email.subject).toBe("Reset your Trevana password");
    expect(email.text).toContain("next 15 minutes");
    expect(email.text).toContain("your password stays the same");
    expect(email.html).toContain('href="https://trevana.app/go/abc"');
    expect(email.html).toContain("Trevana Family");
  });

  it("name the app they were asked from (Team)", () => {
    const reset = passwordResetEmail({
      name: "Dana",
      url: "https://team.trevana.app/go/abc",
      minutes: 15,
      app: "team",
    });
    expect(reset.text).toContain("in Trevana Team");
    expect(reset.html).toContain("Trevana Team");
    expect(reset.html).not.toContain("Trevana Family");
    const changed = passwordChangedEmail({
      name: "Dana",
      url: "https://team.trevana.app/sign-in",
      app: "team",
    });
    expect(changed.text).toContain("Open Trevana Team: https://team.trevana.app/sign-in");
    expect(changed.html).not.toContain("Trevana Family");
  });
});

describe("feedback email", () => {
  it("escapes what the sender typed and lists the context", () => {
    const email = feedbackEmail({
      kindLabel: "Problem",
      name: "Pat <script>",
      email: "pat@example.com",
      message: "The <b>photo</b> button\n\ndoesn't work.",
      context: ["Family: The Passwords (parent)"],
      appUrl: "https://trevana.app",
    });
    expect(email.subject).toBe("Trevana feedback (Problem) from Pat");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;b&gt;photo&lt;/b&gt;");
    expect(email.html).toContain("Family: The Passwords (parent)");
    expect(email.text).toContain("doesn't work.");
  });
});
