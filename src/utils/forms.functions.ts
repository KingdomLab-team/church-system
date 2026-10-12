import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { notifyTrigger } from "./notifications.server";
import {
  CUSTOM_FIELD_TYPES,
  formatCustomFieldValue,
  keyFromLabel,
  needsOptions,
  toDefinition,
} from "@/lib/custom-fields";
import {
  ANON_LIMITS,
  anonRateLimitExceeded,
  contactPatchFromSubmission,
  customFieldValuesFromSubmission,
  formAvailability,
  slugifyForm,
  uniqueFieldKey,
  validateSubmission,
  type FormAvailability,
  type FormField,
  type FormRecord,
} from "@/lib/forms";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const ok = (data ?? []).some((r) => r.role === "admin" || r.role === "leader");
  if (!ok) throw new Error("Forbidden");
}

const FORM_PUBLIC_COLUMNS =
  "id, slug, title, description, status, opens_at, closes_at, submission_limit, login_required, confirmation_message, show_in_app";
const FORM_ADMIN_COLUMNS = `${FORM_PUBLIC_COLUMNS}, notify_staff_user_ids, notify_emails, create_contact, created_at, updated_at`;
const FIELD_COLUMNS =
  "id, form_id, key, label, type, options, help_text, placeholder, required, sort_order, map_to";

type FieldRow = {
  id: string;
  form_id: string;
  key: string;
  label: string;
  type: string;
  options: unknown;
  help_text: string | null;
  placeholder: string | null;
  required: boolean;
  sort_order: number;
  map_to: string | null;
};
function toField(r: FieldRow): FormField {
  return {
    ...r,
    type: r.type as FormField["type"],
    options: Array.isArray(r.options) ? r.options.map(String) : [],
  };
}

type FormRow = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  status: string;
  opens_at: string | null;
  closes_at: string | null;
  submission_limit: number | null;
  login_required: boolean;
  confirmation_message: string | null;
  show_in_app: boolean;
};
function toForm(r: FormRow): FormRecord {
  return { ...r, status: r.status as FormRecord["status"] };
}

async function countSubmissions(formId: string): Promise<number> {
  const { count } = await supabaseAdmin
    .from("form_submissions")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId);
  return count ?? 0;
}

/** Optional identity for public server functions: a bearer token, if present. */
async function optionalUserId(): Promise<string | null> {
  try {
    const auth = getRequest()?.headers.get("authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return null;
    const { data } = await supabaseAdmin.auth.getUser(auth.slice(7));
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

async function clientIpHash(): Promise<string | null> {
  const req = getRequest();
  const ip =
    req?.headers.get("cf-connecting-ip") ??
    req?.headers.get("x-real-ip") ??
    req?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "";
  if (!ip) return null;
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------
export interface PublicForm {
  form: FormRecord;
  fields: FormField[];
  availability: FormAvailability;
}

export const getPublicForm = createServerFn({ method: "GET" })
  .inputValidator((i: unknown) => z.object({ slug: z.string().min(1).max(80) }).parse(i))
  .handler(async ({ data }): Promise<PublicForm | null> => {
    const { data: row } = await supabaseAdmin
      .from("forms")
      .select(FORM_PUBLIC_COLUMNS)
      .eq("slug", data.slug)
      .neq("status", "draft")
      .maybeSingle();
    if (!row) return null;
    const form = toForm(row);
    const [{ data: fields }, count] = await Promise.all([
      supabaseAdmin
        .from("form_fields")
        .select(FIELD_COLUMNS)
        .eq("form_id", form.id)
        .order("sort_order"),
      countSubmissions(form.id),
    ]);
    return {
      form,
      fields: (fields ?? []).map(toField),
      availability: formAvailability(form, count),
    };
  });

/** Open forms the app's Forms screen should list. */
export const listPublicForms = createServerFn({ method: "GET" }).handler(async () => {
  const { data: rows } = await supabaseAdmin
    .from("forms")
    .select(FORM_PUBLIC_COLUMNS)
    .eq("status", "open")
    .eq("show_in_app", true)
    .order("title");
  const now = new Date();
  const forms = (rows ?? [])
    .map(toForm)
    .filter((f) => formAvailability(f, 0, now).state !== "not_yet_open")
    .filter((f) => formAvailability(f, 0, now).state !== "closed");
  return { forms };
});

const SubmitValue = z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()]);

export const submitForm = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) =>
    z
      .object({
        slug: z.string().min(1).max(80),
        values: z.record(z.string().max(64), SubmitValue),
        // The token from a personal background-check consent link. Absent on
        // every ordinary form submission, and the only thing that ties a
        // public submission back to a check request.
        consentToken: z.string().min(16).max(128).optional(),
      })
      .parse(i),
  )
  .handler(async ({ data }) => {
    const { data: row } = await supabaseAdmin
      .from("forms")
      .select(FORM_ADMIN_COLUMNS)
      .eq("slug", data.slug)
      .neq("status", "draft")
      .maybeSingle();
    if (!row) throw new Error("This form does not exist.");
    const form = toForm(row);
    const userId = await optionalUserId();
    if (form.login_required && !userId) throw new Error("Please sign in to fill out this form.");

    const [{ data: fieldRows }, count, ipHash] = await Promise.all([
      supabaseAdmin
        .from("form_fields")
        .select(FIELD_COLUMNS)
        .eq("form_id", form.id)
        .order("sort_order"),
      countSubmissions(form.id),
      clientIpHash(),
    ]);
    const availability = formAvailability(form, count);
    if (availability.state !== "open") {
      throw new Error(
        availability.state === "full"
          ? "This form is no longer accepting responses."
          : "This form is closed.",
      );
    }

    // Anonymous rate limit (signed-in submitters are accountable by identity).
    if (!userId) {
      const since = new Date(Date.now() - ANON_LIMITS.windowMinutes * 60_000).toISOString();
      if (ipHash) {
        const [{ count: sameForm }, { count: anyForm }] = await Promise.all([
          supabaseAdmin
            .from("form_submissions")
            .select("id", { count: "exact", head: true })
            .eq("ip_hash", ipHash)
            .eq("form_id", form.id)
            .gte("created_at", since),
          supabaseAdmin
            .from("form_submissions")
            .select("id", { count: "exact", head: true })
            .eq("ip_hash", ipHash)
            .gte("created_at", since),
        ]);
        if (anonRateLimitExceeded({ sameForm: sameForm ?? 0, anyForm: anyForm ?? 0 })) {
          throw new Error("Too many submissions. Please try again in a few minutes.");
        }
      }
    }

    const fields = (fieldRows ?? []).map(toField);
    const validated = validateSubmission(fields, data.values);
    if (!validated.ok) {
      throw new Error(Object.values(validated.errors).join("; "));
    }
    const values = validated.values;

    // Optional contact create/update from mapped answers.
    let contactId: string | null = null;
    if (row.create_contact) {
      const patch = contactPatchFromSubmission(fields, values);
      let email = patch.email?.toLowerCase() ?? null;
      if (!email && userId) {
        const { data: prof } = await supabaseAdmin
          .from("profiles")
          .select("email")
          .eq("id", userId)
          .maybeSingle();
        email = prof?.email?.toLowerCase() ?? null;
      }
      if (email) {
        const { data: existing } = await supabaseAdmin
          .from("contacts")
          .select("id")
          .ilike("email", email)
          .limit(1)
          .maybeSingle();
        if (existing) {
          contactId = existing.id;
          const update = {
            ...(patch.first_name ? { first_name: patch.first_name } : {}),
            ...(patch.last_name ? { last_name: patch.last_name } : {}),
            ...(patch.phone ? { phone: patch.phone } : {}),
            ...(patch.address ? { address: patch.address } : {}),
          };
          if (Object.keys(update).length) {
            await supabaseAdmin.from("contacts").update(update).eq("id", existing.id);
          }
        }
      }
      if (!contactId && (patch.first_name || email)) {
        const { data: ins } = await supabaseAdmin
          .from("contacts")
          .insert({
            first_name: patch.first_name || email || "Unknown",
            last_name: patch.last_name ?? null,
            email,
            phone: patch.phone ?? null,
            address: patch.address ?? null,
            contact_type: "visitor",
            source: `form:${form.slug}`,
          })
          .select("id")
          .maybeSingle();
        contactId = ins?.id ?? null;
        if (!contactId && email) {
          // The dedupe trigger may have merged the insert into an existing row.
          const { data: merged } = await supabaseAdmin
            .from("contacts")
            .select("id")
            .ilike("email", email)
            .limit(1)
            .maybeSingle();
          contactId = merged?.id ?? null;
        }
      }
      if (contactId) {
        const customWrites = customFieldValuesFromSubmission(fields, values);
        if (customWrites.length) {
          await supabaseAdmin.from("custom_field_values").upsert(
            customWrites.map((w) => ({ ...w, entity_id: contactId! })),
            { onConflict: "definition_id,entity_id" },
          );
        }
      }
    }

    const { data: sub, error } = await supabaseAdmin
      .from("form_submissions")
      .insert({
        form_id: form.id,
        submitted_by: userId,
        contact_id: contactId,
        payload: values,
        ip_hash: ipHash,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // A background-check consent link carries a token. Attaching it advances
    // that request to "consent signed" and nothing else — the database function
    // cannot touch anything but the matching open request. A token that does
    // not match is ignored silently: the person still submitted a valid form,
    // and telling an anonymous caller which tokens are real would be a way to
    // probe for them.
    if (data.consentToken) {
      await supabaseAdmin
        .rpc("attach_background_check_consent", {
          _token: data.consentToken,
          _submission_id: sub.id,
        })
        .then(
          () => undefined,
          () => undefined,
        );
    }

    // Notify: global recipients for the trigger plus this form's own list.
    let submitter = "Anonymous";
    if (userId) {
      const { data: prof } = await supabaseAdmin
        .from("profiles")
        .select("first_name, last_name, email")
        .eq("id", userId)
        .maybeSingle();
      submitter =
        [prof?.first_name, prof?.last_name].filter(Boolean).join(" ") || prof?.email || "Member";
    }
    void notifyTrigger(
      "form_submission",
      {
        form_title: form.title,
        form_id: form.id,
        submitter,
        answers: fields
          .filter((f) => values[f.key] !== undefined)
          .map((f) => ({ label: f.label, value: formatCustomFieldValue(f.type, values[f.key]) })),
      },
      { emails: row.notify_emails ?? [], staffIds: row.notify_staff_user_ids ?? [] },
    ).catch(() => undefined);

    return {
      ok: true as const,
      submissionId: sub.id,
      confirmation: form.confirmation_message || "Thank you! Your response has been received.",
    };
  });

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------
export const listForms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context.userId);
    const [{ data: rows, error }, { data: subs }] = await Promise.all([
      supabaseAdmin
        .from("forms")
        .select(FORM_ADMIN_COLUMNS)
        .order("updated_at", { ascending: false }),
      supabaseAdmin.from("form_submissions").select("form_id"),
    ]);
    if (error) throw new Error(error.message);
    const counts: Record<string, number> = {};
    for (const s of subs ?? []) counts[s.form_id] = (counts[s.form_id] ?? 0) + 1;
    return {
      forms: (rows ?? []).map((r) => ({
        ...toForm(r),
        create_contact: r.create_contact,
        notify_emails: r.notify_emails,
        notify_staff_user_ids: r.notify_staff_user_ids,
        updated_at: r.updated_at,
        submissionCount: counts[r.id] ?? 0,
      })),
    };
  });

export const getFormAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ formId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: row } = await supabaseAdmin
      .from("forms")
      .select(FORM_ADMIN_COLUMNS)
      .eq("id", data.formId)
      .maybeSingle();
    if (!row) throw new Error("Form not found");
    const [{ data: fields }, count, { data: roles }, { data: cfRows }] = await Promise.all([
      supabaseAdmin
        .from("form_fields")
        .select(FIELD_COLUMNS)
        .eq("form_id", row.id)
        .order("sort_order"),
      countSubmissions(row.id),
      supabaseAdmin.from("user_roles").select("user_id").in("role", ["admin", "leader"]),
      supabaseAdmin
        .from("custom_field_definitions")
        .select(
          "id, entity, key, label, type, options, help_text, required, sort_order, visibility, archived_at",
        )
        .eq("entity", "contact")
        .is("archived_at", null)
        .order("sort_order"),
    ]);
    const staffIds = Array.from(new Set((roles ?? []).map((r) => r.user_id)));
    const { data: staff } = staffIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", staffIds)
      : { data: [] };
    return {
      form: {
        ...toForm(row),
        create_contact: row.create_contact,
        notify_emails: row.notify_emails,
        notify_staff_user_ids: row.notify_staff_user_ids,
      },
      fields: (fields ?? []).map(toField),
      submissionCount: count,
      staff: staff ?? [],
      customFields: (cfRows ?? []).map(toDefinition),
    };
  });

const SaveFormInput = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(120),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,79}$/)
    .optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(["draft", "open", "closed"]).default("draft"),
  opens_at: z.string().datetime({ offset: true }).nullable().optional(),
  closes_at: z.string().datetime({ offset: true }).nullable().optional(),
  submission_limit: z.number().int().positive().nullable().optional(),
  login_required: z.boolean().default(false),
  notify_staff_user_ids: z.array(z.string().uuid()).max(50).default([]),
  notify_emails: z.array(z.string().email().max(320)).max(20).default([]),
  confirmation_message: z.string().trim().max(2000).nullable().optional(),
  create_contact: z.boolean().default(false),
  show_in_app: z.boolean().default(true),
});

export const saveForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SaveFormInput.parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    if (data.opens_at && data.closes_at && new Date(data.closes_at) <= new Date(data.opens_at)) {
      throw new Error("The close date must be after the open date");
    }
    const payload = {
      title: data.title,
      description: data.description ?? null,
      status: data.status,
      opens_at: data.opens_at ?? null,
      closes_at: data.closes_at ?? null,
      submission_limit: data.submission_limit ?? null,
      login_required: data.login_required,
      notify_staff_user_ids: data.notify_staff_user_ids,
      notify_emails: data.notify_emails.map((e) => e.toLowerCase()),
      confirmation_message: data.confirmation_message ?? null,
      create_contact: data.create_contact,
      show_in_app: data.show_in_app,
    };
    if (data.id) {
      const { data: row, error } = await supabaseAdmin
        .from("forms")
        .update({ ...payload, ...(data.slug ? { slug: data.slug } : {}) })
        .eq("id", data.id)
        .select(FORM_ADMIN_COLUMNS)
        .single();
      if (error)
        throw new Error(
          error.code === "23505" ? "That URL slug is already used by another form" : error.message,
        );
      return { form: toForm(row) };
    }
    const base = data.slug ?? slugifyForm(data.title);
    const { data: taken } = await supabaseAdmin
      .from("forms")
      .select("slug")
      .like("slug", `${base}%`);
    const slugs = new Set((taken ?? []).map((t) => t.slug));
    let slug = base;
    for (let n = 2; slugs.has(slug); n++) slug = `${base.slice(0, 76)}-${n}`;
    const { data: row, error } = await supabaseAdmin
      .from("forms")
      .insert({ ...payload, slug, created_by: context.userId })
      .select(FORM_ADMIN_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return { form: toForm(row) };
  });

export const deleteForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ formId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin.from("forms").delete().eq("id", data.formId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const SaveFieldInput = z.object({
  id: z.string().uuid().optional(),
  form_id: z.string().uuid(),
  label: z.string().trim().min(1).max(120),
  type: z.enum(CUSTOM_FIELD_TYPES),
  options: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
  help_text: z.string().trim().max(500).nullable().optional(),
  placeholder: z.string().trim().max(120).nullable().optional(),
  required: z.boolean().default(false),
  map_to: z
    .string()
    .regex(/^(contact\.(first_name|last_name|email|phone|address)|custom:[0-9a-f-]{36})$/)
    .nullable()
    .optional(),
});

export const saveFormField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SaveFieldInput.parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    if (needsOptions(data.type) && data.options.length === 0)
      throw new Error("Choice fields need at least one option");
    const payload = {
      label: data.label,
      type: data.type,
      options: needsOptions(data.type) ? data.options : [],
      help_text: data.help_text ?? null,
      placeholder: data.placeholder ?? null,
      required: data.required,
      map_to: data.map_to ?? null,
    };
    if (data.id) {
      const { data: row, error } = await supabaseAdmin
        .from("form_fields")
        .update(payload)
        .eq("id", data.id)
        .eq("form_id", data.form_id)
        .select(FIELD_COLUMNS)
        .single();
      if (error) throw new Error(error.message);
      return { field: toField(row) };
    }
    const { data: siblings } = await supabaseAdmin
      .from("form_fields")
      .select("key, sort_order")
      .eq("form_id", data.form_id);
    const key = uniqueFieldKey(
      keyFromLabel(data.label),
      (siblings ?? []).map((s) => s.key),
    );
    const sort_order = (siblings ?? []).reduce((m, s) => Math.max(m, s.sort_order), -1) + 1;
    const { data: row, error } = await supabaseAdmin
      .from("form_fields")
      .insert({ ...payload, form_id: data.form_id, key, sort_order })
      .select(FIELD_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return { field: toField(row) };
  });

export const deleteFormField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin.from("form_fields").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const reorderFormFields = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ form_id: z.string().uuid(), ids: z.array(z.string().uuid()).max(200) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    await Promise.all(
      data.ids.map((id, i) =>
        supabaseAdmin
          .from("form_fields")
          .update({ sort_order: i })
          .eq("id", id)
          .eq("form_id", data.form_id),
      ),
    );
    return { ok: true as const };
  });

export interface SubmissionRow {
  id: string;
  submitted_by: string | null;
  submitter_name: string | null;
  contact_id: string | null;
  payload: Record<string, string | number | boolean | string[]>;
  created_at: string;
}

export const listSubmissions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ formId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: rows, error } = await supabaseAdmin
      .from("form_submissions")
      .select("id, submitted_by, contact_id, payload, created_at")
      .eq("form_id", data.formId)
      .order("created_at", { ascending: false })
      .limit(2000);
    if (error) throw new Error(error.message);
    const ids = Array.from(
      new Set((rows ?? []).map((r) => r.submitted_by).filter((x): x is string => Boolean(x))),
    );
    const { data: profs } = ids.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", ids)
      : { data: [] };
    const names = new Map(
      (profs ?? []).map((p) => [
        p.id,
        [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || "",
      ]),
    );
    const submissions: SubmissionRow[] = (rows ?? []).map((r) => ({
      id: r.id,
      submitted_by: r.submitted_by,
      submitter_name: r.submitted_by ? (names.get(r.submitted_by) ?? null) : null,
      contact_id: r.contact_id,
      payload: (r.payload ?? {}) as SubmissionRow["payload"],
      created_at: r.created_at,
    }));
    return { submissions };
  });

export const deleteSubmission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin.from("form_submissions").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
