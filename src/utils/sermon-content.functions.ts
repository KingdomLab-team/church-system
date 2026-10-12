import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff } from "@/utils/sermon-notes.server";
import { _generateSermonContentInternal } from "@/utils/sermon-content.server";

export const generateSermonContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const x = (d ?? {}) as { sermonId?: string };
    if (!x.sermonId || typeof x.sermonId !== "string") throw new Error("sermonId required");
    return { sermonId: x.sermonId };
  })
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    return _generateSermonContentInternal(data.sermonId);
  });

/** Recent sermons joined with their content-pack status, for the Sermon Content UI. */
export const listSermonContent = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertStaff(context.userId);
    const { data } = await (supabaseAdmin as any)
      .from("sermons")
      .select(
        "id, title, preached_on, youtube_video_id, sermon_content(generation_status, blog_markdown, social_posts, discussion_guide_markdown, error_message, generated_at, model_used)",
      )
      .order("preached_on", { ascending: false, nullsFirst: false })
      .limit(50);
    const sermons = (data ?? []).map((s: any) => ({
      id: s.id,
      title: s.title,
      preached_on: s.preached_on,
      content: Array.isArray(s.sermon_content)
        ? (s.sermon_content[0] ?? null)
        : (s.sermon_content ?? null),
    }));
    return { sermons };
  });
