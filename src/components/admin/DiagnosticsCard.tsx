import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, HelpCircle, RefreshCw, Wrench, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DIAGNOSTIC_GROUPS,
  overallStatus,
  summaryLine,
  type DiagnosticItem,
  type DiagnosticStatus,
} from "@/lib/diagnostics";
import { getDiagnostics, installEmailWorker } from "@/utils/diagnostics.functions";

const TONE: Record<DiagnosticStatus, { badge: string; banner: string; Icon: typeof CheckCircle2 }> =
  {
    ok: {
      badge: "bg-primary/10 text-primary",
      banner: "border-primary/30 bg-primary/5 text-primary",
      Icon: CheckCircle2,
    },
    warn: {
      badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
      banner: "border-amber-500/40 bg-amber-500/5 text-amber-900 dark:text-amber-200",
      Icon: AlertTriangle,
    },
    error: {
      badge: "bg-destructive/10 text-destructive",
      banner: "border-destructive/40 bg-destructive/5 text-destructive",
      Icon: XCircle,
    },
    unknown: {
      badge: "bg-muted text-muted-foreground",
      banner: "border-border bg-muted/40 text-muted-foreground",
      Icon: HelpCircle,
    },
  };

const LABEL: Record<DiagnosticStatus, string> = {
  ok: "OK",
  warn: "Check",
  error: "Broken",
  unknown: "Unknown",
};

/**
 * Admin → Settings → Diagnostics.
 *
 * The one screen a church's own tech person can open instead of asking the
 * person who built this. Every row says what it found AND what to do about it,
 * in words a volunteer with a day job can act on.
 */
export function DiagnosticsCard() {
  const q = useQuery({
    queryKey: ["admin", "diagnostics"],
    queryFn: () => getDiagnostics(),
    refetchInterval: 5 * 60_000,
  });

  const items = q.data?.items ?? [];
  const overall = overallStatus(items);
  const tone = TONE[overall];

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-primary">Diagnostics</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            A health check of everything this site depends on. Read it top to bottom before asking
            anyone for help — each line says what to do when something is wrong. See{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-xs">
              docs/OWNING_THIS_PLATFORM.md
            </code>{" "}
            for the wider picture.
          </p>
        </div>
        <Button variant="outline" onClick={() => void q.refetch()} disabled={q.isFetching}>
          <RefreshCw className={`mr-1 h-4 w-4 ${q.isFetching ? "animate-spin" : ""}`} />
          {q.isFetching ? "Checking…" : "Re-check"}
        </Button>
      </div>

      {q.isPending ? (
        <p className="mt-4 text-sm text-muted-foreground">Running checks…</p>
      ) : q.isError ? (
        <div className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          Could not run the checks: {q.error instanceof Error ? q.error.message : "unknown error"}.
          You must be an administrator to see this panel.
        </div>
      ) : (
        <>
          <div
            className={`mt-4 flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${tone.banner}`}
          >
            <tone.Icon className="h-4 w-4 shrink-0" />
            <span>{summaryLine(items)}</span>
          </div>

          {DIAGNOSTIC_GROUPS.map((group) => {
            const rows = items.filter((i) => i.group === group);
            if (rows.length === 0) return null;
            return (
              <div key={group} className="mt-5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
                  {group}
                </h3>
                <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                  {rows.map((row) => (
                    <Row key={row.id} item={row} onFixed={() => void q.refetch()} />
                  ))}
                </ul>
              </div>
            );
          })}

          {q.data && (
            <p className="mt-4 text-xs text-muted-foreground">
              Checked {new Date(q.data.generatedAt).toLocaleString()}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Row({ item, onFixed }: { item: DiagnosticItem; onFixed: () => void }) {
  const tone = TONE[item.status];
  const fix = FIXES[item.id];
  return (
    <li className="px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{item.label}</span>
        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tone.badge}`}>
          {LABEL[item.status]}
        </span>
        <span className="text-xs text-muted-foreground">{item.value}</span>
      </div>
      {/* The advice is the point of the panel, so it is always visible when
          something is not right — never hidden behind a disclosure. */}
      <p
        className={`mt-1 text-xs ${
          item.status === "ok" ? "text-muted-foreground" : "text-foreground"
        }`}
      >
        {item.advice}
      </p>
      {fix && item.status !== "ok" && (
        <FixButton label={fix.label} run={fix.run} onDone={onFixed} />
      )}
    </li>
  );
}

/**
 * Rows the app can repair by itself get a button instead of instructions.
 * Keyed by diagnostic id so the pure classifier in src/lib/diagnostics.ts
 * stays free of UI concerns.
 */
const FIXES: Record<
  string,
  { label: string; run: () => Promise<{ ok: boolean; reason?: string }> }
> = {
  "email-worker": { label: "Set up now", run: () => installEmailWorker() },
};

function FixButton({
  label,
  run,
  onDone,
}: {
  label: string;
  run: () => Promise<{ ok: boolean; reason?: string }>;
  onDone: () => void;
}) {
  const m = useMutation({
    mutationFn: run,
    onSuccess: (r) => {
      if (r.ok) toast.success("Done. Re-checking…");
      else toast.error("Could not fix this automatically", { description: r.reason });
      onDone();
    },
    onError: (e) =>
      toast.error("Could not fix this automatically", {
        description: e instanceof Error ? e.message : undefined,
      }),
  });
  return (
    <Button
      size="sm"
      variant="outline"
      className="mt-2"
      onClick={() => m.mutate()}
      disabled={m.isPending}
    >
      <Wrench className="mr-1 h-3.5 w-3.5" />
      {m.isPending ? "Working…" : label}
    </Button>
  );
}
