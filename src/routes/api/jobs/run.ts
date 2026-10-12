import { createFileRoute } from "@tanstack/react-router";
import { authorizeCronRequest, bearerToken } from "@/lib/cron-auth";
import { runDueJobs } from "@/utils/scheduler.server";

/**
 * Scheduler worker endpoint.
 *
 * Two ways in, because a church may or may not stay on Vercel:
 *
 *   1. Vercel Cron (the default — see vercel.json). Vercel sends a GET with
 *      `Authorization: Bearer $CRON_SECRET`, so CRON_SECRET must be set in the
 *      project's environment variables before scheduled jobs will run. The bare
 *      `x-vercel-cron` header is accepted in development only: it is an
 *      ordinary request header, and a self-hosted clone that trusted it would
 *      be letting anyone run the scheduler. Admin → Settings → Diagnostics
 *      reports a missing CRON_SECRET.
 *   2. Any other cron, for a church that self-hosts off Vercel:
 *        POST /api/jobs/run
 *        Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>
 *      This is also what the admin "Run now" button ends up calling through a
 *      server function, so it must keep working.
 *
 * Everything else is rejected. Safe to call concurrently: claiming is atomic in
 * the database.
 */

function authorize(request: Request): boolean {
  return authorizeCronRequest({
    bearer: bearerToken(request.headers.get("authorization")),
    hasVercelCronHeader: request.headers.get("x-vercel-cron") != null,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    cronSecret: process.env.CRON_SECRET ?? "",
    isProduction: process.env.NODE_ENV === "production",
  }).ok;
}

function batchLimit(request: Request): number {
  try {
    const n = Number(new URL(request.url).searchParams.get("limit"));
    if (Number.isInteger(n) && n > 0) return Math.min(n, 100);
  } catch {
    // keep default
  }
  return 20;
}

async function handle(request: Request): Promise<Response> {
  if (!authorize(request)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    // Every caller that reaches this route is an automatic one — the admin
    // "Run now" button goes through a server function instead — so this is
    // what moves the cron heartbeat the Scheduler panel watches.
    const summary = await runDueJobs({
      limit: batchLimit(request),
      worker: `cron-${Date.now().toString(36)}`,
      fromCron: true,
    });
    return Response.json({ ok: true, ...summary });
  } catch (e) {
    console.error("scheduler run failed", e);
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message : "Scheduler run failed" },
      { status: 500 },
    );
  }
}

export const Route = createFileRoute("/api/jobs/run")({
  server: {
    handlers: {
      // Vercel Cron only ever issues GET requests.
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
  component: () => null,
});
