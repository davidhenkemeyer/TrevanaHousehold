import { describe, expect, it } from "vitest";
import {
  type TaskActor,
  type TaskFacts,
  applyTaskAction,
  availableTaskActions,
  isOverdue,
} from "./tasks.js";

const member = (extra: Partial<TaskActor> = {}): TaskActor => ({
  role: "MEMBER",
  isAssignee: false,
  isReviewer: false,
  isCreator: false,
  ...extra,
});
const manager = member({ role: "MANAGER" });
const task = (extra: Partial<TaskFacts> = {}): TaskFacts => ({
  status: "OPEN",
  hasAssignees: true,
  hasReviewer: false,
  ...extra,
});

describe("task state machine", () => {
  it("lets an assignee start, stop, and complete their task", () => {
    const me = member({ isAssignee: true });
    expect(applyTaskAction(task(), "start", me)).toEqual({
      ok: true,
      status: "IN_PROGRESS",
      assignActor: false,
    });
    expect(applyTaskAction(task({ status: "IN_PROGRESS" }), "stop", me)).toMatchObject({
      status: "OPEN",
    });
    expect(applyTaskAction(task(), "complete", me)).toMatchObject({ status: "DONE" });
  });

  it("keeps members off someone else's task, but lets anyone take unassigned work", () => {
    expect(applyTaskAction(task(), "start", member())).toMatchObject({
      ok: false,
      code: "NOT_ASSIGNED",
    });
    expect(applyTaskAction(task({ hasAssignees: false }), "start", member())).toEqual({
      ok: true,
      status: "IN_PROGRESS",
      assignActor: true,
    });
    expect(applyTaskAction(task(), "complete", manager)).toMatchObject({ ok: true });
  });

  it("sends work to review when there's a reviewer, unless the reviewer finishes it", () => {
    const reviewed = task({ hasReviewer: true });
    expect(applyTaskAction(reviewed, "complete", member({ isAssignee: true }))).toMatchObject({
      status: "IN_REVIEW",
    });
    expect(
      applyTaskAction(reviewed, "complete", member({ isAssignee: true, isReviewer: true })),
    ).toMatchObject({ status: "DONE" });
  });

  it("lets the reviewer or a manager approve or send back, and nobody else", () => {
    const waiting = task({ status: "IN_REVIEW", hasReviewer: true });
    expect(applyTaskAction(waiting, "approve", member({ isReviewer: true }))).toMatchObject({
      status: "DONE",
    });
    expect(applyTaskAction(waiting, "sendBack", manager)).toMatchObject({ status: "IN_PROGRESS" });
    expect(applyTaskAction(waiting, "approve", member({ isAssignee: true }))).toMatchObject({
      ok: false,
      code: "REVIEWER_REQUIRED",
    });
  });

  it("cancels for managers and creators, and reopens for managers", () => {
    expect(applyTaskAction(task(), "cancel", member({ isCreator: true }))).toMatchObject({
      status: "CANCELED",
    });
    expect(applyTaskAction(task(), "cancel", member({ isAssignee: true }))).toMatchObject({
      ok: false,
    });
    expect(applyTaskAction(task({ status: "DONE" }), "reopen", manager)).toMatchObject({
      status: "OPEN",
    });
    expect(
      applyTaskAction(task({ status: "DONE" }), "reopen", member({ isCreator: true })),
    ).toMatchObject({
      ok: false,
    });
  });

  it("lists what an actor can do now", () => {
    expect(availableTaskActions(task(), member({ isAssignee: true }))).toEqual([
      "start",
      "complete",
    ]);
    expect(availableTaskActions(task({ status: "IN_REVIEW" }), manager)).toEqual([
      "approve",
      "sendBack",
      "cancel",
    ]);
    expect(availableTaskActions(task({ status: "DONE" }), member({ isAssignee: true }))).toEqual(
      [],
    );
  });

  it("flags overdue work, but not work waiting for review or finished", () => {
    const now = new Date("2026-12-03T12:00:00Z");
    const past = new Date("2026-12-02T12:00:00Z");
    expect(isOverdue({ status: "OPEN", dueAt: past }, now)).toBe(true);
    expect(isOverdue({ status: "IN_REVIEW", dueAt: past }, now)).toBe(false);
    expect(isOverdue({ status: "DONE", dueAt: past }, now)).toBe(false);
    expect(isOverdue({ status: "OPEN", dueAt: null }, now)).toBe(false);
  });
});
