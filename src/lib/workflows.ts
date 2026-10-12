// Workflows: pure logic for step advancement, due dates, overdue detection
// and "my cards". Shared by the admin board and the server functions.

export const WORKFLOW_TRIGGERS = [
  "manual",
  "new_contact",
  "connect_card",
  "form_submission",
  "first_checkin",
  "membership_request",
] as const;
export type WorkflowTrigger = (typeof WORKFLOW_TRIGGERS)[number];

export const WORKFLOW_TRIGGER_LABELS: Record<WorkflowTrigger, { label: string; help: string }> = {
  manual: { label: "Manual only", help: "Staff add people to this workflow by hand." },
  new_contact: {
    label: "New contact created",
    help: "Any new person in the CRM: connect card, import, form, sign-up, admin entry.",
  },
  connect_card: {
    label: "Connect card submitted",
    help: "A visitor filled out the website connect card.",
  },
  form_submission: {
    label: "Form submitted",
    help: "A response to one of your forms (or any form).",
  },
  first_checkin: {
    label: "First-time check-in",
    help: "A child was checked in for the first time; the card is for their parent.",
  },
  membership_request: { label: "Membership request", help: "Someone asked to become a member." },
};

export type CardStatus = "open" | "snoozed" | "completed" | "removed";
export type AssigneeRole = "admin" | "leader";

export interface WorkflowStep {
  id: string;
  workflow_id: string;
  name: string;
  sort_order: number;
  assignee_role: AssigneeRole | null;
  assignee_user_id: string | null;
  due_after_days: number;
  instructions: string | null;
}

export interface WorkflowCard {
  id: string;
  workflow_id: string;
  contact_id: string;
  current_step_id: string | null;
  assignee_user_id: string | null;
  assignee_role: AssigneeRole | null;
  status: CardStatus;
  due_at: string | null;
  snoozed_until: string | null;
  notes: string | null;
  history: HistoryEntry[];
  completed_at: string | null;
  created_at: string;
}

export interface HistoryEntry {
  at: string;
  type:
    | "created"
    | "advanced"
    | "assigned"
    | "snoozed"
    | "unsnoozed"
    | "note"
    | "completed"
    | "removed"
    | "reopened";
  by?: string | null;
  from_step?: string | null;
  to_step?: string | null;
  to?: string | null;
  until?: string | null;
  text?: string | null;
  source?: string | null;
}

const DAY_MS = 86_400_000;

export function sortSteps<T extends Pick<WorkflowStep, "sort_order">>(steps: T[]): T[] {
  return [...steps].sort((a, b) => a.sort_order - b.sort_order);
}

/** The step after `currentStepId`, or null when it is the last step. */
export function nextStep(steps: WorkflowStep[], currentStepId: string | null): WorkflowStep | null {
  const ordered = sortSteps(steps);
  if (!currentStepId) return ordered[0] ?? null;
  const i = ordered.findIndex((s) => s.id === currentStepId);
  if (i < 0) return ordered[0] ?? null;
  return ordered[i + 1] ?? null;
}

/** Due date for a step started at `from`: midnight is not special, it is exactly N days later. */
export function dueDateFor(step: Pick<WorkflowStep, "due_after_days">, from: Date): Date {
  return new Date(from.getTime() + step.due_after_days * DAY_MS);
}

export function isOverdue(
  card: Pick<WorkflowCard, "status" | "due_at">,
  now: Date = new Date(),
): boolean {
  if (card.status !== "open" || !card.due_at) return false;
  return new Date(card.due_at).getTime() < now.getTime();
}

/** Days overdue (positive) or days remaining (negative), rounded down. */
export function daysFromDue(
  card: Pick<WorkflowCard, "due_at">,
  now: Date = new Date(),
): number | null {
  if (!card.due_at) return null;
  return Math.floor((now.getTime() - new Date(card.due_at).getTime()) / DAY_MS);
}

export type CardPatch = Partial<
  Pick<
    WorkflowCard,
    | "current_step_id"
    | "assignee_user_id"
    | "assignee_role"
    | "status"
    | "due_at"
    | "snoozed_until"
    | "completed_at"
  >
> & { history: HistoryEntry[] };

/**
 * Advance a card to the next step. On the last step the card completes.
 * The next step's default assignee replaces the current one only when the
 * step defines one; otherwise the card keeps its current assignee.
 */
export function advanceCard(
  card: WorkflowCard,
  steps: WorkflowStep[],
  now: Date,
  by: string | null,
): CardPatch {
  const next = nextStep(steps, card.current_step_id);
  const at = now.toISOString();
  if (!next) {
    return {
      status: "completed",
      completed_at: at,
      snoozed_until: null,
      history: [...card.history, { at, type: "completed", by, from_step: card.current_step_id }],
    };
  }
  return {
    current_step_id: next.id,
    status: "open",
    snoozed_until: null,
    due_at: dueDateFor(next, now).toISOString(),
    assignee_user_id: next.assignee_user_id ?? (next.assignee_role ? null : card.assignee_user_id),
    assignee_role: next.assignee_role ?? (next.assignee_user_id ? null : card.assignee_role),
    history: [
      ...card.history,
      { at, type: "advanced", by, from_step: card.current_step_id, to_step: next.id },
    ],
  };
}

export function snoozeCard(
  card: WorkflowCard,
  until: Date,
  now: Date,
  by: string | null,
): CardPatch {
  return {
    status: "snoozed",
    snoozed_until: until.toISOString(),
    due_at: until.toISOString(),
    history: [
      ...card.history,
      { at: now.toISOString(), type: "snoozed", by, until: until.toISOString() },
    ],
  };
}

/** Snoozed cards whose snooze has elapsed become open again. */
export function wakeIfDue(card: WorkflowCard, now: Date): CardPatch | null {
  if (card.status !== "snoozed" || !card.snoozed_until) return null;
  if (new Date(card.snoozed_until).getTime() > now.getTime()) return null;
  return {
    status: "open",
    snoozed_until: null,
    history: [...card.history, { at: now.toISOString(), type: "unsnoozed" }],
  };
}

/**
 * "My cards": assigned to me, or unassigned but aimed at a role I hold.
 * Completed and removed cards are never anyone's.
 */
export function isMyCard(card: WorkflowCard, userId: string, roles: string[]): boolean {
  if (card.status !== "open" && card.status !== "snoozed") return false;
  if (card.assignee_user_id) return card.assignee_user_id === userId;
  return Boolean(card.assignee_role && roles.includes(card.assignee_role));
}

/** Cards that should get an overdue reminder now: open, past due, not reminded in the last day. */
export function needsOverdueReminder(
  card: Pick<WorkflowCard, "status" | "due_at" | "assignee_user_id"> & {
    overdue_notified_at: string | null;
  },
  now: Date = new Date(),
): boolean {
  if (!isOverdue(card, now) || !card.assignee_user_id) return false;
  if (!card.overdue_notified_at) return true;
  return now.getTime() - new Date(card.overdue_notified_at).getTime() >= DAY_MS;
}

export const CARD_STATUS_LABELS: Record<CardStatus, string> = {
  open: "Open",
  snoozed: "Snoozed",
  completed: "Completed",
  removed: "Removed",
};
