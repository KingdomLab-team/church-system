import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BackgroundCheckDialog, StatusBadge } from "@/components/admin/BackgroundCheckDialog";
import { RequestsPanel } from "@/components/admin/background-checks/RequestsPanel";
import {
  daysUntilExpiry,
  expiresWithin,
  sortForList,
  type EffectiveStatus,
} from "@/lib/background-checks";
import { toCsv } from "@/lib/reports";
import { NOINDEX } from "@/lib/seo";
import {
  deleteBackgroundCheck,
  listBackgroundChecks,
  type BackgroundCheckRow,
} from "@/utils/background-checks.functions";

export const Route = createFileRoute("/admin/background-checks")({
  head: () => ({ meta: [{ title: "Background Checks" }, NOINDEX] }),
  component: BackgroundChecksPage,
});

type Filter = "attention" | "all" | EffectiveStatus;

function BackgroundChecksPage() {
  const queryClient = useQueryClient();
  const remove = useServerFn(deleteBackgroundCheck);
  const q = useQuery({
    queryKey: ["admin", "background-checks"],
    queryFn: () => listBackgroundChecks(),
  });
  const [filter, setFilter] = useState<Filter>("attention");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<{ open: boolean; existing: BackgroundCheckRow | null }>({
    open: false,
    existing: null,
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["admin", "background-check"] });

  const rows = useMemo(() => {
    const all = sortForList((q.data?.rows ?? []).map((r) => ({ ...r })));
    const s = search.trim().toLowerCase();
    return all.filter((r) => {
      if (s && !`${r.name} ${r.email ?? ""} ${r.provider ?? ""}`.toLowerCase().includes(s))
        return false;
      if (filter === "all") return true;
      if (filter === "attention")
        return r.effective === "expired" || r.effective === "pending" || expiresWithin(r, 60);
      return r.effective === filter;
    });
  }, [q.data, filter, search]);

  const counts = useMemo(() => {
    const all = q.data?.rows ?? [];
    return {
      cleared: all.filter((r) => r.effective === "cleared").length,
      expiring: all.filter((r) => expiresWithin(r, 60)).length,
      expired: all.filter((r) => r.effective === "expired").length,
      pending: all.filter((r) => r.effective === "pending").length,
    };
  }, [q.data]);

  function exportCsv() {
    const csv = toCsv(
      (q.data?.rows ?? []).map((r) => ({
        name: r.name,
        email: r.email,
        status: r.effective,
        checked_on: r.checked_on,
        expires_on: r.expires_on,
        provider: r.provider,
        reference: r.reference,
      })),
      [
        { key: "name", header: "Name" },
        { key: "email", header: "Email" },
        { key: "status", header: "Status" },
        { key: "checked_on", header: "Checked on" },
        { key: "expires_on", header: "Expires on" },
        { key: "provider", header: "Provider" },
        { key: "reference", header: "Reference" },
      ],
    );
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "background-checks.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const isAdmin = q.data?.isAdmin ?? false;
  const filters: { id: Filter; label: string }[] = [
    { id: "attention", label: "Needs attention" },
    { id: "all", label: "All" },
    { id: "cleared", label: "Cleared" },
    { id: "pending", label: "In progress" },
    { id: "expired", label: "Expired" },
    { id: "not_cleared", label: "Not cleared" },
  ];

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Admin</div>
          <h1 className="mt-2 font-display text-4xl text-primary">Background Checks</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Who is cleared to serve with children, and when each clearance lapses. Volunteer slots
            marked "requires a background check" only accept sign-ups from people shown as Cleared
            here.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={!q.data}>
            <Download className="mr-1 h-4 w-4" /> CSV
          </Button>
          {isAdmin && (
            <Button variant="hero" onClick={() => setDialog({ open: true, existing: null })}>
              <Plus className="mr-1 h-4 w-4" /> Record a check
            </Button>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        {[
          { label: "Cleared", value: counts.cleared, tone: "text-primary" },
          {
            label: "Expiring within 60 days",
            value: counts.expiring,
            tone: "text-amber-700 dark:text-amber-300",
          },
          { label: "Expired", value: counts.expired, tone: "text-destructive" },
          { label: "In progress", value: counts.pending, tone: "text-muted-foreground" },
        ].map((c) => (
          <div key={c.label} className="rounded-xl border border-border bg-card p-4">
            <div className={`text-2xl font-semibold ${c.tone}`}>{c.value}</div>
            <div className="text-xs text-muted-foreground">{c.label}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-full border px-3 py-1 text-xs ${filter === f.id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-accent"}`}
          >
            {f.label}
          </button>
        ))}
        <Input
          className="ml-auto h-8 w-56"
          placeholder="Search name or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-card">
        {q.isPending ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Loading…</div>
        ) : q.isError ? (
          <div className="p-8 text-center text-sm text-destructive">
            {q.error instanceof Error ? q.error.message : "Could not load"}
          </div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
            {filter === "attention" ? "Nothing needs attention." : "No records match."}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Person</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-left">Checked</th>
                <th className="px-3 py-2 text-left">Expires</th>
                <th className="px-3 py-2 text-left">Provider</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const days = daysUntilExpiry(r);
                return (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-3 py-2">
                      <Link
                        to="/admin/contacts/$id"
                        params={{ id: r.contact_id }}
                        className="font-medium text-primary hover:underline"
                      >
                        {r.name}
                      </Link>
                      {r.email && <div className="text-xs text-muted-foreground">{r.email}</div>}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={r.effective} />
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {r.checked_on
                        ? new Date(r.checked_on + "T12:00:00Z").toLocaleDateString()
                        : "·"}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {r.expires_on
                        ? new Date(r.expires_on + "T12:00:00Z").toLocaleDateString()
                        : "·"}
                      {days != null && r.effective === "cleared" && days <= 60 && (
                        <span className="ml-1 text-xs text-amber-700 dark:text-amber-300">
                          in {days}d
                        </span>
                      )}
                      {r.effective === "expired" && days != null && (
                        <span className="ml-1 text-xs text-destructive">{-days}d ago</span>
                      )}
                    </td>
                    <td className="px-3 py-2">{r.provider ?? "·"}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {isAdmin && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDialog({ open: true, existing: r })}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              if (!confirm(`Remove the background check record for ${r.name}?`))
                                return;
                              try {
                                await remove({ data: { id: r.id } });
                                refresh();
                              } catch (e) {
                                toast.error(e instanceof Error ? e.message : "Could not remove");
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Staff are emailed 30, 14 and 7 days before a clearance expires and the day after it lapses
        (Settings → Notifications → "Background check expiring or expired"). The platform tracks,
        chases and enforces; it does not run checks itself. Use the provider your insurer or
        denomination requires — this site is deliberately not tied to any one of them.
      </p>

      <RequestsPanel canEdit={isAdmin} />

      <BackgroundCheckDialog
        open={dialog.open}
        onOpenChange={(v) => setDialog((d) => ({ ...d, open: v }))}
        existing={dialog.existing}
        onSaved={refresh}
      />
    </div>
  );
}
