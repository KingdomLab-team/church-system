import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { _generateSermonNotesInternal, assertStaff } from "./sermon-notes.server";

export const generateSermonNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const x = (d ?? {}) as { sermonId?: string; transcriptOverride?: string };
    if (!x.sermonId || typeof x.sermonId !== "string") throw new Error("sermonId required");
    return { sermonId: x.sermonId, transcriptOverride: x.transcriptOverride || "" };
  })
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    return _generateSermonNotesInternal(data.sermonId, data.transcriptOverride);
  });

export const generateNotesForRecent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const x = (d ?? {}) as { count?: number };
    return { count: Math.min(Math.max(x.count ?? 5, 1), 20) };
  })
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: sermons } = await supabaseAdmin
      .from("sermons")
      .select("id, title, youtube_video_id, sermon_notes(generation_status)")
      .order("preached_on", { ascending: false, nullsFirst: false })
      .limit(data.count);

    let attempted = 0;
    let succeeded = 0;
    const errors: string[] = [];
    for (const s of sermons ?? []) {
      const status = (s.sermon_notes as { generation_status?: string }[] | null)?.[0]
        ?.generation_status;
      if (status === "ready") continue;
      attempted++;
      const result = await _generateSermonNotesInternal(s.id);
      if ("ok" in result) succeeded++;
      else errors.push(`${s.title || s.id}: ${result.error}`);
    }
    return { attempted, succeeded, errors };
  });

export const updateSermonNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const x = (d ?? {}) as { sermonId?: string; notes_markdown?: string; is_hidden?: boolean };
    if (!x.sermonId) throw new Error("sermonId required");
    return {
      sermonId: x.sermonId,
      notes_markdown: typeof x.notes_markdown === "string" ? x.notes_markdown : undefined,
      is_hidden: typeof x.is_hidden === "boolean" ? x.is_hidden : undefined,
    };
  })
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const patch: { notes_markdown?: string; manually_edited?: boolean; is_hidden?: boolean } = {};
    if (data.notes_markdown !== undefined) {
      patch.notes_markdown = data.notes_markdown;
      patch.manually_edited = true;
    }
    if (data.is_hidden !== undefined) patch.is_hidden = data.is_hidden;
    const { error } = await supabaseAdmin
      .from("sermon_notes")
      .update(patch)
      .eq("sermon_id", data.sermonId);
    if (error) return { error: error.message };
    return { ok: true };
  });

export const deleteSermonNotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const x = (d ?? {}) as { sermonId?: string };
    if (!x.sermonId) throw new Error("sermonId required");
    return { sermonId: x.sermonId };
  })
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin
      .from("sermon_notes")
      .delete()
      .eq("sermon_id", data.sermonId);
    if (error) return { error: error.message };
    return { ok: true };
  });
