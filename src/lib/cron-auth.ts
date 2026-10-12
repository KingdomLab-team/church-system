// Who is allowed to run the scheduler worker.
//
// Pure so the whole matrix can be unit-tested: getting this wrong either leaves
// the endpoint open to the world or leaves a church's reminders silently
// unsent, and both are the kind of failure nobody would be around to diagnose.

export interface CronAuthInput {
  /** The token from an `Authorization: Bearer …` header, or "" when absent. */
  bearer: string;
  /** Did the request carry Vercel's `x-vercel-cron` header? */
  hasVercelCronHeader: boolean;
  /** process.env.SUPABASE_SERVICE_ROLE_KEY */
  serviceKey: string;
  /** process.env.CRON_SECRET */
  cronSecret: string;
  /** Is this a production build? `x-vercel-cron` alone is never enough there. */
  isProduction: boolean;
}

export type CronAuthResult =
  | { ok: true; via: "service-role" | "cron-secret" | "vercel-header" }
  | { ok: false };

/**
 * Accepted callers, in order:
 *
 *   service-role   the self-hosted cron path, and anything holding the
 *                  service-role key. Kept working forever: a church that leaves
 *                  Vercel has nothing else.
 *   cron-secret    Vercel's convention — `Authorization: Bearer $CRON_SECRET`.
 *                  This is the recommended setup and what .env.example describes.
 *   vercel-header  Development only. `x-vercel-cron` is an ordinary request
 *                  header: on Vercel the platform strips it from inbound public
 *                  traffic, but nothing about this codebase guarantees it runs
 *                  behind Vercel. A self-hosted clone — which is the whole point
 *                  of shipping this openly — would be handing the scheduler to
 *                  anyone who sends one header. So outside development it is
 *                  never sufficient on its own, and the endpoint fails closed
 *                  until CRON_SECRET (or the service-role key) is set.
 *
 * The cost of failing closed is that a fresh production deploy with no
 * CRON_SECRET runs no scheduled jobs. That is the intended trade: silent
 * inaction is recoverable and Diagnostics reports it, whereas a world-callable
 * scheduler is not.
 */
export function authorizeCronRequest(input: CronAuthInput): CronAuthResult {
  const bearer = input.bearer.trim();
  const serviceKey = input.serviceKey.trim();
  const cronSecret = input.cronSecret.trim();

  if (serviceKey && bearer === serviceKey) return { ok: true, via: "service-role" };
  if (cronSecret && bearer === cronSecret) return { ok: true, via: "cron-secret" };
  if (!input.isProduction && !cronSecret && input.hasVercelCronHeader) {
    return { ok: true, via: "vercel-header" };
  }
  return { ok: false };
}

/** The token out of an `Authorization` header value, or "" when it is not a bearer. */
export function bearerToken(headerValue: string | null): string {
  const v = headerValue ?? "";
  return v.startsWith("Bearer ") ? v.slice(7).trim() : "";
}
