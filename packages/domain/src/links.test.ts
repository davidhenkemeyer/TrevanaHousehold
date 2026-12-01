import { describe, expect, it } from "vitest";
import { escapeHtml, passwordChangedEmail, signInLinkEmail, verifyEmailEmail } from "./emails.js";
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
    expect([...PASSWORD_RESET_PURPOSES].sort()).toEqual(["SIGN_IN", "VERIFY_EMAIL"]);
  });

  it("tells the person, with a way back in if it wasn't them", () => {
    const email = passwordChangedEmail({ name: "Dana Smith", url: "https://trevana.app/sign-in" });
    expect(email.subject).toBe("Your Trevana password was changed");
    expect(email.text).toContain("Hi Dana,");
    expect(email.text).toContain("Email me a sign-in link");
    expect(email.html).toContain('href="https://trevana.app/sign-in"');
  });
});
