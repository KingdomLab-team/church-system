import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  cronHealth,
  JOB_KIND_LABELS,
  schedulerIsHealthy,
  type ScheduledJob,
} from "@/lib/scheduler";
import { listScheduledJobs, retryScheduledJob, runSchedulerNow } from "@/utils/scheduler.functions";

function statusBadge(s: ScheduledJob["status"]) {
  const cls =
    s === "succeeded"
      ? "bg-primary/10 text-primary"
      : s === "pending"
        ? "bg-muted text-muted-foreground"
        : s === "running"
          ? "bg-gold/15 text-gold"
          : "bg-destructive/10 text-destructive";
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${cls}`}>
      {s}
    </span>
  );
}

/**
 * Settings → Scheduler: is the cron running, what is queued, what failed,
 * and a way to retry or run everything now. Silent scheduler failures are
 * how churches lose trust, so nothing here is hidden.
 */
export function SchedulerCard() {
  const queryClient = useQueryClient();
  const retry = useServerFn(retryScheduledJob);
  const run = useServerFn(runSchedulerNow);
  const q = useQuery({
    queryKey: ["admin", "scheduler"],
    queryFn: () => listScheduledJobs(),
    refetchInterval: 60_000,
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "scheduler"] });

  const now = new Date();
  const lastRun = q.data?.lastRunAt ?? null;
  const healthy = schedulerIsHealthy(lastRun, now);
  // The cron heartbeat is tracked separately from "the worker ran", so pressing
  // Run now every Sunday can never make a dead cron look alive.
  const cron = cronHealth(q.data?.lastCronAt ?? null, now);
  const jobs = q.data?.jobs ?? [];
  const upcoming = jobs.filter((j) => j.status === "pending" || j.status === "running");
  const failed = jobs.filter((j) => j.status === "failed" || j.status === "dead");
  const done = jobs.filter((j) => j.status === "succeeded");

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-primary">Scheduler</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Sends scheduled announcement pushes, day-before serve reminders and workflow reminders.
            On Vercel a <strong>daily</strong> cron job is set up automatically (Vercel&apos;s free
            plan allows only one run a day); self-hosted, you can run it hourly. See the onboarding
            guide, step 5d. If it stops, nothing goes out — and <strong>Run now</strong> sends
            everything that is due immediately.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={async () => {
            try {
              const r = await run();
              toast.success(
                `Ran ${r.claimed} job(s): ${r.succeeded} ok, ${r.retried} retry, ${r.dead} dead`,
              );
              refresh();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not run");
            }
          }}
        >
          <Play className="mr-1 h-4 w-4" /> Run now
        </Button>
      </div>

      {/* Two separate readings, because they fail separately: the cron being
          silent is the failure a church would otherwise never notice. */}
      <div
        className={`mt-4 flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${
          cron.status === "ok"
            ? "border-primary/30 bg-primary/5 text-primary"
            : cron.status === "late"
              ? "border-destructive/40 bg-destructive/5 text-destructive"
              : "border-amber-500/40 bg-amber-500/5 text-amber-900 dark:text-amber-200"
        }`}
      >
        {cron.status === "ok" ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        )}
        <span>
          {q.data?.lastCronAt
            ? `Automatic run ${new Date(q.data.lastCronAt).toLocaleString()}. `
            : ""}
          {cron.message}
        </span>
      </div>

      <div
        className={`mt-2 flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${
          healthy
            ? "border-primary/30 bg-primary/5 text-primary"
            : "border-amber-500/40 bg-amber-500/5 text-amber-900 dark:text-amber-200"
        }`}
      >
        {healthy ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
        {lastRun
          ? `Worker last ran ${new Date(lastRun).toLocaleString()}${healthy ? "" : " — including Run now. Something is wrong."}`
          : "The worker has never run — by cron or by hand. Nothing scheduled has ever been sent."}
      </div>

      <Section title={`Upcoming (${upcoming.length})`} empty="Nothing queued.">
        {upcoming.map((j) => (
          <Row key={j.id} job={j} />
        ))}
      </Section>
      <Section title={`Failed (${failed.length})`} empty="No failures.">
        {failed.map((j) => (
          <Row
            key={j.id}
            job={j}
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    await retry({ data: { id: j.id } });
                    toast.success("Queued to run now");
                    refresh();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Could not retry");
                  }
                }}
              >
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> Retry
              </Button>
            }
          />
        ))}
      </Section>
      <Section title={`Recently completed (${done.length})`} empty="Nothing has run yet.">
        {done.slice(0, 10).map((j) => (
          <Row key={j.id} job={j} />
        ))}
      </Section>
    </div>
  );
}

function Section({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: React.ReactNode[];
}) {
  return (
    <div className="mt-5">
      <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">{title}</h3>
      {children.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border">{children}</ul>
      )}
    </div>
  );
}

function Row({ job, action }: { job: ScheduledJob; action?: React.ReactNode }) {
  const result = job.last_result
    ? Object.entries(job.last_result)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(", ")
    : null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{JOB_KIND_LABELS[job.kind] ?? job.kind}</span>
          {statusBadge(job.status)}
          <span className="text-xs text-muted-foreground">
            {job.status === "pending" || job.status === "running"
              ? `runs ${new Date(job.run_at).toLocaleString()}`
              : `${new Date(job.updated_at).toLocaleString()}`}
            {job.attempts > 0 && ` · attempt ${job.attempts}/${job.max_attempts}`}
          </span>
        </div>
        {job.last_error && <div className="mt-0.5 text-xs text-destructive">{job.last_error}</div>}
        {!job.last_error && result && (
          <div className="mt-0.5 text-xs text-muted-foreground">{result}</div>
        )}
      </div>
      {action}
    </li>
  );
}
