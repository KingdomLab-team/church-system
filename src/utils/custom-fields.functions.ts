import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import {
  CUSTOM_FIELD_ENTITIES,
  CUSTOM_FIELD_TYPES,
  CUSTOM_FIELD_VISIBILITIES,
  coerceCustomFieldValue,
  keyFromLabel,
  needsOptions,
  resolveFieldAccess,
  sortDefinitions,
  type CustomFieldDefinition,
  type CustomFieldEntity,
  type CustomFieldValue,
  type FieldAccess,
  toDefinition,
} from "@/lib/custom-fields";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function rolesOf(userId: string): Promise<string[]> {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).map((r) => r.role as string);
}
async function assertStaff(userId: string) {
  const roles = await rolesOf(userId);
  if (!roles.includes("admin") && !roles.includes("leader")) throw new Error("Forbidden");
}
async function assertAdmin(userId: string) {
  const roles = await rolesOf(userId);
  if (!roles.includes("admin")) throw new Error("Only admins can manage custom fields");
}

const DEFINITION_COLUMNS =
  "id, entity, key, label, type, options, help_text, required, sort_order, visibility, archived_at";

const EntityEnum = z.enum(CUSTOM_FIELD_ENTITIES);
const ValueSchema = z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()]);
const ValuesInput = z.record(z.string().uuid(), ValueSchema);

export type CustomFieldValues = Record<string, CustomFieldValue | null>;

function valuesFromRows(rows: { definition_id: string; value: unknown }[]): CustomFieldValues {
  const out: CustomFieldValues = {};
  for (const r of rows) out[r.definition_id] = r.value as CustomFieldValue;
  return out;
}

/**
 * Validate a batch of raw values against their definitions. Returns the
 * coerced values (null = clear) or throws with every problem listed.
 */
export function coerceBatch(
  definitions: CustomFieldDefinition[],
  raw: Record<string, unknown>,
): { upserts: { definition_id: string; value: CustomFieldValue }[]; clears: string[] } {
  const byId = new Map(definitions.map((d) => [d.id, d]));
  const upserts: { definition_id: string; value: CustomFieldValue }[] = [];
  const clears: string[] = [];
  const errors: string[] = [];
  for (const [id, value] of Object.entries(raw)) {
    const def = byId.get(id);
    if (!def) {
      errors.push("Unknown field");
      continue;
    }
    if (def.archived_at) {
      errors.push(`${def.label} is archived`);
      continue;
    }
    const res = coerceCustomFieldValue(def, value);
    if (!res.ok) {
      errors.push(res.error);
      continue;
    }
    if (res.value === null) clears.push(id);
    else upserts.push({ definition_id: id, value: res.value });
  }
  if (errors.length) throw new Error(errors.join("; "));
  return { upserts, clears };
}

// ---------------------------------------------------------------------------
// Definitions (admin)
// ---------------------------------------------------------------------------
export const listCustomFieldDefinitions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({ entity: EntityEnum.optional(), includeArchived: z.boolean().optional() })
      .parse(i ?? {}),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    let q = supabaseAdmin.from("custom_field_definitions").select(DEFINITION_COLUMNS);
    if (data.entity) q = q.eq("entity", data.entity);
    if (!data.includeArchived) q = q.is("archived_at", null);
    const { data: rows, error } = await q.order("sort_order").order("label");
    if (error) throw new Error(error.message);
    return { definitions: sortDefinitions((rows ?? []).map(toDefinition)) };
  });

const SaveDefinitionInput = z.object({
  id: z.string().uuid().optional(),
  entity: EntityEnum,
  label: z.string().trim().min(1).max(80),
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,63}$/)
    .optional(),
  type: z.enum(CUSTOM_FIELD_TYPES),
  options: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
  help_text: z.string().trim().max(500).nullable().optional(),
  required: z.boolean().default(false),
  visibility: z.enum(CUSTOM_FIELD_VISIBILITIES).default("staff"),
});

export const saveCustomFieldDefinition = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SaveDefinitionInput.parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    if (needsOptions(data.type) && data.options.length === 0) {
      throw new Error("Choice fields need at least one option");
    }
    const payload = {
      entity: data.entity,
      label: data.label,
      type: data.type,
      options: needsOptions(data.type) ? data.options : [],
      help_text: data.help_text ?? null,
      required: data.required,
      visibility: data.visibility,
    };
    if (data.id) {
      // Type is locked once values exist: silently coercing stored values
      // into another shape would corrupt data.
      const { count } = await supabaseAdmin
        .from("custom_field_values")
        .select("id", { count: "exact", head: true })
        .eq("definition_id", data.id);
      const { data: existing } = await supabaseAdmin
        .from("custom_field_definitions")
        .select("type")
        .eq("id", data.id)
        .maybeSingle();
      if (existing && existing.type !== data.type && (count ?? 0) > 0) {
        throw new Error(
          "This field already has values, so its type cannot change. Archive it and create a new one.",
        );
      }
      const { data: row, error } = await supabaseAdmin
        .from("custom_field_definitions")
        .update(payload)
        .eq("id", data.id)
        .select(DEFINITION_COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      return { definition: toDefinition(row) };
    }
    // New definition: derive a unique key and append to the end.
    const base = data.key ?? keyFromLabel(data.label);
    const { data: siblings } = await supabaseAdmin
      .from("custom_field_definitions")
      .select("key, sort_order")
      .eq("entity", data.entity);
    const keys = new Set((siblings ?? []).map((s) => s.key));
    let key = base;
    for (let n = 2; keys.has(key); n++) key = `${base.slice(0, 60)}_${n}`;
    const sort_order = (siblings ?? []).reduce((m, s) => Math.max(m, s.sort_order), -1) + 1;
    const { data: row, error } = await supabaseAdmin
      .from("custom_field_definitions")
      .insert({ ...payload, key, sort_order, created_by: context.userId })
      .select(DEFINITION_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return { definition: toDefinition(row) };
  });

export const reorderCustomFieldDefinitions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ entity: EntityEnum, ids: z.array(z.string().uuid()).max(500) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    await Promise.all(
      data.ids.map((id, i) =>
        supabaseAdmin
          .from("custom_field_definitions")
          .update({ sort_order: i })
          .eq("id", id)
          .eq("entity", data.entity),
      ),
    );
    return { ok: true as const };
  });

export const setCustomFieldArchived = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ id: z.string().uuid(), archived: z.boolean() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { error } = await supabaseAdmin
      .from("custom_field_definitions")
      .update({ archived_at: data.archived ? new Date().toISOString() : null })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Hard delete is only allowed when no values exist; otherwise archive. */
export const deleteCustomFieldDefinition = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { count } = await supabaseAdmin
      .from("custom_field_values")
      .select("id", { count: "exact", head: true })
      .eq("definition_id", data.id);
    if ((count ?? 0) > 0) {
      throw new Error(`This field has ${count} saved value(s). Archive it instead of deleting.`);
    }
    const { error } = await supabaseAdmin
      .from("custom_field_definitions")
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

// ---------------------------------------------------------------------------
// Values on a record (staff)
// ---------------------------------------------------------------------------
export const getEntityCustomFields = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ entity: EntityEnum, entityId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const [{ data: defs, error }, { data: vals }] = await Promise.all([
      supabaseAdmin
        .from("custom_field_definitions")
        .select(DEFINITION_COLUMNS)
        .eq("entity", data.entity)
        .order("sort_order"),
      supabaseAdmin
        .from("custom_field_values")
        .select("definition_id, value")
        .eq("entity_id", data.entityId),
    ]);
    if (error) throw new Error(error.message);
    const values = valuesFromRows(vals ?? []);
    // Archived definitions only show when they still hold a value.
    const definitions = sortDefinitions((defs ?? []).map(toDefinition)).filter(
      (d) => !d.archived_at || values[d.id] !== undefined,
    );
    return { definitions, values };
  });

export const saveEntityCustomFields = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ entity: EntityEnum, entityId: z.string().uuid(), values: ValuesInput }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: defs } = await supabaseAdmin
      .from("custom_field_definitions")
      .select(DEFINITION_COLUMNS)
      .eq("entity", data.entity);
    const definitions = (defs ?? []).map(toDefinition);
    const { upserts, clears } = coerceBatch(definitions, data.values);
    if (upserts.length) {
      const { error } = await supabaseAdmin.from("custom_field_values").upsert(
        upserts.map((u) => ({ ...u, entity_id: data.entityId, updated_by: context.userId })),
        { onConflict: "definition_id,entity_id" },
      );
      if (error) throw new Error(error.message);
    }
    if (clears.length) {
      const { error } = await supabaseAdmin
        .from("custom_field_values")
        .delete()
        .eq("entity_id", data.entityId)
        .in("definition_id", clears);
      if (error) throw new Error(error.message);
    }
    return { ok: true as const };
  });

// ---------------------------------------------------------------------------
// The member's own record (app). Reads and writes go through the caller's
// own client so RLS, not this code, is what enforces visibility.
// ---------------------------------------------------------------------------
export interface MyCustomField {
  definition: CustomFieldDefinition;
  value: CustomFieldValue | null;
  access: FieldAccess;
}

async function resolveMyEntities(userId: string) {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("email, household_id, archived_at")
    .eq("id", userId)
    .maybeSingle();
  if (!profile || profile.archived_at) return { contactId: null, householdId: null };
  let contactId: string | null = null;
  if (profile.email) {
    const { data: c } = await supabaseAdmin
      .from("contacts")
      .select("id")
      .ilike("email", profile.email)
      .limit(1)
      .maybeSingle();
    contactId = c?.id ?? null;
  }
  return { contactId, householdId: profile.household_id ?? null };
}

export const getMyCustomFields = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { contactId, householdId } = await resolveMyEntities(userId);
    // RLS: members only receive member-visible/editable, unarchived definitions.
    const { data: defs } = await supabase
      .from("custom_field_definitions")
      .select(DEFINITION_COLUMNS)
      .order("sort_order");
    const ids = [contactId, householdId].filter((x): x is string => Boolean(x));
    const { data: vals } = ids.length
      ? await supabase
          .from("custom_field_values")
          .select("definition_id, entity_id, value")
          .in("entity_id", ids)
      : { data: [] as { definition_id: string; entity_id: string; value: unknown }[] };
    const values = valuesFromRows(vals ?? []);
    const build = (entity: CustomFieldEntity, own: boolean): MyCustomField[] =>
      sortDefinitions((defs ?? []).map(toDefinition))
        .filter((d) => d.entity === entity)
        .map((definition) => ({
          definition,
          value: values[definition.id] ?? null,
          access: resolveFieldAccess(definition, "member", own),
        }))
        .filter((f) => f.access !== "hidden");
    return {
      contact: { entityId: contactId, fields: build("contact", Boolean(contactId)) },
      household: { entityId: householdId, fields: build("household", Boolean(householdId)) },
    };
  });

export const saveMyCustomFields = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ values: ValuesInput }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { contactId, householdId } = await resolveMyEntities(userId);
    const { data: defs } = await supabase
      .from("custom_field_definitions")
      .select(DEFINITION_COLUMNS)
      .in("id", Object.keys(data.values));
    const definitions = (defs ?? []).map(toDefinition);
    for (const d of definitions) {
      if (d.visibility !== "member_editable") throw new Error(`${d.label} cannot be edited`);
    }
    const { upserts, clears } = coerceBatch(definitions, data.values);
    const byId = new Map(definitions.map((d) => [d.id, d]));
    const entityFor = (definitionId: string) => {
      const d = byId.get(definitionId)!;
      const id = d.entity === "contact" ? contactId : householdId;
      if (!id) throw new Error(`No ${d.entity} record is linked to your account yet`);
      return id;
    };
    if (upserts.length) {
      const { error } = await supabase.from("custom_field_values").upsert(
        upserts.map((u) => ({ ...u, entity_id: entityFor(u.definition_id), updated_by: userId })),
        { onConflict: "definition_id,entity_id" },
      );
      if (error) throw new Error(error.message);
    }
    for (const id of clears) {
      const { error } = await supabase
        .from("custom_field_values")
        .delete()
        .eq("definition_id", id)
        .eq("entity_id", entityFor(id));
      if (error) throw new Error(error.message);
    }
    return { ok: true as const };
  });
