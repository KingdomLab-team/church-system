import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
} from "@/components/ui/pagination";
import { toast } from "sonner";
import { Search } from "lucide-react";

type Kind = "prayer" | "financial" | "resource";
type Status = "open" | "in_progress" | "closed";
type TabKind = "all" | Kind;

const PER_PAGE = 25;

const searchSchema = z.object({
  tab: fallback(z.enum(["all", "prayer", "financial", "resource"]), "all").default("all"),
  status: fallback(z.enum(["all", "open", "in_progress", "closed"]), "all").default("all"),
  range: fallback(z.enum(["7", "30", "90", "all"]), "all").default("all"),
  sort: fallback(z.enum(["newest", "oldest", "status"]), "newest").default("newest"),
  q: fallback(z.string(), "").default(""),
  page: fallback(z.number().int().min(1), 1).default(1),
});

export const Route = createFileRoute("/admin/requests")({
  head: () => ({ meta: [{ title: "Prayer & Assistance · Admin" }] }),
  validateSearch: zodValidator(searchSchema),
  component: AdminRequestsPage,
});

interface Row {
  id: string;
  kind: Kind;
  status: Status;
  subject: string;
  details: string | null;
  submitter_name: string;
  submitter_email: string | null;
  submitter_phone: string | null;
  staff_notes: string | null;
  created_at: string;
}

const kindColors: Record<Kind, string> = {
  prayer: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30",
  financial: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
  resource: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
};

function AdminRequestsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/requests" });
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [qInput, setQInput] = useState(search.q);

  async function load() {
    setLoading(true);
    const { data } = await supabase
      .from("assistance_requests")
      .select("*")
      .order("created_at", { ascending: false });
    setRows((data as Row[]) ?? []);
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    setQInput(search.q);
  }, [search.q]);

  function setSearch(patch: Partial<typeof search>, resetPage = true) {
    navigate({
      search: (prev: typeof search) => ({ ...prev, ...patch, ...(resetPage ? { page: 1 } : {}) }),
    });
  }

  async function update(
    id: string,
    patch: { status?: Status; staff_notes?: string | null; resolved_at?: string | null },
  ) {
    const { error } = await supabase.from("assistance_requests").update(patch).eq("id", id);
    if (error) return toast.error(error.message);
    await load();
  }

  const counts = useMemo(
    () => ({
      all: rows.length,
      prayer: rows.filter((r) => r.kind === "prayer").length,
      financial: rows.filter((r) => r.kind === "financial").length,
      resource: rows.filter((r) => r.kind === "resource").length,
    }),
    [rows],
  );

  const filtered = useMemo(() => {
    let r = rows;
    if (search.tab !== "all") r = r.filter((x) => x.kind === search.tab);
    if (search.status !== "all") r = r.filter((x) => x.status === search.status);
    if (search.range !== "all") {
      const days = Number(search.range);
      const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
      r = r.filter((x) => new Date(x.created_at).getTime() >= cutoff);
    }
    if (search.q.trim()) {
      const q = search.q.trim().toLowerCase();
      r = r.filter(
        (x) =>
          x.subject.toLowerCase().includes(q) ||
          x.submitter_name.toLowerCase().includes(q) ||
          (x.submitter_email ?? "").toLowerCase().includes(q) ||
          (x.details ?? "").toLowerCase().includes(q),
      );
    }
    if (search.sort === "newest") {
      r = [...r].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
    } else if (search.sort === "oldest") {
      r = [...r].sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at));
    } else {
      const order: Record<Status, number> = { open: 0, in_progress: 1, closed: 2 };
      r = [...r].sort((a, b) => order[a.status] - order[b.status]);
    }
    return r;
  }, [rows, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const page = Math.min(search.page, totalPages);
  const pageRows = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  return (
    <div className="mx-auto max-w-5xl p-4 md:p-8">
      <h1 className="font-display text-2xl text-primary">Prayer &amp; Assistance Requests</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Confidential intake from members and visitors.
      </p>

      <Tabs
        value={search.tab}
        onValueChange={(v) => setSearch({ tab: v as TabKind })}
        className="mt-6"
      >
        <TabsList>
          <TabsTrigger value="all">All ({counts.all})</TabsTrigger>
          <TabsTrigger value="prayer">Prayer ({counts.prayer})</TabsTrigger>
          <TabsTrigger value="financial">Financial ({counts.financial})</TabsTrigger>
          <TabsTrigger value="resource">Resource ({counts.resource})</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search subject, name, email, details…"
            className="pl-8"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") setSearch({ q: qInput });
            }}
            onBlur={() => {
              if (qInput !== search.q) setSearch({ q: qInput });
            }}
          />
        </div>
        <Select
          value={search.status}
          onValueChange={(v) => setSearch({ status: v as typeof search.status })}
        >
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="in_progress">In progress</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={search.range}
          onValueChange={(v) => setSearch({ range: v as typeof search.range })}
        >
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">Last 7 days</SelectItem>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
            <SelectItem value="all">All time</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={search.sort}
          onValueChange={(v) => setSearch({ sort: v as typeof search.sort }, false)}
        >
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest</SelectItem>
            <SelectItem value="oldest">Oldest</SelectItem>
            <SelectItem value="status">By status</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* List */}
      <div className="mt-4">
        {loading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
        ) : pageRows.length === 0 ? (
          <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No requests match these filters.
          </div>
        ) : (
          <div className="space-y-4">
            {pageRows.map((r) => (
              <div key={r.id} className="rounded-xl border border-border bg-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={kindColors[r.kind]}>
                        {r.kind}
                      </Badge>
                      <div className="font-semibold text-primary">{r.subject}</div>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      From {r.submitter_name}
                      {r.submitter_email && (
                        <>
                          {" "}
                          ·{" "}
                          <a className="underline" href={`mailto:${r.submitter_email}`}>
                            {r.submitter_email}
                          </a>
                        </>
                      )}
                      {r.submitter_phone && <> · {r.submitter_phone}</>}
                      {" · "}
                      {new Date(r.created_at).toLocaleString()}
                    </div>
                  </div>
                  <Select
                    value={r.status}
                    onValueChange={(v) =>
                      void update(r.id, {
                        status: v as Status,
                        resolved_at: v === "closed" ? new Date().toISOString() : null,
                      })
                    }
                  >
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">Open</SelectItem>
                      <SelectItem value="in_progress">In progress</SelectItem>
                      <SelectItem value="closed">Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {r.details && <p className="mt-3 whitespace-pre-line text-sm">{r.details}</p>}
                <div className="mt-3">
                  <Textarea
                    defaultValue={r.staff_notes ?? ""}
                    placeholder="Staff notes (private)…"
                    rows={2}
                    onBlur={(e) => {
                      if (e.currentTarget.value !== (r.staff_notes ?? "")) {
                        void update(r.id, { staff_notes: e.currentTarget.value || null });
                      }
                    }}
                  />
                </div>
                <div className="mt-2 flex justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (confirm("Delete this request?")) {
                        void supabase
                          .from("assistance_requests")
                          .delete()
                          .eq("id", r.id)
                          .then(() => load());
                      }
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <Pagination className="mt-6">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  onClick={(e) => {
                    e.preventDefault();
                    if (page > 1) setSearch({ page: page - 1 }, false);
                  }}
                  className={page <= 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                />
              </PaginationItem>
              {pageNumbers(page, totalPages).map((n, i) =>
                n === "..." ? (
                  <PaginationItem key={`e${i}`}>
                    <PaginationEllipsis />
                  </PaginationItem>
                ) : (
                  <PaginationItem key={n}>
                    <PaginationLink
                      isActive={n === page}
                      onClick={(e) => {
                        e.preventDefault();
                        setSearch({ page: n }, false);
                      }}
                      className="cursor-pointer"
                    >
                      {n}
                    </PaginationLink>
                  </PaginationItem>
                ),
              )}
              <PaginationItem>
                <PaginationNext
                  onClick={(e) => {
                    e.preventDefault();
                    if (page < totalPages) setSearch({ page: page + 1 }, false);
                  }}
                  className={
                    page >= totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"
                  }
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        )}
        <div className="mt-3 text-center text-xs text-muted-foreground">
          {filtered.length === 0
            ? ""
            : `Showing ${(page - 1) * PER_PAGE + 1}–${Math.min(page * PER_PAGE, filtered.length)} of ${filtered.length}`}
        </div>
      </div>
    </div>
  );
}

function pageNumbers(current: number, total: number): (number | "...")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "...")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) out.push("...");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < total - 1) out.push("...");
  out.push(total);
  return out;
}
