import { describe, expect, it } from "vitest";
import { digestParts } from "./notifications.js";
import { textsAllowed } from "./plans.js";
import { digestSms, formatUsPhone, normalizeUsPhone, smsKeyword } from "./texts.js";

describe("phone numbers", () => {
  it("accepts US and Canadian numbers however they're written", () => {
    for (const input of [
      "(555) 234-5678",
      "555.234.5678",
      "555-234-5678",
      "+1 555 234 5678",
      "15552345678",
    ]) {
      expect(normalizeUsPhone(input)).toBe("+15552345678");
    }
    expect(normalizeUsPhone("416 555 0199")).toBe("+14165550199"); // Toronto
  });

  it("refuses anything else", () => {
    for (const input of [
      "",
      "555-2345",
      "+44 20 7946 0958", // not North American
      "155523456789",
      "(055) 234-5678", // area codes start with 2-9
      "(555) 134-5678", // so do exchanges
      "call me",
    ]) {
      expect(normalizeUsPhone(input)).toBeNull();
    }
  });

  it("formats for people", () => {
    expect(formatUsPhone("+15552345678")).toBe("(555) 234-5678");
  });
});

describe("text replies", () => {
  it("understands the carriers' keywords, and nothing else", () => {
    expect(smsKeyword(" stop ")).toBe("stop");
    expect(smsKeyword("Unsubscribe")).toBe("stop");
    expect(smsKeyword("START")).toBe("start");
    expect(smsKeyword("help")).toBe("help");
    expect(smsKeyword("please stop texting me so early")).toBeNull();
  });
});

describe("the daily text", () => {
  const parts = digestParts({
    name: "Dana",
    choresToday: 3,
    toTryAgain: 0,
    waitingForReview: 2,
    rewardRequests: 0,
    updates: 1,
  });
  const url = `https://trevana.app/go/${"a".repeat(43)}`;

  it("says the day in plain ASCII, with the link and how to stop", () => {
    const text = digestSms({ name: "Dana Smith", parts, url });
    expect(text).toBe(
      `Trevana: Hi Dana! 3 chores today, 2 waiting for review, 1 update. ${url} Reply STOP to end.`,
    );
    expect(/^[\x20-\x7E]*$/.test(text)).toBe(true);
    expect(text.length).toBeLessThanOrEqual(160);
  });

  it("drops characters that would make the text cost more", () => {
    expect(digestSms({ name: "Zoë 🌟", parts, url })).toContain("Hi Zo!");
    expect(digestSms({ name: "🌟", parts, url })).toContain("Trevana: Hi! ");
  });

  it("is a Pro feature", () => {
    expect(textsAllowed({ tier: "PRO" })).toBe(true);
    expect(textsAllowed({ tier: "BASIC" })).toBe(false);
  });
});
