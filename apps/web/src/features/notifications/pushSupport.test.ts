import { describe, expect, it } from "vitest";
import { type PushEnv, canToggle, pushStatus, urlBase64ToUint8Array } from "./pushSupport";

const env = (overrides: Partial<PushEnv>): PushEnv => ({
  supported: true,
  ios: false,
  standalone: false,
  permission: "default",
  subscribed: false,
  serverReady: true,
  sharedDevice: false,
  ...overrides,
});

describe("browser notification status", () => {
  it("is on only when subscribed and allowed", () => {
    expect(pushStatus(env({ permission: "granted", subscribed: true }))).toBe("on");
    expect(pushStatus(env({ permission: "granted" }))).toBe("off");
    expect(pushStatus(env({}))).toBe("off");
  });

  it("explains why it can't be turned on", () => {
    expect(pushStatus(env({ permission: "denied" }))).toBe("blocked");
    expect(pushStatus(env({ supported: false }))).toBe("unsupported");
    expect(pushStatus(env({ serverReady: false }))).toBe("unavailable");
    expect(pushStatus(env({ sharedDevice: true, permission: "granted" }))).toBe("shared");
  });

  it("asks iPhones to add Trevana to the Home Screen first", () => {
    expect(pushStatus(env({ ios: true, supported: false }))).toBe("needs-install");
    expect(pushStatus(env({ ios: true, standalone: true }))).toBe("off");
  });

  it("lets the switch move only when it can do something", () => {
    expect(canToggle("on")).toBe(true);
    expect(canToggle("off")).toBe(true);
    expect(canToggle("blocked")).toBe(false);
    expect(canToggle("needs-install")).toBe(false);
  });

  it("decodes the server's key for the browser", () => {
    expect([...urlBase64ToUint8Array("AQID_-8")]).toEqual([1, 2, 3, 255, 239]);
  });
});
