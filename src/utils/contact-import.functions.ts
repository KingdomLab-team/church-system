import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { SITE_URL } from "@/lib/seo";
import { coerceCustomFieldValue, toDefinition, type CustomFieldValue } from "@/lib/custom-fields";

const FieldEnum = z.enum([
  "first_name",
  "last_name",
  "email",
  "phone",
  "address",
  "notes",
  "source",
  "member_flag",
  "newsletter_flag",
]);

const TRUTHY = new Set(["TRUE", "T", "YES", "Y", "1", "X"]);
const isTruthy = (v: string) => TRUTHY.has(v.trim().toUpperCase());

const TargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("field"), field: FieldEnum }),
  z.object({ kind: z.literal("custom"), label: z.string().trim().min(1).max(60) }),
  z.object({ kind: z.literal("custom_field"), definition_id: z.string().uuid() }),
  z.object({ kind: z.literal("skip") }),
]);

const InputSchema = z.object({
  rows: z.array(z.record(z.string(), z.string())).max(5000),
  mapping: z.record(z.string(), TargetSchema),
  tagNames: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
});

type Mapping = z.infer<typeof InputSchema>["mapping"];

// The church's canonical domain (baked into church.config at provision time) —
// invite emails must link to the church's site, not the Supabase project.
function buildBaseUrl() {
  return SITE_URL;
}

export const importContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => InputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: roleRows } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const isAdmin = (roleRows ?? []).some((r: { role: string }) => r.role === "admin");
    if (!isAdmin) throw new Error("Only admins can import contacts");

    // Upsert tags
    const tagIds: string[] = [];
    for (const name of data.tagNames) {
      const lower = name.toLowerCase();
      const { data: existing } = await supabaseAdmin
        .from("tags")
        .select("id")
        .ilike("name", lower)
        .maybeSingle();
      if (existing?.id) {
        tagIds.push(existing.id);
        continue;
      }
      const { data: created } = await supabaseAdmin
        .from("tags")
        .insert({ name })
        .select("id")
        .single();
      if (created?.id) tagIds.push(created.id);
    }

    let created = 0;
    let updated = 0;
    let invited = 0;
    let skipped = 0;
    const errors: Array<{ row: number; message: string }> = [];
    const redirectTo = `${buildBaseUrl()}/app`;

    const mapping: Mapping = data.mapping;

    // Custom-field targets: load the definitions once, validate per row.
    const customFieldIds = Object.values(mapping).flatMap((t) =>
      t.kind === "custom_field" ? [t.definition_id] : [],
    );
    const { data: defRows } = customFieldIds.length
      ? await supabaseAdmin
          .from("custom_field_definitions")
          .select(
            "id, entity, key, label, type, options, help_text, required, sort_order, visibility, archived_at",
          )
          .in("id", customFieldIds)
          .eq("entity", "contact")
          .is("archived_at", null)
      : { data: [] };
    const customDefs = new Map((defRows ?? []).map((r) => [r.id, toDefinition(r)]));
    const memberCol = Object.entries(mapping).find(
      ([, t]) => t.kind === "field" && t.field === "member_flag",
    )?.[0];
    const newsletterCol = Object.entries(mapping).find(
      ([, t]) => t.kind === "field" && t.field === "newsletter_flag",
    )?.[0];

    for (let i = 0; i < data.rows.length; i++) {
      const row = data.rows[i];
      try {
        const payload: Record<string, string | null> = {
          first_name: "",
          last_name: null,
          email: null,
          phone: null,
          address: null,
          notes: null,
          source: "csv_import",
        };
        const customLines: string[] = [];
        const customValues: { definition_id: string; value: CustomFieldValue }[] = [];

        for (const [col, target] of Object.entries(mapping)) {
          const raw = (row[col] ?? "").trim();
          if (!raw || target.kind === "skip") continue;
          if (target.kind === "custom_field") {
            const def = customDefs.get(target.definition_id);
            if (!def) throw new Error(`Column "${col}": that custom field no longer exists`);
            const res = coerceCustomFieldValue(def, raw);
            if (!res.ok) throw new Error(`Column "${col}": ${res.error}`);
            if (res.value !== null) customValues.push({ definition_id: def.id, value: res.value });
            continue;
          }
          if (target.kind === "field") {
            if (target.field === "member_flag" || target.field === "newsletter_flag") continue;
            if (target.field === "notes") {
              payload.notes = (payload.notes ? payload.notes + "\n" : "") + raw;
            } else {
              payload[target.field] = raw;
            }
          } else if (target.kind === "custom") {
            customLines.push(`${target.label}: ${raw}`);
          }
        }
        if (customLines.length) {
          payload.notes = (payload.notes ? payload.notes + "\n" : "") + customLines.join("\n");
        }

        if (!payload.first_name && !payload.email) {
          skipped++;
          continue;
        }
        if (!payload.first_name) payload.first_name = payload.email ?? "Unknown";

        const isMember = memberCol && (row[memberCol] ?? "").trim().toUpperCase() === "MEMBER";
        const contactType: "member" | "visitor" = isMember ? "member" : "visitor";
        const newsletterOptIn = newsletterCol ? isTruthy(row[newsletterCol] ?? "") : false;

        // Dedupe by email
        let contactId: string | null = null;
        let didUpdate = false;
        if (payload.email) {
          const { data: existing } = await supabaseAdmin
            .from("contacts")
            .select("id")
            .ilike("email", payload.email)
            .maybeSingle();
          if (existing?.id) {
            contactId = existing.id;
            didUpdate = true;
            const updatePayload = {
              first_name: payload.first_name,
              last_name: payload.last_name,
              phone: payload.phone,
              address: payload.address,
              notes: payload.notes,
              contact_type: contactType,
              ...(newsletterCol ? { newsletter_opt_in: newsletterOptIn } : {}),
            };
            await supabaseAdmin.from("contacts").update(updatePayload).eq("id", existing.id);
          }
        }

        if (!contactId) {
          const { data: ins, error: insErr } = await supabaseAdmin
            .from("contacts")
            .insert({
              first_name: payload.first_name,
              last_name: payload.last_name,
              email: payload.email,
              phone: payload.phone,
              address: payload.address,
              notes: payload.notes,
              source: payload.source,
              contact_type: contactType,
              newsletter_opt_in: newsletterOptIn,
              created_by: userId,
            })
            .select("id")
            .single();
          if (insErr || !ins) throw new Error(insErr?.message ?? "Insert failed");
          contactId = ins.id;
          created++;
        } else if (didUpdate) {
          updated++;
        }

        // Custom field values (upsert so re-imports update rather than duplicate)
        if (customValues.length && contactId) {
          const { error: cfErr } = await supabaseAdmin.from("custom_field_values").upsert(
            customValues.map((v) => ({ ...v, entity_id: contactId!, updated_by: userId })),
            { onConflict: "definition_id,entity_id" },
          );
          if (cfErr) throw new Error(`Custom fields: ${cfErr.message}`);
        }

        // Tags
        if (tagIds.length && contactId) {
          await supabaseAdmin.from("contact_tags").upsert(
            tagIds.map((tag_id) => ({ contact_id: contactId!, tag_id })),
            { onConflict: "contact_id,tag_id" },
          );
        }

        // Member invite
        if (isMember && payload.email) {
          const { error: inviteErr } = await supabaseAdmin.auth.admin.inviteUserByEmail(
            payload.email,
            {
              data: {
                first_name: payload.first_name,
                last_name: payload.last_name ?? "",
                affiliation: "member",
              },
              redirectTo,
            },
          );
          if (inviteErr) {
            // Fallback: send magic link if user already exists
            const msg = inviteErr.message?.toLowerCase() ?? "";
            if (msg.includes("already") || msg.includes("registered")) {
              await supabaseAdmin.auth.signInWithOtp({
                email: payload.email,
                options: { emailRedirectTo: redirectTo },
              });
              invited++;
            } else {
              errors.push({ row: i + 1, message: `Invite: ${inviteErr.message}` });
            }
          } else {
            invited++;
            // Promote to confirmed member affiliation
            const { data: u } = await supabaseAdmin
              .from("profiles")
              .select("id")
              .eq("email", payload.email)
              .maybeSingle();
            if (u?.id) {
              await supabaseAdmin.from("profiles").update({ affiliation: "member" }).eq("id", u.id);
            }
          }
        }
      } catch (e) {
        errors.push({ row: i + 1, message: e instanceof Error ? e.message : String(e) });
      }
    }

    return { created, updated, invited, skipped, errors };
  });
