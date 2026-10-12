import { getRequest } from "@tanstack/react-start/server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Schedules the pg_cron job that drains the email queues, from inside the app.
//
// The job needs two things only the deploy knows: its own public address and
// the service-role key the worker route checks. Both are already in the
// server's environment, so nobody has to paste SQL. Called after the owner
// claims the install (src/routes/onboarding.tsx), from the Diagnostics "Set up
// now" button, and by the agent runbook through POST /api/email/worker/install.

export interface EmailWorkerInstallResult {
  ok: boolean;
  /** Plain-language reason when ok is false. Never carries a credential. */
  reason?: string;
  url?: string;
  schedule?: string;
}

const WORKER_PATH = "/api/email/queue/process";

/**
 * The address the job should post to. PUBLIC_SITE_URL wins; otherwise the
 * origin of the request that asked (so a church that skipped that variable
 * still gets a working worker on its .vercel.app address).
 */
export function resolveWorkerOrigin(explicit?: string | null): string | null {
  const candidates = [explicit, process.env.PUBLIC_SITE_URL];
  const req = getRequest();
  if (req) {
    const proto = req.headers.get("x-forwarded-proto") ?? "https";
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (host) candidates.push(`${proto}://${host}`);
    try {
      candidates.push(new URL(req.url).origin);
    } catch {
      /* relative URL in some runtimes; the header path above covers it */
    }
  }
  for (const c of candidates) {
    const v = (c ?? "").trim().replace(/\/$/, "");
    if (/^https:\/\/[^/\s]+$/.test(v)) return v;
  }
  return null;
}

export async function installEmailWorkerCron(
  explicitOrigin?: string | null,
): Promise<EmailWorkerInstallResult> {
  const origin = resolveWorkerOrigin(explicitOrigin);
  if (!origin) {
    return {
      ok: false,
      reason:
        "This site's public https address is not known. Set PUBLIC_SITE_URL in the hosting environment and redeploy, then try again.",
    };
  }
  const token = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!token) {
    return { ok: false, reason: "SUPABASE_SERVICE_ROLE_KEY is not set on the server." };
  }

  const { data, error } = await supabaseAdmin.rpc("ensure_email_worker_cron", {
    worker_url: `${origin}${WORKER_PATH}`,
    worker_token: token,
  });
  if (error) {
    // Older databases have not applied the migration yet; say so instead of
    // surfacing a PostgREST "function not found".
    const missing = /ensure_email_worker_cron/.test(error.message);
    return {
      ok: false,
      reason: missing
        ? "The database is behind this build (run `supabase db push`), so the worker could not be scheduled from here."
        : error.message,
    };
  }
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    ok: r.ok === true,
    reason: typeof r.reason === "string" ? r.reason : undefined,
    url: typeof r.url === "string" ? r.url : undefined,
    schedule: typeof r.schedule === "string" ? r.schedule : undefined,
  };
}
