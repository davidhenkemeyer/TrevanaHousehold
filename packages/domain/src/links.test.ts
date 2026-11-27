import { describe, expect, it } from "vitest";
import { escapeHtml, signInLinkEmail, verifyEmailEmail } from "./emails.js";
import { isLinkPath, linkExpiresAt, linkState, safeLinkPath } from "./links.js";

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
