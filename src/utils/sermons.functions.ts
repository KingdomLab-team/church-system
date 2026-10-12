import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { resolveChannelId } from "./youtube.functions";

function normalizeTitle(t: string): string {
  return (t || "").replace(/\bHUMC\b/g, "HMC");
}

async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const staff = (data ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "leader",
  );
  if (!staff) throw new Error("Forbidden");
}

// Parse all entries from YouTube channel RSS and upsert into sermons table.
// Auto-synced rows do NOT overwrite manual edits (manually_edited=true).
export const syncSermonsFromYouTube = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const d = (data ?? {}) as { channelId?: string };
    return { channelId: d.channelId || "" };
  })
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    let channelId = data.channelId;

    if (!channelId) {
      const { data: setting } = await supabaseAdmin
        .from("app_settings")
        .select("value")
        .eq("key", "youtube.channel_id")
        .maybeSingle();
      channelId = (setting?.value as string) || "";
    }
    if (!channelId) return { added: 0, updated: 0, error: "No YouTube channel ID configured." };

    const resolved = await resolveChannelId(channelId);
    if (!resolved) {
      return {
        added: 0,
        updated: 0,
        error: `Could not resolve YouTube channel from "${channelId}". Enter the UC… channel ID or a valid @handle.`,
      };
    }

    let xml = "";
    try {
      const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${resolved}`, {
        headers: { "user-agent": "Mozilla/5.0" },
      });
      if (!res.ok) return { added: 0, updated: 0, error: `YouTube feed error: ${res.status}` };
      xml = await res.text();
    } catch (e) {
      return { added: 0, updated: 0, error: "Failed to fetch YouTube feed." };
    }

    type Entry = { id: string; title: string; published: string };
    const entries: Entry[] = [];
    const blocks = xml.split("<entry>").slice(1);
    for (const b of blocks) {
      const idMatch = b.match(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/);
      const titleMatch = b.match(/<title>([^<]+)<\/title>/);
      const pubMatch = b.match(/<published>([^<]+)<\/published>/);
      if (idMatch) {
        entries.push({
          id: idMatch[1],
          title: titleMatch?.[1] ?? "",
          published: pubMatch?.[1] ?? new Date().toISOString(),
        });
      }
    }

    if (entries.length === 0) return { added: 0, updated: 0, error: "No videos found in feed." };

    const ids = entries.map((e) => e.id);
    const { data: existing } = await supabaseAdmin
      .from("sermons")
      .select("youtube_video_id,manually_edited")
      .in("youtube_video_id", ids);
    const existingMap = new Map((existing ?? []).map((r) => [r.youtube_video_id, r]));

    let added = 0;
    let updated = 0;
    const newSermonIds: string[] = [];
    for (const e of entries) {
      const ex = existingMap.get(e.id);
      const cleanTitle = normalizeTitle(e.title);
      if (!ex) {
        const { data: ins, error } = await supabaseAdmin
          .from("sermons")
          .insert({
            youtube_video_id: e.id,
            title: cleanTitle,
            preached_on: e.published.slice(0, 10),
            auto_synced: true,
          })
          .select("id")
          .single();
        if (!error) {
          added++;
          if (ins?.id) newSermonIds.push(ins.id);
        }
      } else if (!ex.manually_edited) {
        const { error } = await supabaseAdmin
          .from("sermons")
          .update({ title: cleanTitle, preached_on: e.published.slice(0, 10) })
          .eq("youtube_video_id", e.id);
        if (!error) updated++;
      }
    }

    // Queue note generation for newly added sermons (fire-and-forget; admin can also trigger manually)
    if (newSermonIds.length > 0) {
      try {
        const mod = await import("./sermon-notes.server");
        await Promise.allSettled(newSermonIds.map((id) => mod._generateSermonNotesInternal(id)));
      } catch (e) {
        console.error("Auto-generate sermon notes failed:", e);
      }
    }

    return { added, updated, error: null as string | null };
  });
