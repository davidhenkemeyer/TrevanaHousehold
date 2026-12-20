import { describe, expect, it } from "vitest";
import { connectionLine, connectorUrl, consentRequestFrom, safeReturnTo } from "./connect";

describe("connecting Claude", () => {
  it("gives the MCP address on the API", () => {
    expect(connectorUrl("https://api.trevana.app")).toBe("https://api.trevana.app/mcp/focus");
    expect(connectorUrl("https://example.com/")).toBe("https://example.com/mcp/focus");
  });

  it("reads the authorization request from the query", () => {
    const challenge = "a".repeat(43);
    expect(
      consentRequestFrom({
        client_id: "c1",
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        code_challenge: challenge,
        code_challenge_method: "S256",
        state: "s",
      }),
    ).toEqual({
      clientId: "c1",
      redirectUri: "https://claude.ai/api/mcp/auth_callback",
      codeChallenge: challenge,
      codeChallengeMethod: "S256",
      state: "s",
    });
    expect(consentRequestFrom({ client_id: "c1", redirect_uri: "x" })).toBeNull();
    expect(
      consentRequestFrom({
        client_id: "c1",
        redirect_uri: "x",
        code_challenge: challenge,
        code_challenge_method: "plain",
      }),
    ).toBeNull();
  });

  it("sends people back only to the consent screen after signing in", () => {
    expect(safeReturnTo("/authorize?client_id=c1")).toBe("/authorize?client_id=c1");
    expect(safeReturnTo("https://evil.example.com")).toBeNull();
    expect(safeReturnTo("//evil.example.com/authorize?")).toBeNull();
    expect(safeReturnTo("/goals")).toBeNull();
    expect(safeReturnTo(undefined)).toBeNull();
  });

  it("says when a connection was made and last used", () => {
    const now = new Date("2026-12-20T18:00:00Z");
    expect(connectionLine("2026-12-02T18:00:00Z", null, now, "UTC")).toBe("Connected Dec 2");
    expect(connectionLine("2026-12-02T18:00:00Z", "2026-12-20T09:00:00Z", now, "UTC")).toBe(
      "Connected Dec 2 · last used today",
    );
  });
});
