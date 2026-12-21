import { createHash, randomBytes } from "node:crypto";
import type { ConnectionList, ConsentInfo } from "@trevana/contracts";
import type { GoalDto, GoalList, PlanItemDto } from "@trevana/focus-contracts";
import { describe, expect, it } from "vitest";
import { type Session, days, useTestApp } from "../../test/harness.js";

// The test clock starts at T0: Tuesday 2026-11-10, 06:00 in Chicago.
const TODAY = "2026-11-10";
const API = "http://localhost:3000";
const MCP = `${API}/mcp/focus`;
const CLAUDE = "https://claude.ai/api/mcp/auth_callback";

interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope: string;
}

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

describe("connecting Focus to Claude (OAuth + MCP)", () => {
  const t = useTestApp();

  async function startFocus(person?: Session): Promise<Session> {
    const session = person ?? (await t.signup({ displayName: "Sam Lee" }));
    const res = await t.request("PATCH", "/v1/focus/profile", {
      session,
      body: { timeZone: "America/Chicago", ageConfirmed: true },
    });
    expect(res.statusCode).toBe(200);
    return session;
  }

  async function register(redirectUris = [CLAUDE]) {
    const res = await t.app.inject({
      method: "POST",
      url: "/oauth/register",
      payload: { client_name: "Claude", redirect_uris: redirectUris },
    });
    return res;
  }

  function form(body: Record<string, string>) {
    return t.app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams(body).toString(),
    });
  }

  /** Register, authorize, allow on the consent screen: the code and what's needed to trade it. */
  async function authorize(person: Session, redirectUri = CLAUDE) {
    const clientId = (await register([redirectUri])).json<{ client_id: string }>().client_id;
    const { verifier, challenge } = pkce();
    const query = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "xyz",
      resource: MCP,
    });
    const redirect = await t.app.inject({ method: "GET", url: `/oauth/authorize?${query}` });
    expect(redirect.statusCode, redirect.body).toBe(302);
    const consentUrl = new URL(redirect.headers.location as string);
    expect(consentUrl.origin + consentUrl.pathname).toBe("http://localhost:8083/authorize");

    const request = {
      clientId,
      redirectUri,
      codeChallenge: challenge,
      codeChallengeMethod: "S256",
      state: "xyz",
      resource: MCP,
    };
    const decided = await t.request("POST", "/v1/oauth/consent", {
      session: person,
      body: { ...request, approve: true },
    });
    expect(decided.statusCode, decided.body).toBe(200);
    const back = new URL(decided.json<{ redirectTo: string }>().redirectTo);
    expect(back.searchParams.get("state")).toBe("xyz");
    expect(back.searchParams.get("iss")).toBe(API);
    return { clientId, verifier, redirectUri, code: back.searchParams.get("code")!, request };
  }

  async function connect(person: Session): Promise<Tokens & { clientId: string }> {
    const { clientId, verifier, redirectUri, code } = await authorize(person);
    const res = await form({
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      client_id: clientId,
      resource: MCP,
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    return { ...res.json<Tokens>(), clientId };
  }

  let rpcId = 0;
  function mcp(token: string | null, method: string, params: Record<string, unknown> = {}) {
    return t.app.inject({
      method: "POST",
      url: "/mcp/focus",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        ...(token && { authorization: `Bearer ${token}` }),
      },
      payload: { jsonrpc: "2.0", id: ++rpcId, method, params },
    });
  }

  /**
   * A JSON-RPC answer: plain JSON, or (for 2025-era requests, which the SDK
   * serves statelessly) the one message of a short SSE stream.
   */
  function rpcResult<T>(body: string): T {
    const json = body.trimStart().startsWith("{")
      ? body
      : body
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5))
          .join("");
    return (JSON.parse(json) as { result: T }).result;
  }

  /** A tools/call's JSON result (or its error text, with isError). */
  async function callTool(token: string, name: string, args: Record<string, unknown> = {}) {
    const res = await mcp(token, "tools/call", { name, arguments: args });
    expect(res.statusCode, res.body).toBe(200);
    const result = rpcResult<{ content: { text: string }[]; isError?: boolean }>(res.body);
    const text = result.content[0]!.text;
    return result.isError ? { error: text } : { data: JSON.parse(text) as unknown };
  }

  describe("discovery", () => {
    it("publishes authorization-server and protected-resource metadata", async () => {
      const as = (await t.app.inject({ url: "/.well-known/oauth-authorization-server" })).json();
      expect(as).toMatchObject({
        issuer: API,
        authorization_endpoint: `${API}/oauth/authorize`,
        token_endpoint: `${API}/oauth/token`,
        registration_endpoint: `${API}/oauth/register`,
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
      for (const path of [
        "/.well-known/oauth-protected-resource/mcp/focus",
        "/.well-known/oauth-protected-resource",
      ]) {
        const prm = (await t.app.inject({ url: path })).json();
        expect(prm).toMatchObject({ resource: MCP, authorization_servers: [API] });
      }
    });

    it("answers a request without a token with a 401 pointing at the metadata", async () => {
      const res = await mcp(null, "initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      });
      expect(res.statusCode).toBe(401);
      expect(res.headers["www-authenticate"]).toBe(
        `Bearer resource_metadata="${API}/.well-known/oauth-protected-resource/mcp/focus", scope="focus"`,
      );
    });
  });

  describe("registration", () => {
    it("registers public clients with Claude's callback or loopback only", async () => {
      const ok = await register([CLAUDE, "http://127.0.0.1:33418/callback"]);
      expect(ok.statusCode).toBe(201);
      expect(ok.json()).toMatchObject({
        client_name: "Claude",
        token_endpoint_auth_method: "none",
      });

      const evil = await register(["https://evil.example.com/callback"]);
      expect(evil.statusCode).toBe(400);
      expect(evil.json().error).toBe("invalid_redirect_uri");
    });

    it("shows a page (never a redirect) for an unknown client or redirect", async () => {
      const clientId = (await register()).json().client_id as string;
      const { challenge } = pkce();
      const bad = new URLSearchParams({
        client_id: clientId,
        redirect_uri: "https://claude.com/api/mcp/auth_callback",
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      const res = await t.app.inject({ url: `/oauth/authorize?${bad}` });
      expect(res.statusCode).toBe(400);
      expect(res.headers["content-type"]).toContain("text/html");
    });

    it("sends a request without PKCE back with an error", async () => {
      const clientId = (await register()).json().client_id as string;
      const q = new URLSearchParams({ client_id: clientId, redirect_uri: CLAUDE, state: "s" });
      const res = await t.app.inject({ url: `/oauth/authorize?${q}` });
      expect(res.statusCode).toBe(302);
      const back = new URL(res.headers.location as string);
      expect(back.searchParams.get("error")).toBe("invalid_request");
      expect(back.searchParams.get("state")).toBe("s");
    });
  });

  describe("consent", () => {
    it("shows who's asking, and needs Focus started first", async () => {
      const person = await t.signup();
      const clientId = (await register()).json().client_id as string;
      const { challenge } = pkce();
      const request = new URLSearchParams({
        clientId,
        redirectUri: CLAUDE,
        codeChallenge: challenge,
        codeChallengeMethod: "S256",
      });
      const info = await t.request("GET", `/v1/oauth/consent?${request}`, { session: person });
      expect(info.json<ConsentInfo>()).toEqual({
        app: "focus",
        clientName: "Claude",
        redirectHost: "claude.ai",
        canConnect: false,
        reason: "Start Trevana Focus first, then connect it.",
      });
      const refused = await t.request("POST", "/v1/oauth/consent", {
        session: person,
        body: {
          clientId,
          redirectUri: CLAUDE,
          codeChallenge: challenge,
          codeChallengeMethod: "S256",
          approve: true,
        },
      });
      expect(refused.statusCode).toBe(403);
      expect(refused.json().error.code).toBe("CANNOT_CONNECT");
    });

    it("sends a refusal back as access_denied", async () => {
      const person = await startFocus();
      const { request } = await authorize(person);
      const res = await t.request("POST", "/v1/oauth/consent", {
        session: person,
        body: { ...request, approve: false },
      });
      const back = new URL(res.json<{ redirectTo: string }>().redirectTo);
      expect(back.searchParams.get("error")).toBe("access_denied");
      expect(back.searchParams.get("code")).toBeNull();
    });
  });

  describe("tokens", () => {
    it("trades a code once, only with the right verifier", async () => {
      const person = await startFocus();
      const wrong = await authorize(person);
      const bad = await form({
        grant_type: "authorization_code",
        code: wrong.code,
        code_verifier: pkce().verifier,
        redirect_uri: CLAUDE,
        client_id: wrong.clientId,
      });
      expect(bad.statusCode).toBe(400);
      expect(bad.json().error).toBe("invalid_grant");

      const right = await authorize(person);
      const trade = {
        grant_type: "authorization_code",
        code: right.code,
        code_verifier: right.verifier,
        redirect_uri: CLAUDE,
        client_id: right.clientId,
      };
      expect((await form(trade)).statusCode).toBe(200);
      const again = await form(trade);
      expect(again.json().error).toBe("invalid_grant");
    });

    it("rotates refresh tokens, and a reused one ends the connection", async () => {
      const person = await startFocus();
      const first = await connect(person);
      const second = await form({
        grant_type: "refresh_token",
        refresh_token: first.refresh_token,
      });
      expect(second.statusCode).toBe(200);
      const rotated = second.json<Tokens>();
      expect(rotated.refresh_token).not.toBe(first.refresh_token);

      // A retry within 30 seconds (a lost response) gets a working pair.
      const retry = await form({ grant_type: "refresh_token", refresh_token: first.refresh_token });
      expect(retry.statusCode).toBe(200);

      // Long after, reusing it looks like theft: the connection ends.
      t.advance(days(1));
      const stolen = await form({
        grant_type: "refresh_token",
        refresh_token: first.refresh_token,
      });
      expect(stolen.json().error).toBe("invalid_grant");
      const after = await form({
        grant_type: "refresh_token",
        refresh_token: rotated.refresh_token,
      });
      expect(after.json().error).toBe("invalid_grant");
    });

    it("keeps connector tokens and app tokens apart", async () => {
      const person = await startFocus();
      const { access_token } = await connect(person);
      const onApi = await t.app.inject({
        url: "/v1/focus/goals",
        headers: { authorization: `Bearer ${access_token}` },
      });
      expect(onApi.statusCode).toBe(401);
      const appTokenOnMcp = await mcp(person.tokens.accessToken, "tools/list");
      expect(appTokenOnMcp.statusCode).toBe(401);
      expect(appTokenOnMcp.headers["www-authenticate"]).toContain('error="invalid_token"');
    });
  });

  describe("the Focus tools", () => {
    it("lists the tools, each with a title and a hint", async () => {
      const { access_token } = await connect(await startFocus());
      const res = await mcp(access_token, "tools/list");
      expect(res.statusCode, res.body).toBe(200);
      const tools = rpcResult<{
        tools: { name: string; title?: string; annotations?: object }[];
      }>(res.body).tools;
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        "add_step",
        "change_goal_status",
        "check_in",
        "create_goal",
        "delete_entry",
        "get_goal",
        "get_today",
        "list_goal_templates",
        "list_goals",
        "log_entry",
        "undo_check_in",
      ]);
      for (const tool of tools) {
        expect(tool.title).toBeTruthy();
        expect(tool.annotations).toBeDefined();
      }
    });

    it("starts a goal, shows it today, and checks a step off", async () => {
      const { access_token } = await connect(await startFocus());
      const created = await callTool(access_token, "create_goal", {
        title: "Strength train 3 times a week",
        shape: "TIMES_PER_WEEK",
        unit: "workouts",
        startValue: null,
        targetValue: 3,
        endDate: "2027-01-05",
        steps: [
          {
            title: "Dumbbell workout, 20 minutes",
            freq: "WEEKLY",
            byWeekday: [2, 4, 6],
            isKey: true,
            countsToward: true,
          },
        ],
      });
      const goal = created.data as GoalDto;
      expect(goal.startDate).toBe(TODAY);
      const step = goal.planItems[0]!;

      const today = (await callTool(access_token, "get_today")).data as {
        date: string;
        goals: { items: { planItemId: string }[] }[];
      };
      expect(today.date).toBe(TODAY);
      expect(today.goals[0]!.items.map((i) => i.planItemId)).toContain(step.id);

      expect((await callTool(access_token, "check_in", { planItemId: step.id })).data).toEqual({
        done: true,
      });
      const list = (await callTool(access_token, "list_goals")).data as GoalList;
      expect(list.goals[0]!.progress.current).toBe(1);
    });

    it("plans one-time steps: in a new goal, and added to an existing one", async () => {
      const { access_token } = await connect(await startFocus());
      const created = await callTool(access_token, "create_goal", {
        title: "Earn a cloud certification",
        shape: "TIMES_PER_WEEK",
        unit: "sessions",
        startValue: null,
        targetValue: 4,
        endDate: "2027-01-19",
        steps: [
          {
            title: "Study 45 minutes",
            freq: "WEEKLY",
            byWeekday: [1, 2, 3, 4],
            isKey: true,
            countsToward: true,
          },
          {
            title: "Book the exam",
            freq: "ONCE",
            dueDate: "2026-11-24",
            isKey: false,
            countsToward: false,
          },
        ],
      });
      const goal = created.data as GoalDto;
      expect(goal.planItems.map((i) => i.when)).toEqual([
        "Every week on Mon, Tue, Wed, Thu",
        "Once, by Nov 24, 2026",
      ]);

      // A one-time key step is refused, with the reason.
      const refused = await callTool(access_token, "create_goal", {
        title: "Run a 5K",
        shape: "DAILY",
        unit: "days",
        startValue: null,
        targetValue: null,
        endDate: null,
        steps: [{ title: "Buy shoes", freq: "ONCE", isKey: true, countsToward: false }],
      });
      expect(refused.error).toContain("can't be the key step");

      const added = await callTool(access_token, "add_step", {
        goalId: goal.id,
        title: "Take a practice exam",
        freq: "ONCE",
        dueDate: "2027-01-05",
      });
      expect((added.data as PlanItemDto).when).toBe("Once, by Jan 5, 2027");
      const today = (await callTool(access_token, "get_today")).data as {
        goals: { items: { title: string; oneOff: boolean; dueDate: string | null }[] }[];
      };
      expect(today.goals[0]!.items.filter((i) => i.oneOff).map((i) => i.title)).toEqual([
        "Book the exam",
        "Take a practice exam",
      ]);
    });

    it("refuses a weight goal when the coach learned it shouldn't set one", async () => {
      const person = await startFocus();
      await t.db.focusProfileFact.create({
        data: {
          userId: person.user.id,
          kind: "HEALTH",
          text: "History of disordered eating",
          noWeightTargets: true,
          createdAt: new Date(),
        },
      });
      const { access_token } = await connect(person);
      const res = await callTool(access_token, "create_goal", {
        title: "Lose 10 pounds",
        shape: "REACH",
        unit: "lb",
        startValue: 190,
        targetValue: 180,
        endDate: "2027-02-01",
        steps: [{ title: "Walk 30 minutes", freq: "DAILY", isKey: true, countsToward: false }],
      });
      expect(res.error).toContain("INVALID_GOAL");
      expect(res.error).toContain("weight target");
      expect(res.error).not.toContain("disordered");
    });

    it("stops working the moment the connection is removed", async () => {
      const person = await startFocus();
      const { access_token, refresh_token } = await connect(person);
      const list = await t.request("GET", "/v1/oauth/connections?app=focus", { session: person });
      const [connection] = list.json<ConnectionList>().connections;
      expect(connection).toMatchObject({ clientName: "Claude", redirectHost: "claude.ai" });

      const removed = await t.request("DELETE", `/v1/oauth/connections/${connection!.id}`, {
        session: person,
      });
      expect(removed.statusCode).toBe(204);
      expect((await mcp(access_token, "tools/list")).statusCode).toBe(401);
      const refresh = await form({ grant_type: "refresh_token", refresh_token });
      expect(refresh.json().error).toBe("invalid_grant");
      const after = await t.request("GET", "/v1/oauth/connections?app=focus", { session: person });
      expect(after.json<ConnectionList>().connections).toEqual([]);
    });

    it("answers someone who hasn't started Focus with a tool error", async () => {
      const person = await startFocus();
      const { access_token } = await connect(person);
      await t.db.focusProfile.delete({ where: { userId: person.user.id } });
      const res = await callTool(access_token, "list_goals");
      expect(res.error).toContain("FOCUS_NOT_STARTED");
    });
  });
});
