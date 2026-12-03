import type {
  CreateWorkspaceInviteResponse,
  MyWorkspaces,
  Task,
  TaskDetail,
  Today,
  WorkspaceDetail,
} from "@trevana/team-contracts";
import { describe, expect, it } from "vitest";
import { type Session, days, useTestApp } from "../../test/harness.js";

describe("Trevana Team", () => {
  const t = useTestApp();
  const ws = (id: string, path = "") => `/v1/team/workspaces/${id}${path}`;

  async function workspace(admin?: Session, name = "Northwind Office") {
    const owner = admin ?? (await t.signup({ displayName: "Olivia" }));
    const res = await t.request("POST", "/v1/team/workspaces", {
      session: owner,
      body: { name, timeZone: "America/Chicago" },
    });
    expect(res.statusCode).toBe(201);
    const detail = res.json<WorkspaceDetail>();
    return { admin: owner, detail, id: detail.workspace.id, teamId: detail.teams[0]!.id };
  }

  /** Invites `email` and has them sign up and accept. Returns their session and member id. */
  async function join(admin: Session, workspaceId: string, email: string, role = "MEMBER") {
    const invite = await t.request("POST", ws(workspaceId, "/invites"), {
      session: admin,
      body: { email, role },
    });
    expect(invite.statusCode).toBe(201);
    const token = invite.json<CreateWorkspaceInviteResponse>().url.split("/join/")[1]!;
    const person = await t.signup({ email, displayName: email.split("@")[0]! });
    const accepted = await t.request("POST", "/v1/team/invites/accept", {
      session: person,
      body: { token },
    });
    expect(accepted.statusCode).toBe(200);
    return { session: person, memberId: accepted.json<{ memberId: string }>().memberId };
  }

  async function createTask(session: Session, workspaceId: string, body: Record<string, unknown>) {
    const res = await t.request("POST", ws(workspaceId, "/tasks"), { session, body });
    expect(res.statusCode).toBe(201);
    return res.json<Task>();
  }

  async function act(session: Session, workspaceId: string, taskId: string, body: object) {
    return t.request("POST", ws(workspaceId, `/tasks/${taskId}/actions`), { session, body });
  }

  describe("one login, separate products", () => {
    it("lets one account use Family only, Team only, or both", async () => {
      const person = await t.signup({ displayName: "Sam" });
      const none = await t.request("GET", "/v1/team/workspaces", { session: person });
      expect(none.json<MyWorkspaces>().workspaces).toEqual([]);

      const { id } = await workspace(person);
      const mine = await t.request("GET", "/v1/team/workspaces", { session: person });
      expect(mine.json<MyWorkspaces>().workspaces).toMatchObject([
        { id, name: "Northwind Office", role: "ADMIN" },
      ]);
      // Team doesn't create a family, and Family's view of the account is unchanged.
      const me = await t.request("GET", "/v1/me", { session: person });
      expect(me.json<{ memberships: unknown[] }>().memberships).toEqual([]);

      // The same account can also have a family.
      await t.createFamily(person, "The Sams");
      const both = await t.request("GET", "/v1/me", { session: person });
      expect(both.json<{ memberships: unknown[] }>().memberships).toHaveLength(1);
      const stillTeam = await t.request("GET", "/v1/team/workspaces", { session: person });
      expect(stillTeam.json<MyWorkspaces>().workspaces).toHaveLength(1);
    });

    it("starts a workspace with its creator as admin, a General team, and a 30-day Pro trial", async () => {
      const { detail } = await workspace();
      expect(detail.me.role).toBe("ADMIN");
      expect(detail.teams).toMatchObject([{ name: "General", memberIds: [detail.me.memberId] }]);
      expect(detail.workspace).toMatchObject({
        timeTracking: true,
        plan: { tier: "PRO", reason: "TRIAL" },
      });
      expect(new Date(detail.workspace.plan.endsAt!).getTime() - t.deps().now().getTime()).toBe(
        days(30),
      );
    });

    it("hides a workspace from outsiders (404, not 403)", async () => {
      const { id } = await workspace();
      const outsider = await t.signup();
      const res = await t.request("GET", ws(id), { session: outsider });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ error: { code: "WORKSPACE_NOT_FOUND" } });
    });
  });

  describe("invites and members", () => {
    it("emails a join link, and only the invited address can accept", async () => {
      const { admin, id, teamId } = await workspace();
      const invite = await t.request("POST", ws(id, "/invites"), {
        session: admin,
        body: { email: "pat@northwind.example" },
      });
      const body = invite.json<CreateWorkspaceInviteResponse>();
      expect(body).toMatchObject({ emailed: true, invite: { role: "MEMBER" } });
      expect(body.url).toMatch(/^http:\/\/localhost:8082\/join\//);
      const sent = t.email.messages.find((m) => m.to === "pat@northwind.example");
      expect(sent?.subject).toBe("Olivia invited you to Northwind Office on Trevana Team");
      expect(sent?.text).toContain(body.url);

      const token = body.url.split("/join/")[1]!;
      const preview = await t.request("POST", "/v1/team/invites/preview", { body: { token } });
      expect(preview.json()).toMatchObject({
        workspaceName: "Northwind Office",
        inviterName: "Olivia",
      });

      const stranger = await t.signup({ email: "someone@else.example" });
      const wrong = await t.request("POST", "/v1/team/invites/accept", {
        session: stranger,
        body: { token },
      });
      expect(wrong.json()).toMatchObject({ error: { code: "INVITE_EMAIL_MISMATCH" } });

      const pat = await t.signup({ email: "pat@northwind.example", displayName: "Pat" });
      const ok = await t.request("POST", "/v1/team/invites/accept", {
        session: pat,
        body: { token },
      });
      expect(ok.statusCode).toBe(200);
      const detail = (await t.request("GET", ws(id), { session: pat })).json<WorkspaceDetail>();
      expect(detail.me.role).toBe("MEMBER");
      expect(detail.teams.find((team) => team.id === teamId)?.memberIds).toContain(
        detail.me.memberId,
      );
      // Used once.
      const again = await t.request("POST", "/v1/team/invites/accept", {
        session: pat,
        body: { token },
      });
      expect(again.statusCode).toBe(404);
    });

    it("lets only admins invite, and keeps a last admin", async () => {
      const { admin, id, detail } = await workspace();
      const member = await join(admin, id, "max@northwind.example");
      const blocked = await t.request("POST", ws(id, "/invites"), {
        session: member.session,
        body: { email: "x@northwind.example" },
      });
      expect(blocked.json()).toMatchObject({ error: { code: "ADMIN_REQUIRED" } });
      const demote = await t.request("PATCH", ws(id, `/members/${detail.me.memberId}`), {
        session: admin,
        body: { role: "MEMBER" },
      });
      expect(demote.json()).toMatchObject({ error: { code: "LAST_ADMIN" } });
    });

    it("counts pending invites toward Free's 5 people once the trial ends", async () => {
      const { admin, id } = await workspace();
      t.advance(days(31));
      const later = await t.refresh(admin);
      for (const n of [1, 2, 3, 4]) {
        const res = await t.request("POST", ws(id, "/invites"), {
          session: later,
          body: { email: `p${n}@northwind.example` },
        });
        expect(res.statusCode).toBe(201);
      }
      const sixth = await t.request("POST", ws(id, "/invites"), {
        session: later,
        body: { email: "p5@northwind.example" },
      });
      expect(sixth.json()).toMatchObject({
        error: { code: "PRO_REQUIRED", details: { feature: "extraMembers" } },
      });
      const team = await t.request("POST", ws(id, "/teams"), {
        session: later,
        body: { name: "Front desk" },
      });
      expect(team.json()).toMatchObject({
        error: { code: "PRO_REQUIRED", details: { feature: "extraTeams" } },
      });
    });

    it("puts a removed person's open work back up for grabs and keeps their history", async () => {
      const { admin, id, teamId } = await workspace();
      const pat = await join(admin, id, "pat@northwind.example");
      const open = await createTask(admin, id, {
        teamId,
        title: "Order paper",
        assigneeIds: [pat.memberId],
      });
      const done = await createTask(admin, id, {
        teamId,
        title: "Water plants",
        assigneeIds: [pat.memberId],
      });
      await act(pat.session, id, done.id, { action: "complete" });

      const removed = await t.request("DELETE", ws(id, `/members/${pat.memberId}`), {
        session: admin,
      });
      expect(removed.statusCode).toBe(204);
      const openNow = (
        await t.request("GET", ws(id, `/tasks/${open.id}`), { session: admin })
      ).json<TaskDetail>();
      expect(openNow.task.assigneeIds).toEqual([]);
      const doneNow = (
        await t.request("GET", ws(id, `/tasks/${done.id}`), { session: admin })
      ).json<TaskDetail>();
      expect(doneNow.task.assigneeIds).toEqual([pat.memberId]);
      expect((await t.request("GET", ws(id), { session: pat.session })).statusCode).toBe(404);
    });
  });

  describe("tasks", () => {
    it("numbers tasks, sends reviewed work to review, and lets the reviewer approve", async () => {
      const { admin, id, teamId, detail } = await workspace();
      const pat = await join(admin, id, "pat@northwind.example");
      const first = await createTask(admin, id, { teamId, title: "Submit payroll" });
      const task = await createTask(admin, id, {
        teamId,
        title: "Order printer paper",
        assigneeIds: [pat.memberId],
        reviewerId: detail.me.memberId,
        checklist: [{ text: "Check the supply closet", done: false }],
      });
      expect(task.number).toBe(first.number + 1);
      expect(task).toMatchObject({
        status: "OPEN",
        availableActions: ["start", "complete", "cancel"],
      });

      const started = await act(pat.session, id, task.id, {
        action: "start",
        expectedVersion: task.version,
      });
      expect(started.json<TaskDetail>().task.status).toBe("IN_PROGRESS");
      const done = await act(pat.session, id, task.id, { action: "complete" });
      expect(done.json<TaskDetail>().task).toMatchObject({
        status: "IN_REVIEW",
        availableActions: [],
      });

      const review = (await t.request("GET", ws(id, "/today"), { session: admin })).json<Today>();
      expect(review.toReview.map((r) => r.id)).toEqual([task.id]);

      const approved = await act(admin, id, task.id, { action: "approve" });
      const detailAfter = approved.json<TaskDetail>();
      expect(detailAfter.task).toMatchObject({ status: "DONE" });
      expect(detailAfter.task.completedAt).not.toBeNull();
      expect(detailAfter.events.map((e) => e.action)).toEqual([
        "created",
        "start",
        "complete",
        "approve",
      ]);
    });

    it("needs a note to send work back, and keeps the note as a comment", async () => {
      const { admin, id, teamId, detail } = await workspace();
      const pat = await join(admin, id, "pat@northwind.example");
      const task = await createTask(admin, id, {
        teamId,
        title: "Book the fire inspection",
        assigneeIds: [pat.memberId],
        reviewerId: detail.me.memberId,
      });
      await act(pat.session, id, task.id, { action: "complete" });
      const noNote = await act(admin, id, task.id, { action: "sendBack" });
      expect(noNote.json()).toMatchObject({ error: { code: "NOTE_REQUIRED" } });
      const back = await act(admin, id, task.id, {
        action: "sendBack",
        note: "Pick a weekday, please.",
      });
      const body = back.json<TaskDetail>();
      expect(body.task.status).toBe("IN_PROGRESS");
      expect(body.comments.map((c) => c.body)).toEqual(["Pick a weekday, please."]);
    });

    it("keeps members off other people's tasks, lets anyone take unassigned work, and catches stale changes", async () => {
      const { admin, id, teamId, detail } = await workspace();
      const pat = await join(admin, id, "pat@northwind.example");
      const max = await join(admin, id, "max@northwind.example");
      const patsTask = await createTask(admin, id, {
        teamId,
        title: "Mail invoices",
        assigneeIds: [pat.memberId],
      });
      const blocked = await act(max.session, id, patsTask.id, { action: "start" });
      expect(blocked.json()).toMatchObject({ error: { code: "NOT_ASSIGNED" } });

      const open = await createTask(admin, id, { teamId, title: "Restock the kitchen" });
      const grabs = (
        await t.request("GET", ws(id, "/today"), { session: max.session })
      ).json<Today>();
      expect(grabs.upForGrabs.map((g) => g.id)).toContain(open.id);
      const taken = await act(max.session, id, open.id, {
        action: "start",
        expectedVersion: open.version,
      });
      expect(taken.json<TaskDetail>().task.assigneeIds).toEqual([max.memberId]);
      const stale = await act(admin, id, open.id, {
        action: "complete",
        expectedVersion: open.version,
      });
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toMatchObject({ error: { code: "STALE_TASK" } });
      expect(detail.me.role).toBe("ADMIN");
    });

    it("sorts Today into overdue, due today, and upcoming", async () => {
      const { admin, id, teamId, detail } = await workspace();
      const now = t.deps().now().getTime();
      const mine = { teamId, assigneeIds: [detail.me.memberId] };
      const late = await createTask(admin, id, {
        ...mine,
        title: "Late",
        dueAt: new Date(now - 3_600_000).toISOString(),
      });
      const soon = await createTask(admin, id, {
        ...mine,
        title: "Soon",
        dueAt: new Date(now + 3_600_000).toISOString(),
      });
      const later = await createTask(admin, id, {
        ...mine,
        title: "Later",
        dueAt: new Date(now + days(3)).toISOString(),
      });
      const today = (await t.request("GET", ws(id, "/today"), { session: admin })).json<Today>();
      expect(today.overdue.map((x) => x.id)).toEqual([late.id]);
      expect(today.overdue[0]?.overdue).toBe(true);
      expect(today.dueToday.map((x) => x.id)).toEqual([soon.id]);
      expect(today.upcoming.map((x) => x.id)).toEqual([later.id]);
    });
  });

  describe("time tracking", () => {
    it("logs time against a task, shows only your own entries, and can be turned off", async () => {
      const { admin, id, teamId } = await workspace();
      const pat = await join(admin, id, "pat@northwind.example");
      const task = await createTask(admin, id, {
        teamId,
        title: "Month-end close",
        estimateMinutes: 240,
      });
      for (const [session, minutes] of [
        [admin, 60],
        [pat.session, 90],
      ] as const) {
        const res = await t.request("POST", ws(id, `/tasks/${task.id}/time`), {
          session,
          body: { minutes },
        });
        expect(res.statusCode).toBe(201);
      }
      const asPat = (
        await t.request("GET", ws(id, `/tasks/${task.id}`), { session: pat.session })
      ).json<TaskDetail>();
      expect(asPat.task).toMatchObject({ estimateMinutes: 240, loggedMinutes: 150 });
      expect(asPat.timeEntries.map((e) => e.minutes)).toEqual([90]);

      const off = await t.request("PATCH", ws(id), {
        session: admin,
        body: { timeTracking: false },
      });
      expect(off.json<WorkspaceDetail>().workspace.timeTracking).toBe(false);
      const refused = await t.request("POST", ws(id, `/tasks/${task.id}/time`), {
        session: pat.session,
        body: { minutes: 30 },
      });
      expect(refused.json()).toMatchObject({ error: { code: "TIME_TRACKING_OFF" } });
      const hidden = (
        await t.request("GET", ws(id, `/tasks/${task.id}`), { session: pat.session })
      ).json<TaskDetail>();
      expect(hidden.task.loggedMinutes).toBeNull();
      expect(hidden.timeEntries).toEqual([]);

      // Turning it back on shows everything again.
      await t.request("PATCH", ws(id), { session: admin, body: { timeTracking: true } });
      const back = (
        await t.request("GET", ws(id, `/tasks/${task.id}`), { session: pat.session })
      ).json<TaskDetail>();
      expect(back.task.loggedMinutes).toBe(150);
    });

    it("lets only admins turn time tracking off", async () => {
      const { admin, id } = await workspace();
      const pat = await join(admin, id, "pat@northwind.example");
      const res = await t.request("PATCH", ws(id), {
        session: pat.session,
        body: { timeTracking: false },
      });
      expect(res.json()).toMatchObject({ error: { code: "ADMIN_REQUIRED" } });
    });
  });
});
