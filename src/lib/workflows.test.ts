import { describe, expect, it } from "vitest";
import {
  advanceCard,
  daysFromDue,
  dueDateFor,
  isMyCard,
  isOverdue,
  needsOverdueReminder,
  nextStep,
  snoozeCard,
  wakeIfDue,
  type WorkflowCard,
  type WorkflowStep,
} from "./workflows";

const now = new Date("2026-06-01T12:00:00Z");
const steps: WorkflowStep[] = [
  {
    id: "s1",
    workflow_id: "w",
    name: "Call",
    sort_order: 0,
    assignee_role: null,
    assignee_user_id: "u1",
    due_after_days: 2,
    instructions: null,
  },
  {
    id: "s3",
    workflow_id: "w",
    name: "Coffee",
    sort_order: 2,
    assignee_role: null,
    assignee_user_id: null,
    due_after_days: 7,
    instructions: null,
  },
  {
    id: "s2",
    workflow_id: "w",
    name: "Text",
    sort_order: 1,
    assignee_role: "leader",
    assignee_user_id: null,
    due_after_days: 0,
    instructions: null,
  },
];
function card(p: Partial<WorkflowCard>): WorkflowCard {
  return {
    id: "c",
    workflow_id: "w",
    contact_id: "k",
    current_step_id: "s1",
    assignee_user_id: "u1",
    assignee_role: null,
    status: "open",
    due_at: "2026-06-03T12:00:00Z",
    snoozed_until: null,
    notes: null,
    history: [],
    completed_at: null,
    created_at: "2026-06-01T00:00:00Z",
    ...p,
  };
}

describe("steps and due dates", () => {
  it("orders by sort_order and finds the next step", () => {
    expect(nextStep(steps, null)?.id).toBe("s1");
    expect(nextStep(steps, "s1")?.id).toBe("s2");
    expect(nextStep(steps, "s2")?.id).toBe("s3");
    expect(nextStep(steps, "s3")).toBeNull();
    expect(nextStep(steps, "missing")?.id).toBe("s1");
  });
  it("computes due dates as exact day offsets", () => {
    expect(dueDateFor({ due_after_days: 2 }, now).toISOString()).toBe("2026-06-03T12:00:00.000Z");
    expect(dueDateFor({ due_after_days: 0 }, now).toISOString()).toBe(now.toISOString());
  });
});

describe("advanceCard", () => {
  it("moves to the next step, resets the due date, and takes the step's assignee", () => {
    const p = advanceCard(card({}), steps, now, "staff");
    expect(p.current_step_id).toBe("s2");
    expect(p.due_at).toBe(now.toISOString());
    expect(p.assignee_user_id).toBeNull();
    expect(p.assignee_role).toBe("leader");
    expect(p.history.at(-1)).toMatchObject({
      type: "advanced",
      from_step: "s1",
      to_step: "s2",
      by: "staff",
    });
  });
  it("keeps the current assignee when the next step has none", () => {
    const p = advanceCard(
      card({ current_step_id: "s2", assignee_user_id: "u9", assignee_role: null }),
      steps,
      now,
      null,
    );
    expect(p.current_step_id).toBe("s3");
    expect(p.assignee_user_id).toBe("u9");
    expect(p.due_at).toBe("2026-06-08T12:00:00.000Z");
  });
  it("completes on the last step", () => {
    const p = advanceCard(card({ current_step_id: "s3" }), steps, now, "staff");
    expect(p.status).toBe("completed");
    expect(p.completed_at).toBe(now.toISOString());
    expect(p.history.at(-1)?.type).toBe("completed");
  });
});

describe("overdue and snooze", () => {
  it("detects overdue only for open cards past due", () => {
    expect(isOverdue(card({ due_at: "2026-06-01T11:59:00Z" }), now)).toBe(true);
    expect(isOverdue(card({ due_at: "2026-06-01T12:01:00Z" }), now)).toBe(false);
    expect(isOverdue(card({ status: "completed", due_at: "2026-01-01T00:00:00Z" }), now)).toBe(
      false,
    );
    expect(isOverdue(card({ due_at: null }), now)).toBe(false);
    expect(daysFromDue(card({ due_at: "2026-05-29T12:00:00Z" }), now)).toBe(3);
    expect(daysFromDue(card({ due_at: "2026-06-03T12:00:00Z" }), now)).toBe(-2);
  });
  it("snoozes and wakes", () => {
    const until = new Date("2026-06-05T12:00:00Z");
    const snoozed = { ...card({}), ...snoozeCard(card({}), until, now, "staff") } as WorkflowCard;
    expect(snoozed.status).toBe("snoozed");
    expect(snoozed.due_at).toBe(until.toISOString());
    expect(wakeIfDue(snoozed, now)).toBeNull();
    const woke = wakeIfDue(snoozed, new Date("2026-06-05T12:00:01Z"));
    expect(woke?.status).toBe("open");
    expect(woke?.snoozed_until).toBeNull();
  });
});

describe("my cards and reminders", () => {
  it("matches by person, then by role, never for closed cards", () => {
    expect(isMyCard(card({}), "u1", [])).toBe(true);
    expect(isMyCard(card({}), "u2", ["admin"])).toBe(false);
    expect(
      isMyCard(card({ assignee_user_id: null, assignee_role: "leader" }), "u2", ["leader"]),
    ).toBe(true);
    expect(
      isMyCard(card({ assignee_user_id: null, assignee_role: "leader" }), "u2", ["admin"]),
    ).toBe(false);
    expect(isMyCard(card({ status: "completed" }), "u1", [])).toBe(false);
  });
  it("reminds once a day for overdue assigned cards", () => {
    const overdue = { ...card({ due_at: "2026-05-30T12:00:00Z" }), overdue_notified_at: null };
    expect(needsOverdueReminder(overdue, now)).toBe(true);
    expect(
      needsOverdueReminder({ ...overdue, overdue_notified_at: "2026-06-01T00:00:00Z" }, now),
    ).toBe(false);
    expect(
      needsOverdueReminder({ ...overdue, overdue_notified_at: "2026-05-31T11:00:00Z" }, now),
    ).toBe(true);
    expect(needsOverdueReminder({ ...overdue, assignee_user_id: null }, now)).toBe(false);
  });
});
