import type { Task } from "@trevana/team-contracts";
import { describe, expect, it } from "vitest";
import {
  boardColumnsPerRow,
  byColumn,
  dueFromInput,
  dueLabel,
  inputFromDue,
  orderedActions,
  timeLabel,
} from "./tasks";

const task = (extra: Partial<Task>): Task => ({
  id: "t",
  number: 1,
  teamId: "team",
  title: "Order paper",
  description: "",
  status: "OPEN",
  dueAt: null,
  overdue: false,
  assigneeIds: [],
  reviewerId: null,
  createdById: "m",
  estimateMinutes: null,
  loggedMinutes: null,
  checklist: [],
  commentCount: 0,
  version: 0,
  availableActions: [],
  createdAt: "2026-12-01T12:00:00.000Z",
  completedAt: null,
  sprintId: null,
  carriedOverFrom: null,
  ...extra,
});

describe("task helpers", () => {
  it("sorts tasks into board columns and leaves canceled ones off", () => {
    const columns = byColumn([
      task({ id: "a" }),
      task({ id: "b", status: "IN_REVIEW" }),
      task({ id: "c", status: "CANCELED" }),
      task({ id: "d", status: "DONE" }),
    ]);
    expect(columns.OPEN.map((t) => t.id)).toEqual(["a"]);
    expect(columns.IN_REVIEW.map((t) => t.id)).toEqual(["b"]);
    expect(columns.DONE.map((t) => t.id)).toEqual(["d"]);
    expect(columns.IN_PROGRESS).toEqual([]);
  });

  it("puts the likely next action first", () => {
    expect(orderedActions(["start", "complete", "cancel"])).toEqual([
      "complete",
      "start",
      "cancel",
    ]);
    expect(orderedActions(["sendBack", "approve"])).toEqual(["approve", "sendBack"]);
  });

  it("words due dates", () => {
    const now = new Date(2026, 11, 3, 9, 0);
    expect(dueLabel(task({}), now)).toBeNull();
    expect(dueLabel(task({ dueAt: new Date(2026, 11, 3, 15, 0).toISOString() }), now)).toBe(
      "Due today, 3:00 PM",
    );
    expect(dueLabel(task({ dueAt: new Date(2026, 11, 4, 9, 0).toISOString() }), now)).toBe(
      "Due tomorrow",
    );
    expect(dueLabel(task({ dueAt: new Date(2026, 11, 9).toISOString() }), now)).toBe("Due Dec 9");
    expect(dueLabel(task({ dueAt: new Date(2026, 11, 2).toISOString(), overdue: true }), now)).toBe(
      "Overdue · Dec 2",
    );
  });

  it("words logged time against the estimate", () => {
    expect(timeLabel(task({ loggedMinutes: 90, estimateMinutes: 240 }))).toBe("1h 30m of 4h");
    expect(timeLabel(task({ loggedMinutes: 45 }))).toBe("45m logged");
    expect(timeLabel(task({ loggedMinutes: 0 }))).toBeNull();
    expect(timeLabel(task({ loggedMinutes: null, estimateMinutes: 60 }))).toBe("Estimate 1h");
  });

  it("reads and writes due dates from the form", () => {
    expect(dueFromInput("", "")).toBeNull();
    expect(dueFromInput("2026-12-05", "")).toBe(new Date(2026, 11, 5, 17, 0).toISOString());
    expect(dueFromInput("2026-12-05", "9:30")).toBe(new Date(2026, 11, 5, 9, 30).toISOString());
    expect(dueFromInput("2026-02-30", "")).toBe("invalid");
    expect(dueFromInput("next week", "")).toBe("invalid");
    expect(inputFromDue(new Date(2026, 11, 5, 9, 30).toISOString())).toEqual({
      day: "2026-12-05",
      at: "09:30",
    });
  });
});

describe("boardColumnsPerRow", () => {
  it("puts all four columns side by side only when each gets a readable width", () => {
    const gap = 16;
    expect(boardColumnsPerRow(1400, gap)).toBe(4);
    expect(boardColumnsPerRow(4 * 260 + 3 * gap, gap)).toBe(4);
    expect(boardColumnsPerRow(4 * 260 + 3 * gap - 1, gap)).toBe(2);
    expect(boardColumnsPerRow(700, gap)).toBe(2);
    expect(boardColumnsPerRow(2 * 260 + gap - 1, gap)).toBe(1);
    expect(boardColumnsPerRow(360, gap)).toBe(1);
  });
});
