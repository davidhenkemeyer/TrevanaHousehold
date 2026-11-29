import { describe, expect, it } from "vitest";
import { digestEmail, instantEmail } from "./emails.js";
import {
  type DigestSummary,
  digestPath,
  isPushServiceEndpoint,
  notificationPath,
  resolvePrefs,
} from "./notifications.js";

const ID = "0195f3a2-7b1c-7d4e-8f00-123456789abc";

describe("delivery channels", () => {
  it("turns email and browser notifications on by default, and keeps stored choices", () => {
    expect(resolvePrefs(null).channels).toEqual({
      email: true,
      push: true,
      sms: false,
      ntfy: false,
    });
    expect(resolvePrefs({ channels: { email: false, sms: true } }).channels).toEqual({
      email: false,
      push: true,
      sms: true,
      ntfy: false,
    });
    // Junk never stops notifications.
    expect(resolvePrefs({ channels: { email: "no", push: 0 } }).channels).toEqual({
      email: true,
      push: true,
      sms: false,
      ntfy: false,
    });
  });

  it("opens the chore, the review queue, or the inbox", () => {
    expect(notificationPath({ instanceId: ID })).toBe(`/chore/${ID}`);
    expect(notificationPath({ redemptionId: ID })).toBe("/review");
    expect(notificationPath(null)).toBe("/notifications");
    expect(notificationPath({ instanceId: "../../evil" })).toBe("/notifications");
    expect(digestPath({ waitingForReview: 1, rewardRequests: 0 })).toBe("/review");
    expect(digestPath({ waitingForReview: 0, rewardRequests: 0 })).toBe("/");
  });

  it("accepts only the browsers' push services as endpoints", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc:def",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
      "https://web.push.apple.com/QGx",
      "https://wns2-par02p.notify.windows.com/w/?token=BQYAAA",
    ]) {
      expect(isPushServiceEndpoint(ok)).toBe(true);
    }
    for (const bad of [
      "http://fcm.googleapis.com/fcm/send/abc", // not https
      "https://fcm.googleapis.com:8443/x", // odd port
      "https://localhost/push",
      "https://169.254.169.254/latest/meta-data",
      "https://fcm.googleapis.com.evil.example/x",
      "https://evilnotify.windows.com.example/x",
      "not a url",
    ]) {
      expect(isPushServiceEndpoint(bad)).toBe(false);
    }
  });
});

describe("digest and alert emails", () => {
  const summary: DigestSummary = {
    name: "Dana Smith",
    choresToday: 8,
    toTryAgain: 1,
    waitingForReview: 2,
    rewardRequests: 0,
    updates: 3,
    choreNames: ["Dishes", "Laundry", "Trash", "Vacuum", "Mop", "Dust", "Windows"],
    tryAgainNames: ["Make bed"],
  };
  const urls = { url: "https://trevana.app/go/abc", unsubscribeUrl: "https://api.x/unsub?t=1" };

  it("lists the day with names, links in, and offers a way out", () => {
    const email = digestEmail({ summary, ...urls })!;
    expect(email.subject).toBe(
      "Today: 8 chores today · 1 to try again · 2 waiting for review · 3 updates",
    );
    expect(email.text).toContain("Good morning, Dana!");
    expect(email.text).toContain(
      "- 8 chores today: Dishes, Laundry, Trash, Vacuum, Mop, Dust, and 2 more",
    );
    expect(email.text).toContain("- 1 to try again: Make bed");
    expect(email.text).toContain("Review now: https://trevana.app/go/abc");
    expect(email.text).toContain("Turn them off: https://api.x/unsub?t=1");
    expect(email.html).toContain("<li>2 chores waiting for your review</li>");
    expect(email.html).toContain('href="https://api.x/unsub?t=1"');
  });

  it("sends nothing on an empty day", () => {
    const empty = { ...summary, choresToday: 0, toTryAgain: 0, waitingForReview: 0, updates: 0 };
    expect(digestEmail({ summary: empty, ...urls })).toBeNull();
  });

  it("words an instant alert", () => {
    const email = instantEmail({
      name: "Dana",
      title: "Billy asks for Movie night",
      body: "50 pts. Say yes or not now in Review.",
      ...urls,
    });
    expect(email.subject).toBe("Billy asks for Movie night");
    expect(email.text).toContain("Open: https://trevana.app/go/abc");
  });
});
