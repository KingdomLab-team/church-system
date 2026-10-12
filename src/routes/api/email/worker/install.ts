import { createFileRoute } from "@tanstack/react-router";
import { installEmailWorkerCron } from "@/utils/email-worker.server";

// POST /api/email/worker/install: schedule the pg_cron job that drains the
// email queues, using this deploy's own address and service-role key.
//
// Exists for the setup runbook: an assistant with the service-role key can
// finish ONBOARDING step 5c with one curl instead of writing SQL. Same
// authorization as the worker route it schedules (Bearer = service-role key).
// Optional JSON body { "site_url": "https://..." } overrides PUBLIC_SITE_URL,
// for example right after a domain change and before the redeploy.
export const Route = createFileRoute("/api/email/worker/install")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
        const auth = request.headers.get("Authorization") ?? "";
        if (!serviceKey || !auth.startsWith("Bearer ")) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        if (auth.slice("Bearer ".length).trim() !== serviceKey) {
          return Response.json({ error: "Forbidden" }, { status: 403 });
        }

        let siteUrl: string | null = null;
        try {
          const body = await request.json();
          if (body && typeof body.site_url === "string") siteUrl = body.site_url;
        } catch {
          /* no body is fine */
        }

        const result = await installEmailWorkerCron(siteUrl);
        return Response.json(result, { status: result.ok ? 200 : 422 });
      },
    },
  },
  component: () => null,
});
