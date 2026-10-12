import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { coerceCustomFieldValue, toDefinition, type CustomFieldValue } from "@/lib/custom-fields";
import { DEFAULT_FUNDS } from "@/lib/giving";
import {
  formatAddressDisplay,
  isAddressComplete,
  normalizeAddress,
  type AddressParts,
} from "@/lib/address";
import {
  SOURCE_SYSTEM,
  dryRun,
  isChild,
  normalizeGroupRole,
  normalizeMembership,
  normalizeMethod,
  parseBool,
  parseDateOnly,
  parseDateTime,
  parseMoneyCents,
  projectRow,
  sourceKey,
  type ColumnTarget,
  type DryRunSummary,
  type ImportKind,
} from "@/lib/pco-import";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r) => r.role === "admin")) throw new Error("Only admins can import");
}

const TargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("field"), key: z.string().max(64) }),
  z.object({ kind: z.literal("custom_field"), definition_id: z.string().uuid() }),
  z.object({ kind: z.literal("skip") }),
]);

const ImportInput = z.object({
  kind: z.enum(["people", "households", "groups", "group_members", "giving", "checkins"]),
  rows: z.array(z.record(z.string(), z.string())).max(20000),
  mapping: z.record(z.string(), TargetSchema),
  fileName: z.string().max(200).optional(),
  amountsInCents: z.boolean().optional(),
  // One-click API migration: each page of a kind accumulates onto one run
  // (runId), row numbers continue across pages (rowOffset), and records the
  // API mapper left out on purpose are reported as skipped (upstreamSkipped).
  runId: z.string().uuid().optional(),
  rowOffset: z.number().int().min(0).max(10_000_000).optional(),
  upstreamSkipped: z.array(z.string().max(300)).max(1000).optional(),
});
type ImportInputT = z.infer<typeof ImportInput>;

type Prepared = {
  source_id?: string;
  error?: string;
  data: Record<string, string>;
  row: number;
  /** Position in input.rows (row is the human-facing number). */
  index: number;
};

/** Project every row and run the per-kind sanity checks shared by preview and commit. */
function prepare(input: ImportInputT): Prepared[] {
  return input.rows.map((raw, i) => {
    const data = projectRow(raw, input.mapping);
    const row = i + 2 + (input.rowOffset ?? 0);
    const err = validateRow(input.kind, data, input.amountsInCents ?? false);
    if (err) return { error: err, data, row, index: i };
    const idField =
      input.kind === "group_members"
        ? `${data.group_source_id}|${data.person_source_id}`
        : data.source_id;
    return { source_id: idField, data, row, index: i };
  });
}

function validateRow(
  kind: ImportKind,
  d: Record<string, string>,
  amountsInCents: boolean,
): string | null {
  switch (kind) {
    case "people":
      if (!d.source_id) return "Person ID missing";
      if (!d.first_name && !d.last_name && !d.email) return "No name or email";
      return null;
    case "households":
      if (!d.source_id) return "Household ID missing";
      return null;
    case "groups":
      if (!d.source_id) return "Group ID missing";
      if (!d.name) return "Group name missing";
      return null;
    case "group_members":
      if (!d.group_source_id || !d.person_source_id) return "Group ID or Person ID missing";
      return null;
    case "giving": {
      if (!d.source_id) return "Donation ID missing";
      const cents = parseMoneyCents(d.amount, amountsInCents);
      if (cents === null) return `Amount "${d.amount ?? ""}" is not a number`;
      if (cents <= 0) return "Amount must be positive (refunds are not imported)";
      if (!d.fund) return "Fund missing";
      if (!parseDateTime(d.received_at)) return `Date "${d.received_at ?? ""}" is not a date`;
      return null;
    }
    case "checkins":
      if (!d.source_id) return "Check-in ID missing";
      if (!d.person_source_id) return "Person ID missing";
      if (!parseDateTime(d.checked_in_at)) return `Date "${d.checked_in_at ?? ""}" is not a date`;
      return null;
  }
}

const TABLE_FOR_KIND: Record<
  ImportKind,
  "contacts" | "households" | "groups" | "donations" | "checkin_sessions" | "group_members"
> = {
  people: "contacts",
  households: "households",
  groups: "groups",
  group_members: "group_members",
  giving: "donations",
  checkins: "checkin_sessions",
};

async function existingSourceIds(kind: ImportKind, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (ids.length === 0) return out;
  if (kind === "group_members") {
    // Existing memberships are (group source id | person source id) pairs.
    const { data: groups } = await supabaseAdmin
      .from("groups")
      .select("id, source_id")
      .eq("source_system", SOURCE_SYSTEM);
    const gmap = new Map((groups ?? []).map((g) => [g.id, g.source_id]));
    const { data: contacts } = await supabaseAdmin
      .from("contacts")
      .select("email, source_id")
      .eq("source_system", SOURCE_SYSTEM)
      .not("email", "is", null);
    const cByEmail = new Map((contacts ?? []).map((c) => [c.email!.toLowerCase(), c.source_id]));
    const { data: members } = await supabaseAdmin
      .from("group_members")
      .select("group_id, person_id")
      .in("group_id", Array.from(gmap.keys()));
    const personIds = Array.from(new Set((members ?? []).map((m) => m.person_id)));
    const { data: profs } = personIds.length
      ? await supabaseAdmin.from("profiles").select("id, email").in("id", personIds)
      : { data: [] as { id: string; email: string | null }[] };
    const emailByProfile = new Map(
      (profs ?? []).map((p) => [p.id, p.email?.toLowerCase() ?? null]),
    );
    for (const m of members ?? []) {
      const email = emailByProfile.get(m.person_id) ?? null;
      const pid = email ? cByEmail.get(email) : undefined;
      const gid = gmap.get(m.group_id);
      if (gid && pid) out.add(`${gid.replace(/^group:/, "")}|${pid.replace(/^person:/, "")}`);
    }
    return out;
  }
  const table = TABLE_FOR_KIND[kind];
  const prefix =
    kind === "people"
      ? "person"
      : kind === "households"
        ? "household"
        : kind === "groups"
          ? "group"
          : kind === "giving"
            ? "donation"
            : "checkin";
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500).map((id) => sourceKey(prefix, id));
    // Every table here carries the same two source columns.
    const { data } = await supabaseAdmin
      .from(table as "contacts")
      .select("source_id")
      .eq("source_system", SOURCE_SYSTEM)
      .in("source_id", chunk);
    for (const r of data ?? []) if (r.source_id) out.add(r.source_id.replace(`${prefix}:`, ""));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Preview (dry run)
// ---------------------------------------------------------------------------
export const previewImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ImportInput.parse(i))
  .handler(async ({ data, context }): Promise<DryRunSummary & { unmatched: number }> => {
    await assertAdmin(context.userId);
    const prepared = prepare(data);
    const ids = prepared.map((p) => p.source_id).filter((x): x is string => Boolean(x));
    const existing = await existingSourceIds(data.kind, Array.from(new Set(ids)));
    const summary = dryRun(prepared, existing);
    // Rows that reference people/groups not yet imported will be skipped on commit.
    let unmatched = 0;
    if (data.kind === "giving" || data.kind === "checkins" || data.kind === "group_members") {
      const personIds = Array.from(
        new Set(prepared.map((p) => p.data.person_source_id).filter(Boolean)),
      );
      const known = await existingSourceIds("people", personIds);
      unmatched = prepared.filter(
        (p) => p.data.person_source_id && !known.has(p.data.person_source_id),
      ).length;
    }
    return { ...summary, unmatched };
  });

// ---------------------------------------------------------------------------
// Commit
// ---------------------------------------------------------------------------
interface Counters {
  created: number;
  updated: number;
  skipped: number;
  errors: { row: number; reason: string }[];
}

async function contactBySource(personId: string) {
  const { data } = await supabaseAdmin
    .from("contacts")
    .select("id, first_name, last_name, email, phone")
    .eq("source_system", SOURCE_SYSTEM)
    .eq("source_id", sourceKey("person", personId))
    .maybeSingle();
  return data;
}

async function profileIdByEmail(email: string | null): Promise<string | null> {
  if (!email) return null;
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .ilike("email", email)
    .is("archived_at", null)
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

async function importPeople(
  rows: Prepared[],
  mapping: Record<string, ColumnTarget>,
  rawRows: Record<string, string>[],
  c: Counters,
  userId: string,
) {
  // Custom-field targets
  const cfIds = Object.values(mapping).flatMap((t) =>
    t.kind === "custom_field" ? [t.definition_id] : [],
  );
  const { data: defRows } = cfIds.length
    ? await supabaseAdmin
        .from("custom_field_definitions")
        .select(
          "id, entity, key, label, type, options, help_text, required, sort_order, visibility, archived_at",
        )
        .in("id", cfIds)
        .eq("entity", "contact")
        .is("archived_at", null)
    : { data: [] };
  const defs = new Map((defRows ?? []).map((r) => [r.id, toDefinition(r)]));
  const cfColumns = Object.entries(mapping).filter(([, t]) => t.kind === "custom_field") as [
    string,
    { kind: "custom_field"; definition_id: string },
  ][];

  for (const p of rows) {
    if (p.error) {
      c.errors.push({ row: p.row, reason: p.error });
      continue;
    }
    const d = p.data;
    try {
      const key = sourceKey("person", d.source_id!);
      const email = d.email?.toLowerCase() || null;
      const address =
        [
          d.address_line1,
          d.address_line2,
          [d.city, d.state].filter(Boolean).join(", "),
          d.postal_code,
        ]
          .filter(Boolean)
          .join(", ") || null;
      const contactType = normalizeMembership(d.membership);
      const child = isChild(d);
      const payload = {
        first_name: d.first_name || d.last_name || email || "Unknown",
        last_name: d.last_name || null,
        email,
        phone: d.phone || null,
        address,
        // Only write notes the source actually has: a re-sync must not wipe
        // notes staff have added in the app since the first import.
        ...(d.notes ? { notes: d.notes } : {}),
        contact_type: contactType,
        source: "pco_import",
        source_system: SOURCE_SYSTEM,
        source_id: key,
      };
      let contactId: string | null = null;
      let created = false;
      const existing = await contactBySource(d.source_id!);
      if (existing) {
        await supabaseAdmin.from("contacts").update(payload).eq("id", existing.id);
        contactId = existing.id;
      } else {
        // Match an existing CRM record by email (the dedupe trigger would merge
        // an insert anyway); otherwise create. Children stay off the CRM list
        // unless they have an email, but still get a household record below.
        let byEmail: { id: string } | null = null;
        if (email) {
          const { data } = await supabaseAdmin
            .from("contacts")
            .select("id")
            .ilike("email", email)
            .limit(1)
            .maybeSingle();
          byEmail = data;
        }
        if (byEmail) {
          await supabaseAdmin.from("contacts").update(payload).eq("id", byEmail.id);
          contactId = byEmail.id;
        } else if (!child || email) {
          const { data: ins, error } = await supabaseAdmin
            .from("contacts")
            .insert({ ...payload, created_by: userId })
            .select("id")
            .maybeSingle();
          if (error) throw new Error(error.message);
          contactId = ins?.id ?? null;
          created = true;
        }
      }
      // Custom field values
      if (contactId && cfColumns.length) {
        const raw = rawRows[p.index];
        const writes: {
          definition_id: string;
          entity_id: string;
          value: CustomFieldValue;
          updated_by: string;
        }[] = [];
        for (const [col, t] of cfColumns) {
          const def = defs.get(t.definition_id);
          const v = (raw?.[col] ?? "").trim();
          if (!def || !v) continue;
          const res = coerceCustomFieldValue(def, v);
          if (!res.ok) throw new Error(`${col}: ${res.error}`);
          if (res.value !== null)
            writes.push({
              definition_id: def.id,
              entity_id: contactId,
              value: res.value,
              updated_by: userId,
            });
        }
        if (writes.length)
          await supabaseAdmin
            .from("custom_field_values")
            .upsert(writes, { onConflict: "definition_id,entity_id" });
      }
      // Household from the people file (Household ID column)
      if (d.household_id) {
        await upsertHouseholdMember({
          householdSourceId: d.household_id,
          householdName: d.household_name || null,
          address: {
            line1: d.address_line1 ?? "",
            line2: d.address_line2 ?? null,
            city: d.city ?? "",
            state: d.state ?? "",
            postal_code: d.postal_code ?? "",
          },
          person: {
            sourceId: d.source_id!,
            first_name: d.first_name || null,
            last_name: d.last_name || null,
            email,
            phone: d.phone || null,
            birthdate: parseDateOnly(d.birthdate),
            gender: d.gender || null,
            child,
            isPrimary: parseBool(d.household_primary),
            contactType,
          },
          userId,
        });
      }
      if (created) c.created++;
      else if (contactId) c.updated++;
      else c.skipped++;
    } catch (e) {
      c.errors.push({ row: p.row, reason: e instanceof Error ? e.message : String(e) });
    }
  }
}

async function upsertHouseholdMember(args: {
  householdSourceId: string;
  householdName: string | null;
  address: AddressParts | null;
  person: {
    sourceId: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    phone: string | null;
    birthdate: string | null;
    gender: string | null;
    child: boolean;
    isPrimary: boolean;
    contactType: "member" | "visitor";
  };
  userId: string;
}) {
  const hhKey = sourceKey("household", args.householdSourceId);
  let householdId: string;
  const { data: existingHh } = await supabaseAdmin
    .from("households")
    .select("id")
    .eq("source_system", SOURCE_SYSTEM)
    .eq("source_id", hhKey)
    .maybeSingle();
  const addr = args.address && isAddressComplete(args.address) ? args.address : null;
  const hhPayload = {
    name: args.householdName,
    ...(addr
      ? { address_normalized: normalizeAddress(addr), address_display: formatAddressDisplay(addr) }
      : {}),
  };
  if (existingHh) {
    householdId = existingHh.id;
    await supabaseAdmin.from("households").update(hhPayload).eq("id", householdId);
  } else {
    const { data: ins, error } = await supabaseAdmin
      .from("households")
      .insert({ ...hhPayload, source_system: SOURCE_SYSTEM, source_id: hhKey })
      .select("id")
      .single();
    if (error) throw new Error(`household: ${error.message}`);
    householdId = ins.id;
  }
  const memberKey = sourceKey("person", args.person.sourceId);
  const profileId = args.person.child ? null : await profileIdByEmail(args.person.email);
  const memberPayload = {
    household_id: householdId,
    first_name: args.person.first_name,
    last_name: args.person.last_name,
    member_kind: args.person.child ? "child" : "adult",
    is_primary: args.person.isPrimary,
    date_of_birth: args.person.birthdate,
    gender: args.person.gender,
    email: args.person.child ? null : args.person.email,
    phone: args.person.phone,
    affiliation: (args.person.contactType === "member" ? "member" : "visitor") as
      | "member"
      | "visitor",
    source_system: SOURCE_SYSTEM,
    source_id: memberKey,
  };
  const { data: existingMember } = await supabaseAdmin
    .from("household_members")
    .select("id")
    .eq("source_system", SOURCE_SYSTEM)
    .eq("source_id", memberKey)
    .maybeSingle();
  if (existingMember) {
    await supabaseAdmin.from("household_members").update(memberPayload).eq("id", existingMember.id);
  } else {
    // A profile already linked to a household member elsewhere keeps that row.
    const { error } = await supabaseAdmin
      .from("household_members")
      .insert({
        ...memberPayload,
        created_by: args.userId,
        ...(profileId ? { profile_id: profileId } : {}),
      })
      .select("id")
      .maybeSingle();
    if (error && !error.message.includes("uq_household_members_profile"))
      throw new Error(`household member: ${error.message}`);
  }
}

async function importHouseholds(rows: Prepared[], c: Counters, userId: string) {
  for (const p of rows) {
    if (p.error) {
      c.errors.push({ row: p.row, reason: p.error });
      continue;
    }
    const d = p.data;
    try {
      const address: AddressParts = {
        line1: d.address_line1 ?? "",
        line2: d.address_line2 ?? null,
        city: d.city ?? "",
        state: d.state ?? "",
        postal_code: d.postal_code ?? "",
      };
      const hhKey = sourceKey("household", d.source_id!);
      const { data: existingHh } = await supabaseAdmin
        .from("households")
        .select("id")
        .eq("source_system", SOURCE_SYSTEM)
        .eq("source_id", hhKey)
        .maybeSingle();
      if (d.person_source_id) {
        const contact = await contactBySource(d.person_source_id);
        if (!contact) {
          c.skipped++;
          c.errors.push({
            row: p.row,
            reason: `Person ${d.person_source_id} not imported yet (import People first)`,
          });
          continue;
        }
        await upsertHouseholdMember({
          householdSourceId: d.source_id!,
          householdName: d.name || null,
          address,
          person: {
            sourceId: d.person_source_id,
            first_name: contact.first_name,
            last_name: contact.last_name,
            email: contact.email,
            phone: contact.phone,
            birthdate: null,
            gender: null,
            child: false,
            isPrimary: parseBool(d.is_primary),
            contactType: "visitor",
          },
          userId,
        });
      } else {
        const addr = isAddressComplete(address) ? address : null;
        const payload = {
          name: d.name || null,
          ...(addr
            ? {
                address_normalized: normalizeAddress(addr),
                address_display: formatAddressDisplay(addr),
              }
            : {}),
        };
        if (existingHh)
          await supabaseAdmin.from("households").update(payload).eq("id", existingHh.id);
        else {
          const { error } = await supabaseAdmin
            .from("households")
            .insert({ ...payload, source_system: SOURCE_SYSTEM, source_id: hhKey });
          if (error) throw new Error(error.message);
        }
      }
      if (existingHh) c.updated++;
      else c.created++;
    } catch (e) {
      c.errors.push({ row: p.row, reason: e instanceof Error ? e.message : String(e) });
    }
  }
}

async function importGroups(rows: Prepared[], c: Counters, userId: string) {
  for (const p of rows) {
    if (p.error) {
      c.errors.push({ row: p.row, reason: p.error });
      continue;
    }
    const d = p.data;
    try {
      const key = sourceKey("group", d.source_id!);
      const base = {
        name: d.name!,
        group_type: d.group_type || null,
        description: d.description || null,
        meeting_schedule: d.schedule || null,
        location: d.location || null,
        is_public: d.public === undefined ? true : parseBool(d.public),
      };
      const { data: existing } = await supabaseAdmin
        .from("groups")
        .select("id")
        .eq("source_system", SOURCE_SYSTEM)
        .eq("source_id", key)
        .maybeSingle();
      if (existing) {
        await supabaseAdmin.from("groups").update(base).eq("id", existing.id);
        c.updated++;
      } else {
        const slugBase =
          d
            .name!.toLowerCase()
            .normalize("NFKD")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 50) || "group";
        const { data: taken } = await supabaseAdmin
          .from("groups")
          .select("slug")
          .like("slug", `${slugBase}%`);
        const slugs = new Set((taken ?? []).map((t) => t.slug));
        let slug = slugBase;
        for (let n = 2; slugs.has(slug); n++) slug = `${slugBase}-${n}`;
        const { error } = await supabaseAdmin.from("groups").insert({
          ...base,
          slug,
          source_system: SOURCE_SYSTEM,
          source_id: key,
          created_by: userId,
        });
        if (error) throw new Error(error.message);
        c.created++;
      }
    } catch (e) {
      c.errors.push({ row: p.row, reason: e instanceof Error ? e.message : String(e) });
    }
  }
}

async function importGroupMembers(rows: Prepared[], c: Counters, userId: string) {
  for (const p of rows) {
    if (p.error) {
      c.errors.push({ row: p.row, reason: p.error });
      continue;
    }
    const d = p.data;
    try {
      const { data: group } = await supabaseAdmin
        .from("groups")
        .select("id")
        .eq("source_system", SOURCE_SYSTEM)
        .eq("source_id", sourceKey("group", d.group_source_id!))
        .maybeSingle();
      if (!group) {
        c.skipped++;
        c.errors.push({
          row: p.row,
          reason: `Group ${d.group_source_id} not imported yet (import Groups first)`,
        });
        continue;
      }
      const contact = await contactBySource(d.person_source_id!);
      if (!contact) {
        c.skipped++;
        c.errors.push({
          row: p.row,
          reason: `Person ${d.person_source_id} not imported yet (import People first)`,
        });
        continue;
      }
      const profileId = await profileIdByEmail(contact.email);
      if (!profileId) {
        c.skipped++;
        c.errors.push({
          row: p.row,
          reason: `${contact.first_name} ${contact.last_name ?? ""} has no app account yet; rosters hold people who have signed in. Re-run after they sign up.`,
        });
        continue;
      }
      const role = normalizeGroupRole(d.role);
      const { data: existing } = await supabaseAdmin
        .from("group_members")
        .select("id")
        .eq("group_id", group.id)
        .eq("person_id", profileId)
        .maybeSingle();
      if (existing) {
        await supabaseAdmin
          .from("group_members")
          .update({ role, status: "active" })
          .eq("id", existing.id);
        c.updated++;
      } else {
        const { error } = await supabaseAdmin.from("group_members").insert({
          group_id: group.id,
          person_id: profileId,
          role,
          added_by: userId,
          joined_at: parseDateTime(d.joined_at) ?? new Date().toISOString(),
        });
        if (error) throw new Error(error.message);
        c.created++;
      }
    } catch (e) {
      c.errors.push({ row: p.row, reason: e instanceof Error ? e.message : String(e) });
    }
  }
}

async function importGiving(rows: Prepared[], c: Counters, amountsInCents: boolean) {
  // Make sure every fund in the file exists in the configurable list.
  const { data: fundsRow } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", "giving.funds")
    .maybeSingle();
  let funds: string[] = DEFAULT_FUNDS;
  try {
    const parsed = fundsRow?.value ? JSON.parse(fundsRow.value) : null;
    if (Array.isArray(parsed) && parsed.length) funds = parsed.map(String);
  } catch {
    /* keep default */
  }
  const newFunds = new Set<string>();
  for (const p of rows)
    if (!p.error && p.data.fund && !funds.includes(p.data.fund)) newFunds.add(p.data.fund);
  if (newFunds.size) {
    funds = [...funds, ...newFunds];
    await supabaseAdmin
      .from("app_settings")
      .upsert({ key: "giving.funds", value: JSON.stringify(funds) });
  }

  for (const p of rows) {
    if (p.error) {
      c.errors.push({ row: p.row, reason: p.error });
      continue;
    }
    const d = p.data;
    try {
      const key = sourceKey("donation", d.source_id!);
      const contact = d.person_source_id ? await contactBySource(d.person_source_id) : null;
      const email = (contact?.email ?? d.donor_email ?? "").toLowerCase() || null;
      const userId = await profileIdByEmail(email);
      const donorName =
        (contact ? [contact.first_name, contact.last_name].filter(Boolean).join(" ") : "") ||
        d.donor_name ||
        "Unknown donor";
      const method = normalizeMethod(d.payment_method);
      const payload = {
        donor_name: donorName,
        donor_email: email,
        donor_phone: contact?.phone ?? null,
        contact_id: contact?.id ?? null,
        user_id: userId,
        amount_cents: parseMoneyCents(d.amount, amountsInCents)!,
        fund: d.fund!,
        payment_method: method,
        check_number: method === "check" ? d.check_number || null : null,
        donated_at: parseDateTime(d.received_at)!,
        is_recurring: false,
        notes: d.batch ? `Planning Center batch: ${d.batch}` : null,
        source_system: SOURCE_SYSTEM,
        source_id: key,
      };
      const { data: existing } = await supabaseAdmin
        .from("donations")
        .select("id")
        .eq("source_system", SOURCE_SYSTEM)
        .eq("source_id", key)
        .maybeSingle();
      if (existing) {
        const { error } = await supabaseAdmin
          .from("donations")
          .update(payload)
          .eq("id", existing.id);
        if (error) throw new Error(error.message);
        c.updated++;
      } else {
        const { error } = await supabaseAdmin.from("donations").insert(payload);
        if (error) throw new Error(error.message);
        c.created++;
      }
    } catch (e) {
      c.errors.push({ row: p.row, reason: e instanceof Error ? e.message : String(e) });
    }
  }
}

async function importedRoomId(): Promise<string> {
  const { data } = await supabaseAdmin
    .from("checkin_rooms")
    .select("id")
    .eq("name", "Imported (Planning Center)")
    .maybeSingle();
  if (data) return data.id;
  const { data: ins, error } = await supabaseAdmin
    .from("checkin_rooms")
    .insert({
      name: "Imported (Planning Center)",
      description: "Historical check-ins imported from Planning Center. Not a real room.",
      active: false,
      sort_order: 999,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return ins.id;
}

async function importCheckins(rows: Prepared[], c: Counters) {
  const roomId = await importedRoomId();
  for (const p of rows) {
    if (p.error) {
      c.errors.push({ row: p.row, reason: p.error });
      continue;
    }
    const d = p.data;
    try {
      const key = sourceKey("checkin", d.source_id!);
      const { data: member } = await supabaseAdmin
        .from("household_members")
        .select("id")
        .eq("source_system", SOURCE_SYSTEM)
        .eq("source_id", sourceKey("person", d.person_source_id!))
        .maybeSingle();
      if (!member) {
        c.skipped++;
        c.errors.push({
          row: p.row,
          reason: `Person ${d.person_source_id} has no household record (import People with a Household ID first)`,
        });
        continue;
      }
      const at = parseDateTime(d.checked_in_at)!;
      const payload = {
        child_id: member.id,
        room_id: roomId,
        service_date: at.slice(0, 10),
        checked_in_at: at,
        checked_out_at: at,
        status: "checked_out",
        security_code: (d.security_code || "IMPORT").slice(0, 8),
        notes: [d.event, d.location].filter(Boolean).join(" · ") || null,
        imported: true,
        source_system: SOURCE_SYSTEM,
        source_id: key,
      };
      const { data: existing } = await supabaseAdmin
        .from("checkin_sessions")
        .select("id")
        .eq("source_system", SOURCE_SYSTEM)
        .eq("source_id", key)
        .maybeSingle();
      if (existing) {
        await supabaseAdmin.from("checkin_sessions").update(payload).eq("id", existing.id);
        c.updated++;
      } else {
        const { error } = await supabaseAdmin.from("checkin_sessions").insert(payload);
        if (error) throw new Error(error.message);
        c.created++;
      }
    } catch (e) {
      c.errors.push({ row: p.row, reason: e instanceof Error ? e.message : String(e) });
    }
  }
}

export const runImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => ImportInput.parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const prepared = prepare(data);
    const c: Counters = { created: 0, updated: 0, skipped: 0, errors: [] };
    switch (data.kind) {
      case "people":
        await importPeople(prepared, data.mapping, data.rows, c, context.userId);
        break;
      case "households":
        await importHouseholds(prepared, c, context.userId);
        break;
      case "groups":
        await importGroups(prepared, c, context.userId);
        break;
      case "group_members":
        await importGroupMembers(prepared, c, context.userId);
        break;
      case "giving":
        await importGiving(prepared, c, data.amountsInCents ?? false);
        break;
      case "checkins":
        await importCheckins(prepared, c);
        break;
    }
    for (const reason of data.upstreamSkipped ?? []) {
      c.skipped++;
      c.errors.push({ row: 0, reason });
    }
    if (data.runId) return { runId: await accumulateRun(data.runId, data.rows.length, c), ...c };
    const { data: run } = await supabaseAdmin
      .from("import_runs")
      .insert({
        source_system: SOURCE_SYSTEM,
        kind: data.kind,
        file_name: data.fileName ?? null,
        row_count: data.rows.length,
        created_count: c.created,
        updated_count: c.updated,
        skipped_count: c.skipped,
        error_count: c.errors.length,
        errors: c.errors.slice(0, 2000),
        started_by: context.userId,
      })
      .select("id")
      .single();
    return { runId: run?.id ?? null, ...c };
  });

/** Add one page's counts and errors onto an existing API-migration run. */
async function accumulateRun(runId: string, rowCount: number, c: Counters): Promise<string> {
  const { data: run } = await supabaseAdmin
    .from("import_runs")
    .select(
      "id, row_count, created_count, updated_count, skipped_count, error_count, errors, source_system",
    )
    .eq("id", runId)
    .maybeSingle();
  if (!run || run.source_system !== SOURCE_SYSTEM) throw new Error("Import run not found");
  const prior = (Array.isArray(run.errors) ? run.errors : []) as { row: number; reason: string }[];
  const { error } = await supabaseAdmin
    .from("import_runs")
    .update({
      row_count: run.row_count + rowCount,
      created_count: run.created_count + c.created,
      updated_count: run.updated_count + c.updated,
      skipped_count: run.skipped_count + c.skipped,
      error_count: run.error_count + c.errors.length,
      errors: [...prior, ...c.errors].slice(0, 2000),
    })
    .eq("id", runId);
  if (error) throw new Error(error.message);
  return runId;
}

/** Start an empty run that API-migration pages accumulate onto. */
export const startImportRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        kind: z.enum(["people", "households", "groups", "group_members", "giving", "checkins"]),
        fileName: z.string().max(200),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { data: run, error } = await supabaseAdmin
      .from("import_runs")
      .insert({
        source_system: SOURCE_SYSTEM,
        kind: data.kind,
        file_name: data.fileName,
        started_by: context.userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { runId: run.id };
  });

export const listImportRuns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const { data } = await supabaseAdmin
      .from("import_runs")
      .select(
        "id, kind, file_name, row_count, created_count, updated_count, skipped_count, error_count, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(30);
    return { runs: (data ?? []).map((r) => ({ ...r, kind: r.kind as ImportKind })) };
  });

export const getImportRunErrors = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { data: run } = await supabaseAdmin
      .from("import_runs")
      .select("errors")
      .eq("id", data.id)
      .maybeSingle();
    return {
      errors: (Array.isArray(run?.errors) ? run.errors : []) as { row: number; reason: string }[],
    };
  });

/** Contact custom fields available as column targets. */
export const importTargets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const { data } = await supabaseAdmin
      .from("custom_field_definitions")
      .select("id, label, key")
      .eq("entity", "contact")
      .is("archived_at", null)
      .order("sort_order");
    return { customFields: data ?? [] };
  });
