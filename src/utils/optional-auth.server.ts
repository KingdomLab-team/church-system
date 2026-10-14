import { getRequest } from "@tanstack/react-start/server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * The caller's user id when they are signed in, or null for a guest.
 *
 * For entrypoints that serve both guests and members (public event
 * registration, public forms), where `requireSupabaseAuth` cannot be used
 * because it refuses guests outright. The browser attaches the session token to
 * every server-function call (`serverfn-auth.ts`), so a signed-in caller always
 * arrives with one.
 *
 * The token is verified with Supabase, never decoded and trusted. A suspended or
 * archived account counts as a guest, matching `requireSupabaseAuth` (SEC-06):
 * it keeps whatever a guest may do and loses everything membership grants. Any
 * failure is treated the same way, because it can only make the caller less
 * privileged.
 */
export async function optionalAuthUserId(): Promise<string | null> {
  try {
    const auth = getRequest()?.headers.get("authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return null;
    const token = auth.slice(7);
    if (!token) return null;

    const { data, error } = await supabaseAdmin.auth.getUser(token);
    const userId = data.user?.id;
    if (error || !userId) return null;

    const { data: account, error: accountError } = await supabaseAdmin
      .from("profiles")
      .select("is_suspended, archived_at")
      .eq("id", userId)
      .maybeSingle();
    if (accountError || account?.is_suspended || account?.archived_at) return null;
    return userId;
  } catch {
    return null;
  }
}
