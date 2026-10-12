import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "./admin.server";
import { notifyTrigger } from "./notifications.server";
import {
  WORKFLOW_TRIGGERS,
  advanceCard as advancePure,
  needsOverdueReminder,
  snoozeCard as snoozePure,
  wakeIfDue,
  type AssigneeRole,
  type HistoryEntry,
  type WorkflowCard,
  type WorkflowStep,
  type WorkflowTrigger,
} from "@/lib/workflows";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function staffRoles(userId: string): Promise<string[]> {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const roles = (data ?? []).map((r) => r.role as string);
  if (!roles.includes("admin") && !roles.includes("leader")) throw new Error("Forbidden");
  return roles;
}

const STEP_COLUMNS =
  "id, workflow_id, name, sort_order, assignee_role, assignee_user_id, due_after_days, instructions";
const CARD_COLUMNS =
  "id, workflow_id, contact_id, current_step_id, assignee_user_id, assignee_role, status, due_at, snoozed_until, notes, history, source, assignee_notified_at, overdue_notified_at, completed_at, created_at";

type StepRow = {
  id: string;
  workflow_id: string;
  name: string;
  sort_order: number;
  assignee_role: string | null;
  assignee_user_id: string | null;
  due_after_days: number;
  instructions: string | null;
};
function toStep(r: StepRow): WorkflowStep {
  return { ...r, assignee_role: r.assignee_role as AssigneeRole | null };
}

type CardRow = {
  id: string;
  workflow_id: string;
  contact_id: string;
  current_step_id: string | null;
  assignee_user_id: string | null;
  assignee_role: string | null;
  status: string;
  due_at: string | null;
  snoozed_until: string | null;
  notes: string | null;
  history: unknown;
  source: string | null;
  assignee_notified_at: string | null;
  overdue_notified_at: string | null;
  completed_at: string | null;
  created_at: string;
};
type CardUpdate = Database["public"]["Tables"]["workflow_cards"]["Update"];
/** Patches are built from typed lib helpers; history is a JSON array by construction. */
function toUpdate(patch: object): CardUpdate {
  return patch as unknown as CardUpdate;
}

type CardFull = WorkflowCard & {
  source: string | null;
  assignee_notified_at: string | null;
  overdue_notified_at: string | null;
};

function toCard(r: CardRow): CardFull {
  return {
    ...r,
    status: r.status as WorkflowCard["status"],
    assignee_role: r.assignee_role as AssigneeRole | null,
    history: Array.isArray(r.history) ? (r.history as HistoryEntry[]) : [],
  };
}

export interface CardView extends WorkflowCard {
  source: string | null;
  contact: {
    first_name: string;
    last_name: string | null;
    email: string | null;
    phone: string | null;
  } | null;
  assignee_name: string | null;
  workflow_name: string;
  step_name: string | null;
}

async function decorateCards(
  cards: (WorkflowCard & { source: string | null })[],
): Promise<CardView[]> {
  const contactIds = Array.from(new Set(cards.map((c) => c.contact_id)));
  const userIds = Array.from(
    new Set(cards.map((c) => c.assignee_user_id).filter((x): x is string => Boolean(x))),
  );
  const workflowIds = Array.from(new Set(cards.map((c) => c.workflow_id)));
  const stepIds = Array.from(
    new Set(cards.map((c) => c.current_step_id).filter((x): x is string => Boolean(x))),
  );
  const [{ data: contacts }, { data: profs }, { data: wfs }, { data: steps }] = await Promise.all([
    contactIds.length
      ? supabaseAdmin
          .from("contacts")
          .select("id, first_name, last_name, email, phone")
          .in("id", contactIds)
      : Promise.resolve({ data: [] }),
    userIds.length
      ? supabaseAdmin.from("profiles").select("id, first_name, last_name, email").in("id", userIds)
      : Promise.resolve({ data: [] }),
    workflowIds.length
      ? supabaseAdmin.from("workflows").select("id, name").in("id", workflowIds)
      : Promise.resolve({ data: [] }),
    stepIds.length
      ? supabaseAdmin.from("workflow_steps").select("id, name").in("id", stepIds)
      : Promise.resolve({ data: [] }),
  ]);
  const cmap = new Map((contacts ?? []).map((c) => [c.id, c]));
  const pmap = new Map(
    (profs ?? []).map((p) => [
      p.id,
      [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || "Staff",
    ]),
  );
  const wmap = new Map((wfs ?? []).map((w) => [w.id, w.name]));
  const smap = new Map((steps ?? []).map((s) => [s.id, s.name]));
  return cards.map((c) => {
    const k = cmap.get(c.contact_id);
    return {
      ...c,
      contact: k
        ? { first_name: k.first_name, last_name: k.last_name, email: k.email, phone: k.phone }
        : null,
      assignee_name: c.assignee_user_id ? (pmap.get(c.assignee_user_id) ?? null) : null,
      workflow_name: wmap.get(c.workflow_id) ?? "Workflow",
      step_name: c.current_step_id ? (smap.get(c.current_step_id) ?? null) : null,
    };
  });
}

/** Snoozed cards whose time has come wake up as a side effect of any read. */
async function wakeSnoozed(cards: CardFull[]) {
  const now = new Date();
  for (const c of cards) {
    const patch = wakeIfDue(c, now);
    if (!patch) continue;
    await supabaseAdmin.from("workflow_cards").update(toUpdate(patch)).eq("id", c.id);
    Object.assign(c, patch);
  }
}

// ---------------------------------------------------------------------------
// Workflows and steps
// ---------------------------------------------------------------------------
export const listWorkflows = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const roles = await staffRoles(context.userId);
    const [{ data: wfs, error }, { data: steps }, { data: cards }] = await Promise.all([
      supabaseAdmin
        .from("workflows")
        .select("id, name, description, trigger_type, trigger_form_id, active, created_at")
        .order("name"),
      supabaseAdmin.from("workflow_steps").select("workflow_id"),
      supabaseAdmin.from("workflow_cards").select(CARD_COLUMNS).in("status", ["open", "snoozed"]),
    ]);
    if (error) throw new Error(error.message);
    const stepCounts: Record<string, number> = {};
    for (const s of steps ?? []) stepCounts[s.workflow_id] = (stepCounts[s.workflow_id] ?? 0) + 1;
    const live = (cards ?? []).map(toCard);
    await wakeSnoozed(live);
    const openCounts: Record<string, number> = {};
    const overdueCounts: Record<string, number> = {};
    const now = Date.now();
    for (const c of live) {
      openCounts[c.workflow_id] = (openCounts[c.workflow_id] ?? 0) + 1;
      if (c.status === "open" && c.due_at && new Date(c.due_at).getTime() < now) {
        overdueCounts[c.workflow_id] = (overdueCounts[c.workflow_id] ?? 0) + 1;
      }
    }
    const mine = live.filter((c) =>
      c.assignee_user_id
        ? c.assignee_user_id === context.userId
        : c.assignee_role
          ? roles.includes(c.assignee_role)
          : false,
    );
    return {
      workflows: (wfs ?? []).map((w) => ({
        ...w,
        trigger_type: w.trigger_type as WorkflowTrigger,
        stepCount: stepCounts[w.id] ?? 0,
        openCount: openCounts[w.id] ?? 0,
        overdueCount: overdueCounts[w.id] ?? 0,
      })),
      myCards: await decorateCards(mine),
    };
  });

const SaveWorkflowInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  trigger_type: z.enum(WORKFLOW_TRIGGERS).default("manual"),
  trigger_form_id: z.string().uuid().nullable().optional(),
  active: z.boolean().default(true),
});

export const saveWorkflow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SaveWorkflowInput.parse(i))
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const payload = {
      name: data.name,
      description: data.description ?? null,
      trigger_type: data.trigger_type,
      trigger_form_id:
        data.trigger_type === "form_submission" ? (data.trigger_form_id ?? null) : null,
      active: data.active,
    };
    const q = data.id
      ? supabaseAdmin.from("workflows").update(payload).eq("id", data.id).select("id").single()
      : supabaseAdmin
          .from("workflows")
          .insert({ ...payload, created_by: context.userId })
          .select("id")
          .single();
    const { data: row, error } = await q;
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const deleteWorkflow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const { error } = await supabaseAdmin.from("workflows").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const getWorkflow = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ id: z.string().uuid(), includeClosed: z.boolean().optional() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const { data: wf } = await supabaseAdmin
      .from("workflows")
      .select("id, name, description, trigger_type, trigger_form_id, active, created_at")
      .eq("id", data.id)
      .maybeSingle();
    if (!wf) throw new Error("Workflow not found");
    let cardQuery = supabaseAdmin
      .from("workflow_cards")
      .select(CARD_COLUMNS)
      .eq("workflow_id", wf.id);
    if (!data.includeClosed) cardQuery = cardQuery.in("status", ["open", "snoozed"]);
    const [{ data: steps }, { data: cardRows }, { data: roles }, { data: forms }] =
      await Promise.all([
        supabaseAdmin
          .from("workflow_steps")
          .select(STEP_COLUMNS)
          .eq("workflow_id", wf.id)
          .order("sort_order"),
        cardQuery.order("due_at", { ascending: true, nullsFirst: false }).limit(1000),
        supabaseAdmin.from("user_roles").select("user_id").in("role", ["admin", "leader"]),
        supabaseAdmin.from("forms").select("id, title").order("title"),
      ]);
    const staffIds = Array.from(new Set((roles ?? []).map((r) => r.user_id)));
    const { data: staff } = staffIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", staffIds)
      : { data: [] };
    const cards = (cardRows ?? []).map(toCard);
    await wakeSnoozed(cards);
    return {
      workflow: { ...wf, trigger_type: wf.trigger_type as WorkflowTrigger },
      steps: (steps ?? []).map(toStep),
      cards: await decorateCards(cards),
      staff: staff ?? [],
      forms: forms ?? [],
    };
  });

const SaveStepInput = z.object({
  id: z.string().uuid().optional(),
  workflow_id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  assignee_role: z.enum(["admin", "leader"]).nullable().optional(),
  assignee_user_id: z.string().uuid().nullable().optional(),
  due_after_days: z.number().int().min(0).max(365).default(2),
  instructions: z.string().trim().max(4000).nullable().optional(),
});

export const saveWorkflowStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SaveStepInput.parse(i))
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const payload = {
      name: data.name,
      assignee_role: data.assignee_user_id ? null : (data.assignee_role ?? null),
      assignee_user_id: data.assignee_user_id ?? null,
      due_after_days: data.due_after_days,
      instructions: data.instructions ?? null,
    };
    if (data.id) {
      const { error } = await supabaseAdmin
        .from("workflow_steps")
        .update(payload)
        .eq("id", data.id)
        .eq("workflow_id", data.workflow_id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: siblings } = await supabaseAdmin
      .from("workflow_steps")
      .select("sort_order")
      .eq("workflow_id", data.workflow_id);
    const sort_order = (siblings ?? []).reduce((m, s) => Math.max(m, s.sort_order), -1) + 1;
    const { data: row, error } = await supabaseAdmin
      .from("workflow_steps")
      .insert({ ...payload, workflow_id: data.workflow_id, sort_order })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const deleteWorkflowStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    // Cards sitting on this step keep going: move them to the next remaining step.
    const { data: step } = await supabaseAdmin
      .from("workflow_steps")
      .select(STEP_COLUMNS)
      .eq("id", data.id)
      .maybeSingle();
    if (!step) return { ok: true as const };
    const { data: all } = await supabaseAdmin
      .from("workflow_steps")
      .select(STEP_COLUMNS)
      .eq("workflow_id", step.workflow_id)
      .order("sort_order");
    const remaining = (all ?? []).filter((s) => s.id !== data.id).map(toStep);
    const { data: cards } = await supabaseAdmin
      .from("workflow_cards")
      .select(CARD_COLUMNS)
      .eq("current_step_id", data.id)
      .in("status", ["open", "snoozed"]);
    const now = new Date();
    for (const raw of cards ?? []) {
      const c = toCard(raw);
      const later = remaining.find((s) => s.sort_order > step.sort_order) ?? null;
      const patch = later
        ? {
            current_step_id: later.id,
            due_at: new Date(now.getTime() + later.due_after_days * 86_400_000).toISOString(),
            history: [
              ...c.history,
              {
                at: now.toISOString(),
                type: "advanced" as const,
                from_step: step.id,
                to_step: later.id,
                by: context.userId,
              },
            ],
          }
        : {
            status: "completed" as const,
            completed_at: now.toISOString(),
            current_step_id: null,
            history: [
              ...c.history,
              { at: now.toISOString(), type: "completed" as const, by: context.userId },
            ],
          };
      await supabaseAdmin.from("workflow_cards").update(toUpdate(patch)).eq("id", c.id);
    }
    const { error } = await supabaseAdmin.from("workflow_steps").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const reorderWorkflowSteps = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ workflow_id: z.string().uuid(), ids: z.array(z.string().uuid()).max(100) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    await Promise.all(
      data.ids.map((id, i) =>
        supabaseAdmin
          .from("workflow_steps")
          .update({ sort_order: i })
          .eq("id", id)
          .eq("workflow_id", data.workflow_id),
      ),
    );
    return { ok: true as const };
  });

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------
async function loadCard(id: string) {
  const { data } = await supabaseAdmin
    .from("workflow_cards")
    .select(CARD_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (!data) throw new Error("Card not found");
  return toCard(data);
}

async function applyPatch(id: string, patch: object) {
  const { error } = await supabaseAdmin.from("workflow_cards").update(toUpdate(patch)).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Manual add: uses the same SQL entry point as the triggers. */
export const addCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ workflow_id: z.string().uuid(), contact_id: z.string().uuid() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const { data: steps } = await supabaseAdmin
      .from("workflow_steps")
      .select(STEP_COLUMNS)
      .eq("workflow_id", data.workflow_id)
      .order("sort_order")
      .limit(1);
    const first = steps?.[0];
    if (!first) throw new Error("Add at least one step before adding people");
    const now = new Date();
    const { error } = await supabaseAdmin.from("workflow_cards").insert({
      workflow_id: data.workflow_id,
      contact_id: data.contact_id,
      current_step_id: first.id,
      assignee_user_id: first.assignee_user_id,
      assignee_role: first.assignee_role,
      due_at: new Date(now.getTime() + first.due_after_days * 86_400_000).toISOString(),
      source: "manual",
      history: [{ at: now.toISOString(), type: "created", by: context.userId, source: "manual" }],
    });
    if (error)
      throw new Error(
        error.code === "23505" ? "That person is already in this workflow" : error.message,
      );
    return { ok: true as const };
  });

export const assignCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ id: z.string().uuid(), assignee_user_id: z.string().uuid().nullable() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const card = await loadCard(data.id);
    const at = new Date().toISOString();
    await applyPatch(data.id, {
      assignee_user_id: data.assignee_user_id,
      assignee_notified_at: null,
      history: [
        ...card.history,
        { at, type: "assigned", by: context.userId, to: data.assignee_user_id },
      ],
    });
    if (data.assignee_user_id && data.assignee_user_id !== context.userId) {
      await notifyAssignments([data.id]);
    }
    return { ok: true as const };
  });

export const snoozeCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ id: z.string().uuid(), until: z.string().datetime({ offset: true }) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const card = await loadCard(data.id);
    await applyPatch(data.id, snoozePure(card, new Date(data.until), new Date(), context.userId));
    return { ok: true as const };
  });

export const addCardNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ id: z.string().uuid(), text: z.string().trim().min(1).max(4000) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const card = await loadCard(data.id);
    const at = new Date().toISOString();
    await applyPatch(data.id, {
      notes: card.notes ? `${card.notes}\n\n${data.text}` : data.text,
      history: [...card.history, { at, type: "note", by: context.userId, text: data.text }],
    });
    return { ok: true as const };
  });

export const advanceCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const card = await loadCard(data.id);
    const { data: steps } = await supabaseAdmin
      .from("workflow_steps")
      .select(STEP_COLUMNS)
      .eq("workflow_id", card.workflow_id)
      .order("sort_order");
    const patch = advancePure(card, (steps ?? []).map(toStep), new Date(), context.userId);
    await applyPatch(data.id, { ...patch, assignee_notified_at: null });
    if (
      patch.status !== "completed" &&
      patch.assignee_user_id &&
      patch.assignee_user_id !== context.userId
    ) {
      await notifyAssignments([data.id]);
    }
    return { ok: true as const, completed: patch.status === "completed" };
  });

export const completeCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ id: z.string().uuid(), remove: z.boolean().optional() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const card = await loadCard(data.id);
    const at = new Date().toISOString();
    await applyPatch(data.id, {
      status: data.remove ? "removed" : "completed",
      completed_at: at,
      snoozed_until: null,
      history: [
        ...card.history,
        { at, type: data.remove ? "removed" : "completed", by: context.userId },
      ],
    });
    return { ok: true as const };
  });

export const reopenCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const card = await loadCard(data.id);
    const at = new Date().toISOString();
    await applyPatch(data.id, {
      status: "open",
      completed_at: null,
      due_at: at,
      history: [...card.history, { at, type: "reopened", by: context.userId }],
    });
    return { ok: true as const };
  });

// ---------------------------------------------------------------------------
// Notifications: assignment (new, unnotified cards) and overdue reminders.
// Called from the UI actions above, from the "Send reminders" button, and by
// the scheduler's workflow job. Idempotent: every card records when it was
// last notified.
// ---------------------------------------------------------------------------
function describe(c: CardView, now: Date) {
  const person = c.contact
    ? [c.contact.first_name, c.contact.last_name].filter(Boolean).join(" ")
    : "Someone";
  let due = "";
  if (c.due_at) {
    const days = Math.floor((now.getTime() - new Date(c.due_at).getTime()) / 86_400_000);
    due =
      days > 0
        ? `${days} day${days === 1 ? "" : "s"} ago`
        : days === 0
          ? "today"
          : `in ${-days} day${days === -1 ? "" : "s"}`;
  }
  return { person, workflow: c.workflow_name, step: c.step_name ?? "", due };
}

async function notifyAssignments(onlyIds?: string[]) {
  let q = supabaseAdmin
    .from("workflow_cards")
    .select(CARD_COLUMNS)
    .in("status", ["open", "snoozed"])
    .not("assignee_user_id", "is", null)
    .is("assignee_notified_at", null);
  if (onlyIds) q = q.in("id", onlyIds);
  const { data: rows } = await q.limit(500);
  const cards = await decorateCards((rows ?? []).map(toCard));
  const byUser = new Map<string, CardView[]>();
  for (const c of cards)
    if (c.assignee_user_id)
      (
        byUser.get(c.assignee_user_id) ??
        byUser.set(c.assignee_user_id, []).get(c.assignee_user_id)!
      ).push(c);
  const now = new Date();
  let notified = 0;
  for (const [userId, list] of byUser) {
    await notifyTrigger(
      "workflow_assigned",
      { cards: list.map((c) => describe(c, now)) },
      { staffIds: [userId] },
    );
    await supabaseAdmin
      .from("workflow_cards")
      .update({ assignee_notified_at: now.toISOString() })
      .in(
        "id",
        list.map((c) => c.id),
      );
    notified += list.length;
  }
  return notified;
}

async function notifyOverdue() {
  const { data: rows } = await supabaseAdmin
    .from("workflow_cards")
    .select(CARD_COLUMNS)
    .eq("status", "open")
    .not("assignee_user_id", "is", null)
    .lt("due_at", new Date().toISOString())
    .limit(500);
  const now = new Date();
  const due = (rows ?? []).map(toCard).filter((c) => needsOverdueReminder(c, now));
  const cards = await decorateCards(due);
  const byUser = new Map<string, CardView[]>();
  for (const c of cards)
    if (c.assignee_user_id)
      (
        byUser.get(c.assignee_user_id) ??
        byUser.set(c.assignee_user_id, []).get(c.assignee_user_id)!
      ).push(c);
  let notified = 0;
  for (const [userId, list] of byUser) {
    await notifyTrigger(
      "workflow_overdue",
      { cards: list.map((c) => describe(c, now)) },
      { staffIds: [userId] },
    );
    await supabaseAdmin
      .from("workflow_cards")
      .update({ overdue_notified_at: now.toISOString() })
      .in(
        "id",
        list.map((c) => c.id),
      );
    notified += list.length;
  }
  return notified;
}

/** Everything the scheduler's workflow job does; exported for section 5. */
export async function runWorkflowNotifications(): Promise<{ assigned: number; overdue: number }> {
  const assigned = await notifyAssignments();
  const overdue = await notifyOverdue();
  return { assigned, overdue };
}

export const sendWorkflowReminders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await staffRoles(context.userId);
    return runWorkflowNotifications();
  });

/** Contact typeahead for the "Add person" dialog (staff only, small result set). */
export const searchContactsForWorkflow = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ q: z.string().trim().min(1).max(80) }).parse(i))
  .handler(async ({ data, context }) => {
    await staffRoles(context.userId);
    const term = data.q.replace(/[%,]/g, "");
    const { data: rows } = await supabaseAdmin
      .from("contacts")
      .select("id, first_name, last_name, email")
      .or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%,email.ilike.%${term}%`)
      .order("last_name")
      .limit(10);
    return { contacts: rows ?? [] };
  });
