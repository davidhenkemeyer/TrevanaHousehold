import type { Instance } from "@trevana/contracts";
import { describe, expect, it } from "vitest";
import { badgeCount } from "./badge";
import { type InstallEnv, installHint, isIos } from "./install";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IPAD_AS_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 15; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0";
const WINDOWS_FIREFOX =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0";

const env = (overrides: Partial<InstallEnv>): InstallEnv => ({
  userAgent: WINDOWS_FIREFOX,
  maxTouchPoints: 0,
  standalone: false,
  canPrompt: false,
  ...overrides,
});

describe("install hint", () => {
  it("shows nothing once installed", () => {
    expect(installHint(env({ userAgent: IPHONE, standalone: true }))).toBeNull();
    expect(installHint(env({ canPrompt: true, standalone: true }))).toBeNull();
  });

  it("offers the browser's own dialog when there is one", () => {
    expect(installHint(env({ canPrompt: true }))).toBe("prompt");
  });

  it("gives iPhone and iPad the Share steps, including iPads that report as a Mac", () => {
    expect(installHint(env({ userAgent: IPHONE, maxTouchPoints: 5 }))).toBe("ios");
    expect(installHint(env({ userAgent: IPAD_AS_MAC, maxTouchPoints: 5 }))).toBe("ios");
    // A real Mac (no touch) is a computer.
    expect(isIos({ userAgent: IPAD_AS_MAC, maxTouchPoints: 0 })).toBe(false);
  });

  it("points other phone browsers at their menu, and leaves computers alone", () => {
    expect(installHint(env({ userAgent: ANDROID_FIREFOX }))).toBe("manual");
    expect(installHint(env({ userAgent: WINDOWS_FIREFOX }))).toBeNull();
  });
});

const ME = "11111111-1111-4111-8111-111111111111";
const KID = "22222222-2222-4222-8222-222222222222";

function item(status: Instance["status"], assignee: string): Instance {
  return {
    status,
    assignees: [{ membershipId: assignee, displayName: "x", avatarColor: "#2563EB" }],
  } as Instance;
}

describe("app badge", () => {
  const items = [
    item("NEW", ME),
    item("NEEDS_REWORK", ME),
    item("DEFERRED", ME),
    item("APPROVED", ME),
    item("PENDING_REVIEW", ME),
    item("NEW", KID),
    item("PENDING_REVIEW", KID),
  ];

  it("counts a kid's own chores still to do", () => {
    expect(badgeCount(items, ME, "CHILD")).toBe(3);
  });

  it("adds everything waiting for a parent's review", () => {
    expect(badgeCount(items, ME, "PARENT")).toBe(5);
  });

  it("is zero on a finished day", () => {
    expect(badgeCount([item("APPROVED", ME)], ME, "PARENT")).toBe(0);
  });
});
