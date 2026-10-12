import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { LAST_CRON_KEY, LAST_RUN_KEY, runDueJobs } from "./scheduler.server";
import { sortJobsForPanel, type ScheduledJob } from "@/lib/scheduler";

async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r) => r.role === "admin")) throw new Error("Forbidden");
}

const COLUMNS =
  "id, kind, run_at, payload, status, attempts, max_attempts, last_error, last_result, locked_at, locked_by, dedupe_key, completed_at, created_at, updated_at";

/** Upcoming + recently finished jobs and when a worker last ran. */
export const listScheduledJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const [{ data: upcoming }, { data: recent }, { data: stamps }] = await Promise.all([
      supabaseAdmin
        .from("scheduled_jobs")
        .select(COLUMNS)
        .in("status", ["pending", "running"])
        .order("run_at")
        .limit(50),
      supabaseAdmin
        .from("scheduled_jobs")
        .select(COLUMNS)
        .in("status", ["succeeded", "failed", "dead"])
        .order("updated_at", { ascending: false })
        .limit(30),
      supabaseAdmin
        .from("app_settings")
        .select("key, value")
        .in("key", [LAST_RUN_KEY, LAST_CRON_KEY]),
    ]);
    const stamp = (key: string) =>
      (stamps ?? []).find((r: { key: string }) => r.key === key)?.value ?? null;
    const jobs = sortJobsForPanel([
      ...(upcoming ?? []),
      ...(recent ?? []),
    ] as unknown as ScheduledJob[]);
    // lastCronAt is the AUTOMATIC heartbeat; lastRunAt also moves when an admin
    // presses Run now. The panel shows both so a dead cron cannot hide.
    return { jobs, lastRunAt: stamp(LAST_RUN_KEY), lastCronAt: stamp(LAST_CRON_KEY) };
  });

/** Put a failed/dead job back in the queue to run now. */
export const retryScheduledJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { error } = await supabaseAdmin
      .from("scheduled_jobs")
      .update({
        status: "pending",
        run_at: new Date().toISOString(),
        attempts: 0,
        last_error: null,
        locked_at: null,
      })
      .eq("id", data.id)
      .in("status", ["failed", "dead", "succeeded", "pending"]);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Run the worker from the admin panel (for churches without a cron, or to test). */
export const runSchedulerNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    return runDueJobs({ limit: 20, worker: `admin-${context.userId.slice(0, 8)}` });
  });
