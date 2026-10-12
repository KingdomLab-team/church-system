// Client-side impersonation helpers. Stash the superadmin's session, swap to
// the target's session via a magic-link token, and restore on exit.
import { supabase } from "@/integrations/supabase/client";
import { startImpersonation, endImpersonation } from "@/utils/impersonation.functions";

const ORIGIN_KEY = "impersonation_origin";

export interface ImpersonationOrigin {
  access_token: string;
  refresh_token: string;
  user_id: string;
  log_id: string | null;
  target_name: string;
  target_email: string;
  started_at: string;
}

export function getImpersonationOrigin(): ImpersonationOrigin | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ORIGIN_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ImpersonationOrigin;
  } catch {
    return null;
  }
}

export function isImpersonating(): boolean {
  return getImpersonationOrigin() !== null;
}

export async function beginImpersonation(targetUserId: string) {
  if (isImpersonating()) {
    throw new Error("Already impersonating. Exit current session first.");
  }
  const { data: sess } = await supabase.auth.getSession();
  const session = sess.session;
  if (!session) throw new Error("Not signed in.");

  const result = await startImpersonation({ data: { targetUserId } });

  const origin: ImpersonationOrigin = {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    user_id: session.user.id,
    log_id: result.logId,
    target_name: result.target.name,
    target_email: result.target.email,
    started_at: new Date().toISOString(),
  };
  window.localStorage.setItem(ORIGIN_KEY, JSON.stringify(origin));

  const { error } = await supabase.auth.verifyOtp({
    token_hash: result.tokenHash,
    type: "magiclink",
  });
  if (error) {
    window.localStorage.removeItem(ORIGIN_KEY);
    throw error;
  }

  // Hard reload so all loaders/queries refetch as the target user.
  window.location.href = "/app";
}

export async function exitImpersonation() {
  const origin = getImpersonationOrigin();
  if (!origin) {
    window.location.href = "/admin";
    return;
  }

  // Restore the superadmin's session
  const { error } = await supabase.auth.setSession({
    access_token: origin.access_token,
    refresh_token: origin.refresh_token,
  });

  // Audit close (fire and forget; do not block on failure)
  void endImpersonation({ data: { logId: origin.log_id } }).catch(() => {});

  window.localStorage.removeItem(ORIGIN_KEY);

  if (error) {
    // If session restore failed (e.g. token expired), force re-login
    await supabase.auth.signOut();
    window.location.href = "/login";
    return;
  }

  window.location.href = "/admin";
}
