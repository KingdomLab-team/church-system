import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { DEFAULT_FUNDS } from "@/lib/giving";
import {
  ANONYMOUS_DONOR,
  MANUAL_METHODS,
  reconcileBatch,
  type BatchStatus,
  type PledgeFrequency,
} from "@/lib/giving-batches";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r) => r.role === "admin" || r.role === "leader"))
    throw new Error("Forbidden");
}

async function loadFunds(): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", "giving.funds")
    .maybeSingle();
  if (data?.value) {
    try {
      const parsed = JSON.parse(data.value);
      if (Array.isArray(parsed) && parsed.length) return parsed.map(String);
    } catch {
      /* fall through */
    }
  }
  return DEFAULT_FUNDS;
}

/**
 * Link a gift to the giver's account so it shows in their giving history and
 * year-end statement (RLS on donations is user_id = auth.uid()). Resolved
 * from the contact's email; the profile email is the same one they sign in with.
 */
async function resolveDonor(contactId: string | null, email: string | null) {
  let contact: {
    id: string;
    first_name: string;
    last_name: string | null;
    email: string | null;
    phone: string | null;
  } | null = null;
  if (contactId) {
    const { data } = await supabaseAdmin
      .from("contacts")
      .select("id, first_name, last_name, email, phone")
      .eq("id", contactId)
      .maybeSingle();
    contact = data;
  }
  const donorEmail = (contact?.email ?? email ?? "").trim().toLowerCase() || null;
  let userId: string | null = null;
  if (donorEmail) {
    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", donorEmail)
      .is("archived_at", null)
      .limit(1)
      .maybeSingle();
    userId = prof?.id ?? null;
  }
  return { contact, donorEmail, userId };
}

export interface BatchRow {
  id: string;
  batch_date: string;
  name: string;
  expected_total_cents: number | null;
  status: BatchStatus;
  notes: string | null;
  closed_at: string | null;
  reopen_count: number;
  created_at: string;
  entered_cents: number;
  entry_count: number;
}

export interface BatchEntry {
  id: string;
  donor_name: string;
  donor_email: string | null;
  contact_id: string | null;
  user_id: string | null;
  amount_cents: number;
  fund: string;
  payment_method: string | null;
  check_number: string | null;
  notes: string | null;
  donated_at: string;
  campaign_id: string | null;
}

const BATCH_COLUMNS =
  "id, batch_date, name, expected_total_cents, status, notes, closed_at, reopen_count, created_at";
const ENTRY_COLUMNS =
  "id, donor_name, donor_email, contact_id, user_id, amount_cents, fund, payment_method, check_number, notes, donated_at, campaign_id";

// ---------------------------------------------------------------------------
// Batches
// ---------------------------------------------------------------------------
export const listBatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context.userId);
    const [{ data: batches, error }, { data: entries }] = await Promise.all([
      supabaseAdmin
        .from("giving_batches")
        .select(BATCH_COLUMNS)
        .order("batch_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin.from("donations").select("batch_id, amount_cents").not("batch_id", "is", null),
    ]);
    if (error) throw new Error(error.message);
    const sums: Record<string, { cents: number; count: number }> = {};
    for (const e of entries ?? []) {
      if (!e.batch_id) continue;
      const s = (sums[e.batch_id] ??= { cents: 0, count: 0 });
      s.cents += e.amount_cents;
      s.count += 1;
    }
    const rows: BatchRow[] = (batches ?? []).map((b) => ({
      ...b,
      status: b.status as BatchStatus,
      entered_cents: sums[b.id]?.cents ?? 0,
      entry_count: sums[b.id]?.count ?? 0,
    }));
    return { batches: rows };
  });

export const createBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        name: z.string().trim().min(1).max(120),
        batch_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        expected_total_cents: z.number().int().min(0).nullable(),
        notes: z.string().trim().max(2000).nullable().optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: row, error } = await supabaseAdmin
      .from("giving_batches")
      .insert({ ...data, notes: data.notes ?? null, created_by: context.userId })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const getBatch = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ batchId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const [{ data: batch }, { data: entries }, funds, { data: campaigns }] = await Promise.all([
      supabaseAdmin
        .from("giving_batches")
        .select(`${BATCH_COLUMNS}, history, closed_by, reopened_by, reopened_at`)
        .eq("id", data.batchId)
        .maybeSingle(),
      supabaseAdmin
        .from("donations")
        .select(ENTRY_COLUMNS)
        .eq("batch_id", data.batchId)
        .order("created_at"),
      loadFunds(),
      supabaseAdmin.from("campaigns").select("id, name, fund").eq("active", true).order("name"),
    ]);
    if (!batch) throw new Error("Batch not found");
    const list = (entries ?? []) as BatchEntry[];
    return {
      batch: {
        ...batch,
        status: batch.status as BatchStatus,
        history: Array.isArray(batch.history) ? batch.history : [],
      },
      entries: list,
      reconciliation: reconcileBatch(batch.expected_total_cents, list),
      funds,
      campaigns: campaigns ?? [],
    };
  });

export const updateBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        batchId: z.string().uuid(),
        name: z.string().trim().min(1).max(120).optional(),
        batch_date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        expected_total_cents: z.number().int().min(0).nullable().optional(),
        notes: z.string().trim().max(2000).nullable().optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { batchId, ...patch } = data;
    const { error } = await supabaseAdmin.from("giving_batches").update(patch).eq("id", batchId);
    if (error) throw new Error(friendly(error.message));
    return { ok: true as const };
  });

function friendly(message: string): string {
  // Trigger errors carry the human sentence; strip the SQLSTATE noise if any.
  return message.replace(/^.*?:\s*/, (m) => (m.length > 40 ? "" : m));
}

const EntryInput = z.object({
  batchId: z.string().uuid(),
  contact_id: z.string().uuid().nullable(),
  donor_name: z.string().trim().max(160).optional(),
  donor_email: z.string().trim().email().max(320).nullable().optional(),
  amount_cents: z.number().int().positive().max(100_000_000),
  fund: z.string().trim().min(1).max(120),
  payment_method: z.enum(MANUAL_METHODS),
  check_number: z.string().trim().max(20).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  campaign_id: z.string().uuid().nullable().optional(),
});

export const addBatchEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => EntryInput.parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: batch } = await supabaseAdmin
      .from("giving_batches")
      .select("batch_date, status")
      .eq("id", data.batchId)
      .maybeSingle();
    if (!batch) throw new Error("Batch not found");
    if (batch.status !== "open") throw new Error("This batch is closed. Reopen it to add gifts.");
    const { contact, donorEmail, userId } = await resolveDonor(
      data.contact_id,
      data.donor_email ?? null,
    );
    const donorName =
      (contact ? [contact.first_name, contact.last_name].filter(Boolean).join(" ") : "") ||
      data.donor_name?.trim() ||
      ANONYMOUS_DONOR;
    const { data: row, error } = await supabaseAdmin
      .from("donations")
      .insert({
        donor_name: donorName,
        donor_email: donorEmail,
        donor_phone: contact?.phone ?? null,
        contact_id: contact?.id ?? null,
        user_id: userId,
        amount_cents: data.amount_cents,
        fund: data.fund,
        payment_method: data.payment_method,
        check_number: data.payment_method === "check" ? data.check_number || null : null,
        notes: data.notes ?? null,
        campaign_id: data.campaign_id ?? null,
        batch_id: data.batchId,
        is_recurring: false,
        donated_at: `${batch.batch_date}T12:00:00Z`,
      })
      .select(ENTRY_COLUMNS)
      .single();
    if (error) throw new Error(friendly(error.message));
    return { entry: row as BatchEntry, linkedToAccount: Boolean(userId) };
  });

export const deleteBatchEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin
      .from("donations")
      .delete()
      .eq("id", data.id)
      .not("batch_id", "is", null);
    if (error) throw new Error(friendly(error.message));
    return { ok: true as const };
  });

export const closeBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ batchId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    // The trigger enforces reconciliation; closed_by is recorded here because
    // the service role has no auth.uid().
    const { error } = await supabaseAdmin
      .from("giving_batches")
      .update({ status: "closed", closed_by: context.userId })
      .eq("id", data.batchId)
      .eq("status", "open");
    if (error) throw new Error(friendly(error.message));
    return { ok: true as const };
  });

export const reopenBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ batchId: z.string().uuid(), reason: z.string().trim().min(3).max(500) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin
      .from("giving_batches")
      .update({ status: "open", reopened_by: context.userId, notes: data.reason })
      .eq("id", data.batchId)
      .eq("status", "closed");
    if (error) throw new Error(friendly(error.message));
    return { ok: true as const };
  });

/** The existing "Add gift" dialog: same donor linking, no batch. */
export const recordManualGift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        donor_name: z.string().trim().min(1).max(160),
        donor_email: z.string().trim().email().max(320).nullable(),
        amount_cents: z.number().int().positive().max(100_000_000),
        fund: z.string().trim().min(1).max(120),
        payment_method: z.enum(["cash", "check", "card", "ach", "other"]),
        check_number: z.string().trim().max(20).nullable().optional(),
        donated_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        notes: z.string().trim().max(2000).nullable(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { userId, donorEmail } = await resolveDonor(null, data.donor_email);
    const { data: row, error } = await supabaseAdmin
      .from("donations")
      .insert({
        donor_name: data.donor_name,
        donor_email: donorEmail,
        user_id: userId,
        amount_cents: data.amount_cents,
        fund: data.fund,
        payment_method: data.payment_method,
        check_number: data.payment_method === "check" ? data.check_number || null : null,
        is_recurring: false,
        donated_at: `${data.donated_at}T12:00:00Z`,
        notes: data.notes,
      })
      .select("id, donor_email")
      .single();
    if (error) throw new Error(friendly(error.message));
    return { id: row.id, donor_email: row.donor_email, linkedToAccount: Boolean(userId) };
  });

/** Contact typeahead for the entry form (staff only). */
export const searchGivingContacts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ q: z.string().trim().min(1).max(80) }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const term = data.q.replace(/[%,]/g, "");
    const { data: rows } = await supabaseAdmin
      .from("contacts")
      .select("id, first_name, last_name, email")
      .or(`first_name.ilike.%${term}%,last_name.ilike.%${term}%,email.ilike.%${term}%`)
      .order("last_name")
      .limit(8);
    return { contacts: rows ?? [] };
  });

// ---------------------------------------------------------------------------
// Campaigns and pledges
// ---------------------------------------------------------------------------
export interface CampaignRow {
  id: string;
  name: string;
  description: string | null;
  fund: string;
  goal_cents: number;
  starts_on: string | null;
  ends_on: string | null;
  is_public: boolean;
  active: boolean;
  raised_cents: number;
  gift_count: number;
  pledged_cents: number;
  pledge_count: number;
}

const CAMPAIGN_COLUMNS =
  "id, name, description, fund, goal_cents, starts_on, ends_on, is_public, active";

async function withProgress(
  rows: Omit<CampaignRow, "raised_cents" | "gift_count" | "pledged_cents" | "pledge_count">[],
): Promise<CampaignRow[]> {
  if (rows.length === 0) return [];
  const { data: prog } = await supabaseAdmin.rpc("campaign_progress", {
    _campaign_ids: rows.map((r) => r.id),
  });
  const map = new Map((prog ?? []).map((p) => [p.campaign_id, p]));
  return rows.map((r) => {
    const p = map.get(r.id);
    return {
      ...r,
      raised_cents: Number(p?.raised_cents ?? 0),
      gift_count: Number(p?.gift_count ?? 0),
      pledged_cents: Number(p?.pledged_cents ?? 0),
      pledge_count: Number(p?.pledge_count ?? 0),
    };
  });
}

export const listCampaigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context.userId);
    const { data, error } = await supabaseAdmin
      .from("campaigns")
      .select(CAMPAIGN_COLUMNS)
      .order("active", { ascending: false })
      .order("name");
    if (error) throw new Error(error.message);
    return { campaigns: await withProgress(data ?? []) };
  });

/** Public: campaigns the church chose to show on the Give page. */
export const listPublicCampaigns = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = await supabaseAdmin
    .from("campaigns")
    .select(CAMPAIGN_COLUMNS)
    .eq("is_public", true)
    .eq("active", true)
    .order("name");
  return { campaigns: await withProgress(data ?? []) };
});

export const saveCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(1).max(120),
        description: z.string().trim().max(2000).nullable().optional(),
        fund: z.string().trim().min(1).max(120),
        goal_cents: z.number().int().positive(),
        starts_on: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        ends_on: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        is_public: z.boolean().default(false),
        active: z.boolean().default(true),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const payload = {
      name: data.name,
      description: data.description ?? null,
      fund: data.fund,
      goal_cents: data.goal_cents,
      starts_on: data.starts_on ?? null,
      ends_on: data.ends_on ?? null,
      is_public: data.is_public,
      active: data.active,
    };
    const q = data.id
      ? supabaseAdmin.from("campaigns").update(payload).eq("id", data.id).select("id").single()
      : supabaseAdmin
          .from("campaigns")
          .insert({ ...payload, created_by: context.userId })
          .select("id")
          .single();
    const { data: row, error } = await q;
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const deleteCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin.from("campaigns").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export interface PledgeRow {
  id: string;
  campaign_id: string;
  contact_id: string | null;
  user_id: string | null;
  pledger_name: string;
  amount_cents: number;
  frequency: PledgeFrequency;
  start_on: string | null;
  end_on: string | null;
  notes: string | null;
  created_at: string;
  given_cents: number;
}

const PLEDGE_COLUMNS =
  "id, campaign_id, contact_id, user_id, pledger_name, amount_cents, frequency, start_on, end_on, notes, created_at";

/** Amount each pledger has given toward the campaign (tagged, or by fund within the window). */
async function givenByPledger(
  campaign: { id: string; fund: string; starts_on: string | null; ends_on: string | null },
  pledges: { user_id: string | null; contact_id: string | null }[],
) {
  const userIds = pledges.map((p) => p.user_id).filter((x): x is string => Boolean(x));
  const contactIds = pledges.map((p) => p.contact_id).filter((x): x is string => Boolean(x));
  if (userIds.length === 0 && contactIds.length === 0)
    return { byUser: new Map<string, number>(), byContact: new Map<string, number>() };
  let q = supabaseAdmin
    .from("donations")
    .select("amount_cents, user_id, contact_id, fund, campaign_id, donated_at");
  const ors: string[] = [];
  if (userIds.length) ors.push(`user_id.in.(${userIds.join(",")})`);
  if (contactIds.length) ors.push(`contact_id.in.(${contactIds.join(",")})`);
  q = q.or(ors.join(","));
  const { data } = await q;
  const byUser = new Map<string, number>();
  const byContact = new Map<string, number>();
  for (const d of data ?? []) {
    const counts =
      d.campaign_id === campaign.id ||
      (!d.campaign_id &&
        d.fund === campaign.fund &&
        (!campaign.starts_on || d.donated_at >= `${campaign.starts_on}T00:00:00Z`) &&
        (!campaign.ends_on || d.donated_at < `${campaign.ends_on}T23:59:59.999Z`));
    if (!counts) continue;
    if (d.user_id) byUser.set(d.user_id, (byUser.get(d.user_id) ?? 0) + d.amount_cents);
    if (d.contact_id)
      byContact.set(d.contact_id, (byContact.get(d.contact_id) ?? 0) + d.amount_cents);
  }
  return { byUser, byContact };
}

export const getCampaign = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: c } = await supabaseAdmin
      .from("campaigns")
      .select(CAMPAIGN_COLUMNS)
      .eq("id", data.id)
      .maybeSingle();
    if (!c) throw new Error("Campaign not found");
    const [[campaign], { data: pledges }, funds] = await Promise.all([
      withProgress([c]),
      supabaseAdmin
        .from("pledges")
        .select(PLEDGE_COLUMNS)
        .eq("campaign_id", c.id)
        .order("pledger_name"),
      loadFunds(),
    ]);
    const list = (pledges ?? []) as Omit<PledgeRow, "given_cents">[];
    const { byUser, byContact } = await givenByPledger(c, list);
    const rows: PledgeRow[] = list.map((p) => ({
      ...p,
      frequency: p.frequency as PledgeFrequency,
      given_cents:
        (p.user_id ? byUser.get(p.user_id) : undefined) ??
        (p.contact_id ? byContact.get(p.contact_id) : undefined) ??
        0,
    }));
    return { campaign, pledges: rows, funds };
  });

export const savePledge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        campaign_id: z.string().uuid(),
        contact_id: z.string().uuid().nullable(),
        pledger_name: z.string().trim().max(160).optional(),
        amount_cents: z.number().int().positive(),
        frequency: z.enum(["one_time", "weekly", "monthly", "yearly"]).default("one_time"),
        start_on: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        end_on: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        notes: z.string().trim().max(1000).nullable().optional(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { contact, userId } = await resolveDonor(data.contact_id, null);
    const name =
      (contact ? [contact.first_name, contact.last_name].filter(Boolean).join(" ") : "") ||
      data.pledger_name?.trim();
    if (!name) throw new Error("Choose a person or enter a name");
    const payload = {
      campaign_id: data.campaign_id,
      contact_id: contact?.id ?? null,
      user_id: userId,
      pledger_name: name,
      amount_cents: data.amount_cents,
      frequency: data.frequency,
      start_on: data.start_on ?? null,
      end_on: data.end_on ?? null,
      notes: data.notes ?? null,
    };
    const q = data.id
      ? supabaseAdmin.from("pledges").update(payload).eq("id", data.id).select("id").single()
      : supabaseAdmin
          .from("pledges")
          .insert({ ...payload, created_by: context.userId })
          .select("id")
          .single();
    const { data: row, error } = await q;
    if (error) throw new Error(error.message);
    return { id: row.id };
  });

export const deletePledge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin.from("pledges").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** The member's giving screen: active campaigns, progress, and their own pledges. */
export const getMyPledges = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    // RLS: members read active campaigns and only their own pledges.
    const [{ data: campaigns }, { data: pledges }, { data: gifts }] = await Promise.all([
      supabase.from("campaigns").select(CAMPAIGN_COLUMNS).eq("active", true).order("name"),
      supabase.from("pledges").select(PLEDGE_COLUMNS).eq("user_id", userId),
      supabase
        .from("donations")
        .select("amount_cents, fund, campaign_id, donated_at")
        .eq("user_id", userId),
    ]);
    const withP = await withProgress(campaigns ?? []);
    return {
      campaigns: withP.map((c) => {
        const mine = (pledges ?? []).find((p) => p.campaign_id === c.id) ?? null;
        const given = (gifts ?? [])
          .filter(
            (d) =>
              d.campaign_id === c.id ||
              (!d.campaign_id &&
                d.fund === c.fund &&
                (!c.starts_on || d.donated_at >= `${c.starts_on}T00:00:00Z`) &&
                (!c.ends_on || d.donated_at < `${c.ends_on}T23:59:59.999Z`)),
          )
          .reduce((s, d) => s + d.amount_cents, 0);
        return {
          ...c,
          my_pledge: mine
            ? {
                amount_cents: mine.amount_cents,
                frequency: mine.frequency as PledgeFrequency,
                start_on: mine.start_on,
                end_on: mine.end_on,
              }
            : null,
          my_given_cents: given,
        };
      }),
    };
  });
