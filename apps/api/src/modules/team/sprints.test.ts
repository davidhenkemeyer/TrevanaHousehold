import type {
  Backlog,
  CreateWorkspaceInviteResponse,
  Sprint,
  SprintDetail,
  SprintList,
  Task,
  TaskDetail,
  TimeOff,
  Workload,
  WorkspaceDetail,
} from "@trevana/team-contracts";
import { describe, expect, it } from "vitest";
import { type Session, days, useTestApp } from "../../test/harness.js";

// The harness clock starts on Tuesday 2026-11-10 (06:00 in Chicago).
describe("Trevana Team: sprints, workload, and time off", () => {
  const t = useTestApp();
  const ws = (id: string, path = "") => `/v1/team/workspaces/${id}${path}`;

  async function workspace() {
    const admin = await t.signup({ displayName: "Olivia" });
    const res = await t.request("POST", "/v1/team/workspaces", {
      session: admin,
      body: { name: "Northwind Office", timeZone: "America/Chicago" },
    });
    expect(res.statusCode).toBe(201);
    const detail = res.json<WorkspaceDetail>();
    const id = detail.workspace.id;
    const teamId = detail.teams[0]!.id;
    return {
      admin,
      id,
      teamId,
      adminId: detail.me.memberId,
      team: (path = "") => ws(id, `/teams/${teamId}${path}`),
    };
  }

  async function join(admin: Session, workspaceId: string, email: string) {
    const invite = await t.request("POST", ws(workspaceId, "/invites"), {
      session: admin,
      body: { email },
    });
    const token = invite.json<CreateWorkspaceInviteResponse>().url.split("/join/")[1]!;
    const person = await t.signup({ email, displayName: email.split("@")[0]! });
    const accepted = await t.request("POST", "/v1/team/invites/accept", {
      session: person,
      body: { token },
    });
    return { session: person, memberId: accepted.json<{ memberId: string }>().memberId };
  }

  async function task(session: Session, workspaceId: string, body: Record<string, unknown>) {
    const res = await t.request("POST", ws(workspaceId, "/tasks"), { session, body });
    expect(res.statusCode).toBe(201);
    return res.json<Task>();
  }

  async function sprintsOn(w: Awaited<ReturnType<typeof workspace>>) {
    const res = await t.request("PATCH", w.team(), {
      session: w.admin,
      body: { sprintsEnabled: true },
    });
    expect(res.statusCode).toBe(200);
  }

  describe("sprints", () => {
    it("are off until a manager turns them on", async () => {
      const w = await workspace();
      const off = await t.request("GET", w.team("/sprints"), { session: w.admin });
      expect(off.json()).toMatchObject({ error: { code: "SPRINTS_OFF" } });
      await sprintsOn(w);
      const on = await t.request("GET", w.team("/sprints"), { session: w.admin });
      expect(on.json<SprintList>()).toMatchObject({
        sprints: [],
        velocity: { averageMinutes: null },
      });
    });

    it("plans from the backlog, burns down, and carries unfinished work over", async () => {
      const w = await workspace();
      await sprintsOn(w);
      const a = await task(w.admin, w.id, {
        teamId: w.teamId,
        title: "Payroll prep",
        estimateMinutes: 240,
        assigneeIds: [w.adminId],
      });
      const b = await task(w.admin, w.id, {
        teamId: w.teamId,
        title: "Supply order",
        estimateMinutes: 120,
        assigneeIds: [w.adminId],
      });
      const c = await task(w.admin, w.id, { teamId: w.teamId, title: "Vendor check-in" });

      // New tasks go to the bottom of the backlog; moving reorders it.
      const moved = await t.request("POST", w.team("/backlog/move"), {
        session: w.admin,
        body: { taskId: c.id, beforeTaskId: a.id },
      });
      expect(moved.json<Backlog>().tasks.map((x) => x.title)).toEqual([
        "Vendor check-in",
        "Payroll prep",
        "Supply order",
      ]);

      const created = await t.request("POST", w.team("/sprints"), {
        session: w.admin,
        body: { weeks: 2, goal: "Close November" },
      });
      expect(created.statusCode).toBe(201);
      const sprint = created.json<Sprint>();
      expect(sprint).toMatchObject({
        number: 1,
        status: "PLANNED",
        startDate: "2026-11-10",
        endDate: "2026-11-23",
        weeks: 2,
      });

      const planned = await t.request("POST", w.team(`/sprints/${sprint.id}/tasks`), {
        session: w.admin,
        body: { add: [a.id, b.id, c.id] },
      });
      const detail = planned.json<SprintDetail>();
      expect(detail.sprint).toMatchObject({
        plannedMinutes: 360,
        unestimatedCount: 1,
        taskCount: 3,
      });
      // One person at 40 hours a week, over two weeks.
      expect(detail.sprint.capacityMinutes).toBe(2 * 2400);
      expect(detail.sprint.fit).toBe("FITS");
      const backlog = await t.request("GET", w.team("/backlog"), { session: w.admin });
      expect(backlog.json<Backlog>().tasks).toEqual([]);

      const started = await t.request("POST", w.team(`/sprints/${sprint.id}/start`), {
        session: w.admin,
      });
      expect(started.json<SprintDetail>().sprint.status).toBe("ACTIVE");

      // Payroll is done the next day; the burndown shows it.
      t.advance(days(1));
      const admin = await t.refresh(w.admin);
      const done = await t.request("POST", ws(w.id, `/tasks/${a.id}/actions`), {
        session: admin,
        body: { action: "complete" },
      });
      expect(done.json<TaskDetail>().task.status).toBe("DONE");
      const read = await t.request("GET", w.team(`/sprints/${sprint.id}`), { session: admin });
      const burn = read.json<SprintDetail>().burndown;
      expect(burn).toHaveLength(14);
      expect(burn.slice(0, 3).map((p) => p.remainingMinutes)).toEqual([360, 120, null]);
      expect(burn[0]!.idealMinutes).toBe(360);
      expect(burn[13]!.idealMinutes).toBe(0);

      // Finishing carries the rest into a new sprint, without changing their status.
      const finished = await t.request("POST", w.team(`/sprints/${sprint.id}/finish`), {
        session: admin,
      });
      expect(finished.json<SprintDetail>().sprint).toMatchObject({
        status: "COMPLETED",
        completedMinutes: 240,
      });
      const list = (
        await t.request("GET", w.team("/sprints"), { session: admin })
      ).json<SprintList>();
      expect(list.sprints.map((s) => [s.number, s.status])).toEqual([
        [2, "PLANNED"],
        [1, "COMPLETED"],
      ]);
      expect(list.sprints[0]).toMatchObject({ startDate: "2026-11-24", taskCount: 2 });
      expect(list.velocity).toMatchObject({ averageMinutes: 240 });
      const carried = await t.request("GET", ws(w.id, `/tasks/${b.id}`), { session: admin });
      const view = carried.json<TaskDetail>();
      expect(view.task).toMatchObject({
        status: "OPEN",
        sprintId: list.sprints[0]!.id,
        carriedOverFrom: 1,
      });
      expect(view.events.at(-1)).toMatchObject({
        action: "sprint",
        note: "Carried over from Sprint 1",
      });
    });

    it("keeps everything when Sprints are turned off and on", async () => {
      const w = await workspace();
      await sprintsOn(w);
      const sprint = (
        await t.request("POST", w.team("/sprints"), { session: w.admin, body: { weeks: 1 } })
      ).json<Sprint>();
      await t.request("PATCH", w.team(), { session: w.admin, body: { sprintsEnabled: false } });
      const hidden = await t.request("GET", w.team("/sprints"), { session: w.admin });
      expect(hidden.statusCode).toBe(409);
      await sprintsOn(w);
      const back = await t.request("GET", w.team("/sprints"), { session: w.admin });
      expect(back.json<SprintList>().sprints.map((s) => s.id)).toEqual([sprint.id]);
    });

    it("lets only managers plan, start, and finish", async () => {
      const w = await workspace();
      await sprintsOn(w);
      const sam = await join(w.admin, w.id, "sam@northwind.example");
      const res = await t.request("POST", w.team("/sprints"), {
        session: sam.session,
        body: { weeks: 1 },
      });
      expect(res.json()).toMatchObject({ error: { code: "MANAGER_REQUIRED" } });
      const read = await t.request("GET", w.team("/sprints"), { session: sam.session });
      expect(read.statusCode).toBe(200);
    });

    it("allows one running sprint per team", async () => {
      const w = await workspace();
      await sprintsOn(w);
      const one = (
        await t.request("POST", w.team("/sprints"), { session: w.admin, body: { weeks: 1 } })
      ).json<Sprint>();
      const two = (
        await t.request("POST", w.team("/sprints"), { session: w.admin, body: { weeks: 1 } })
      ).json<Sprint>();
      expect(two.startDate).toBe("2026-11-17");
      await t.request("POST", w.team(`/sprints/${one.id}/start`), { session: w.admin });
      const again = await t.request("POST", w.team(`/sprints/${two.id}/start`), {
        session: w.admin,
      });
      expect(again.json()).toMatchObject({ error: { code: "SPRINT_ALREADY_ACTIVE" } });
    });

    it("needs Pro to turn on, and pauses when Pro ends", async () => {
      const w = await workspace();
      await sprintsOn(w);
      t.advance(days(31));
      const admin = await t.refresh(w.admin);
      const paused = await t.request("GET", w.team("/sprints"), { session: admin });
      expect(paused.json()).toMatchObject({
        error: { code: "PRO_REQUIRED", details: { feature: "sprints" } },
      });
      // Turning off is always allowed; turning on again needs Pro.
      const off = await t.request("PATCH", w.team(), {
        session: admin,
        body: { sprintsEnabled: false },
      });
      expect(off.statusCode).toBe(200);
      const on = await t.request("PATCH", w.team(), {
        session: admin,
        body: { sprintsEnabled: true },
      });
      expect(on.json()).toMatchObject({ error: { code: "PRO_REQUIRED" } });
    });
  });

  describe("workload and time off", () => {
    it("plans hours by week, splits shared work, and takes out time off", async () => {
      const w = await workspace();
      const sam = await join(w.admin, w.id, "sam@northwind.example");
      // Due this Friday, shared; due next week; overdue; undated.
      await task(w.admin, w.id, {
        teamId: w.teamId,
        title: "Report",
        estimateMinutes: 240,
        assigneeIds: [w.adminId, sam.memberId],
        dueAt: "2026-11-13T22:00:00.000Z",
      });
      await task(w.admin, w.id, {
        teamId: w.teamId,
        title: "Close",
        estimateMinutes: 600,
        assigneeIds: [sam.memberId],
        dueAt: "2026-11-18T22:00:00.000Z",
      });
      await task(w.admin, w.id, {
        teamId: w.teamId,
        title: "Late",
        estimateMinutes: 60,
        assigneeIds: [w.adminId],
        dueAt: "2026-11-02T22:00:00.000Z",
      });
      await task(w.admin, w.id, {
        teamId: w.teamId,
        title: "Someday",
        estimateMinutes: 90,
        assigneeIds: [w.adminId],
      });

      // Sam is away all next week.
      const away = await t.request("POST", ws(w.id, "/time-off"), {
        session: sam.session,
        body: { memberId: sam.memberId, startDate: "2026-11-16", endDate: "2026-11-20" },
      });
      expect(away.statusCode).toBe(201);

      const res = await t.request("GET", ws(w.id, "/workload?weeks=2"), { session: sam.session });
      const load = res.json<Workload>();
      expect(load.weeks.map((x) => x.start)).toEqual(["2026-11-09", "2026-11-16"]);
      const [olivia, samRow] = load.people;
      expect(olivia!.weeks.map((c) => c.plannedMinutes)).toEqual([180, 0]);
      expect(olivia!.unscheduledMinutes).toBe(90);
      // This week counts from today (Tuesday): 4 of 5 workdays.
      expect(samRow!.weeks[0]).toMatchObject({ plannedMinutes: 120, capacityMinutes: 1920 });
      expect(samRow!.weeks[1]).toMatchObject({
        plannedMinutes: 600,
        capacityMinutes: 0,
        awayDays: 5,
        overloaded: true,
      });
      expect(load.timeOff).toHaveLength(1);
    });

    it("lets people manage their own time off, and managers anyone's", async () => {
      const w = await workspace();
      const sam = await join(w.admin, w.id, "sam@northwind.example");
      const forOlivia = await t.request("POST", ws(w.id, "/time-off"), {
        session: sam.session,
        body: { memberId: w.adminId, startDate: "2026-11-16", endDate: "2026-11-16" },
      });
      expect(forOlivia.json()).toMatchObject({ error: { code: "MANAGER_REQUIRED" } });
      const forSam = await t.request("POST", ws(w.id, "/time-off"), {
        session: w.admin,
        body: { memberId: sam.memberId, startDate: "2026-11-16", endDate: "2026-11-17" },
      });
      expect(forSam.statusCode).toBe(201);
      const backwards = await t.request("POST", ws(w.id, "/time-off"), {
        session: sam.session,
        body: { memberId: sam.memberId, startDate: "2026-11-20", endDate: "2026-11-19" },
      });
      expect(backwards.json()).toMatchObject({ error: { code: "INVALID_TIME_OFF" } });
      const removed = await t.request(
        "DELETE",
        ws(w.id, `/time-off/${forSam.json<TimeOff>().id}`),
        {
          session: sam.session,
        },
      );
      expect(removed.statusCode).toBe(204);
    });

    it("is part of Pro", async () => {
      const w = await workspace();
      t.advance(days(31));
      const admin = await t.refresh(w.admin);
      const res = await t.request("GET", ws(w.id, "/workload"), { session: admin });
      expect(res.json()).toMatchObject({
        error: { code: "PRO_REQUIRED", details: { feature: "workload" } },
      });
    });
  });
});
