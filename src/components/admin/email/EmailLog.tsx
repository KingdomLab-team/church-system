import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronRight } from "lucide-react";

interface EmailRow {
  id: string;
  to_email: string;
  to_name: string | null;
  subject: string;
  body_preview: string;
  html: string;
  status: "sent" | "failed";
  error_message: string | null;
  sent_by: string | null;
  created_at: string;
}

type Filter = "all" | "sent" | "failed";

const PAGE_SIZE = 20;

interface Props {
  refreshKey: number;
}

export function EmailLog({ refreshKey }: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<EmailRow[]>([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [senders, setSenders] = useState<Record<string, string>>({});

  useEffect(() => setPage(0), [filter, refreshKey]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      let q = supabase
        .from("email_messages")
        .select(
          "id, to_email, to_name, subject, body_preview, html, status, error_message, sent_by, created_at",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (filter !== "all") q = q.eq("status", filter);
      const { data, count: total } = await q;
      const list = (data as EmailRow[]) ?? [];
      setRows(list);
      setCount(total ?? 0);

      const ids = Array.from(new Set(list.map((r) => r.sent_by).filter((x): x is string => !!x)));
      if (ids.length) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("id, first_name, last_name")
          .in("id", ids);
        const map: Record<string, string> = {};
        for (const p of profs ?? []) {
          map[p.id] = [p.first_name, p.last_name].filter(Boolean).join(" ") || "—";
        }
        setSenders(map);
      } else {
        setSenders({});
      }
      setLoading(false);
    })();
  }, [filter, page, refreshKey]);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(count / PAGE_SIZE)), [count]);

  const truncate = (s: string, n = 60) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <div>
          <h2 className="font-display text-lg text-primary">Email Log</h2>
          <p className="text-xs text-muted-foreground">{count} total</p>
        </div>
        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="sent">Sent</TabsTrigger>
            <TabsTrigger value="failed">Failed</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="w-8 px-3 py-2"></th>
              <th className="px-3 py-2 font-medium">When</th>
              <th className="px-3 py-2 font-medium">To</th>
              <th className="px-3 py-2 font-medium">Subject</th>
              <th className="px-3 py-2 font-medium">Sent by</th>
              <th className="px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  No emails yet.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const open = expanded === r.id;
                return (
                  <>
                    <tr
                      key={r.id}
                      onClick={() => setExpanded(open ? null : r.id)}
                      className="cursor-pointer border-t border-border hover:bg-accent/40"
                    >
                      <td className="px-3 py-2 text-muted-foreground">
                        {open ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                        {fmt(r.created_at)}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{r.to_name || "—"}</div>
                        <div className="text-xs text-muted-foreground">{r.to_email}</div>
                      </td>
                      <td className="px-3 py-2">{truncate(r.subject, 60)}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {r.sent_by ? (senders[r.sent_by] ?? "—") : "—"}
                      </td>
                      <td className="px-3 py-2">
                        {r.status === "sent" ? (
                          <Badge className="bg-green-600 text-white hover:bg-green-600">Sent</Badge>
                        ) : (
                          <Badge variant="destructive">Failed</Badge>
                        )}
                      </td>
                    </tr>
                    {open && (
                      <tr key={r.id + "-x"} className="border-t border-border bg-muted/20">
                        <td></td>
                        <td colSpan={5} className="px-3 py-3">
                          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Preview
                          </div>
                          <iframe
                            title={`Email ${r.id}`}
                            srcDoc={r.html}
                            sandbox=""
                            className="mt-2 h-72 w-full rounded-md border border-border bg-white"
                          />
                          {r.error_message && (
                            <>
                              <div className="mt-3 text-xs font-semibold uppercase tracking-wider text-destructive">
                                Error
                              </div>
                              <div className="mt-1 text-sm text-destructive">{r.error_message}</div>
                            </>
                          )}
                        </td>
                      </tr>
                    )}
                  </>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border p-3 text-xs text-muted-foreground">
        <div>
          Page {page + 1} of {totalPages}
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Prev
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= totalPages - 1}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
