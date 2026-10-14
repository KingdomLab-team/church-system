import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { decideMembershipRequest } from "@/utils/membership.functions";
import {
  setSuspended,
  archiveUser,
  deleteUserPermanently,
  setAffiliation,
} from "@/utils/account.functions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import {
  CheckCircle2,
  HelpCircle,
  UserCheck,
  XCircle,
  Pause,
  Play,
  Trash2,
  AlertOctagon,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";

const SearchSchema = z.object({
  action: z.enum(["certify", "interested", "attendee", "decline"]).optional(),
  id: z.string().uuid().optional(),
});

export const Route = createFileRoute("/admin/membership")({
  validateSearch: (s) => SearchSchema.parse(s),
  head: () => ({ meta: [{ title: "Membership Requests · Admin" }] }),
  component: MembershipQueue,
});

interface RequestRow {
  id: string;
  user_id: string;
  requested_status: string;
  status: string;
  created_at: string;
  decided_at: string | null;
}

interface ProfileLite {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  affiliation: string;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
}

const REQUESTED_LABEL: Record<string, string> = {
  member_pending: "Member (needs certification)",
  interested: "Interested in membership",
};

function MembershipQueue() {
  const search = useSearch({ from: "/admin/membership" });
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ProfileLite>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: reqs } = await supabase
      .from("membership_requests")
      .select("id, user_id, requested_status, status, created_at, decided_at")
      .order("created_at", { ascending: false })
      .limit(200);
    const list = (reqs as RequestRow[]) ?? [];
    setRequests(list);
    if (list.length) {
      const ids = Array.from(new Set(list.map((r) => r.user_id)));
      const { data: profs } = await supabase
        .from("profiles")
        .select(
          "id, first_name, last_name, email, affiliation, address_line1, address_line2, city, state, postal_code",
        )
        .in("id", ids);
      const map: Record<string, ProfileLite> = {};
      for (const p of (profs as ProfileLite[]) ?? []) map[p.id] = p;
      setProfiles(map);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = useCallback(
    async (request_id: string, decision: "certify" | "interested" | "attendee" | "decline") => {
      setBusyId(request_id);
      try {
        await decideMembershipRequest({ data: { request_id, decision } });
        toast.success("Updated");
        await load();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed");
      } finally {
        setBusyId(null);
      }
    },
    [load],
  );

  // Handle deep-link actions from email
  useEffect(() => {
    if (search.action && search.id && !loading) {
      const exists = requests.find((r) => r.id === search.id);
      if (exists && exists.status === "open") {
        if (window.confirm(`Apply action "${search.action}" to this request?`)) {
          void decide(search.id, search.action);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.action, search.id, loading]);

  const open = requests.filter((r) => r.status === "open");
  const decided = requests.filter((r) => r.status !== "open");

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-6">
      <h1 className="font-display text-3xl text-primary">Membership Requests</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Certify members or update sign-up status. Email links from the church office land here.
      </p>

      <section className="mt-8">
        <h2 className="font-display text-xl text-primary">Open ({open.length})</h2>
        <div className="mt-3 space-y-3">
          {loading ? (
            <div className="text-sm text-muted-foreground">Loading…</div>
          ) : open.length === 0 ? (
            <div className="rounded-md border border-border bg-card p-6 text-sm text-muted-foreground">
              Nothing waiting for review.
            </div>
          ) : (
            open.map((r) => {
              const p = profiles[r.user_id];
              const name = [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "(unknown)";
              const addr = [
                p?.address_line1,
                p?.address_line2,
                [p?.city, p?.state, p?.postal_code].filter(Boolean).join(", "),
              ]
                .filter(Boolean)
                .join("\n");
              return (
                <div key={r.id} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-primary">{name}</div>
                      <div className="text-xs text-muted-foreground">{p?.email}</div>
                      <div className="mt-1 text-xs">
                        <span className="rounded bg-gold/15 px-2 py-0.5 text-gold">
                          {REQUESTED_LABEL[r.requested_status] ?? r.requested_status}
                        </span>
                      </div>
                      {addr && (
                        <pre className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">
                          {addr}
                        </pre>
                      )}
                      {!addr && (
                        <p className="mt-2 text-xs italic text-muted-foreground">
                          No mailing address provided yet.
                        </p>
                      )}
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString()}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busyId === r.id}
                      onClick={() => decide(r.id, "certify")}
                    >
                      <UserCheck className="mr-1 h-4 w-4" /> Certify as Member
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === r.id}
                      onClick={() => decide(r.id, "interested")}
                    >
                      <HelpCircle className="mr-1 h-4 w-4" /> Mark Interested
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === r.id}
                      onClick={() => decide(r.id, "attendee")}
                    >
                      <CheckCircle2 className="mr-1 h-4 w-4" /> Mark Attendee
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === r.id}
                      onClick={() => decide(r.id, "decline")}
                    >
                      <XCircle className="mr-1 h-4 w-4" /> Decline
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-xl text-primary">Recent decisions</h2>
        <div className="mt-3 rounded-xl border border-border bg-card">
          {decided.length === 0 ? (
            <div className="p-4 text-sm text-muted-foreground">None yet.</div>
          ) : (
            <ul className="divide-y divide-border">
              {decided.slice(0, 25).map((r) => {
                const p = profiles[r.user_id];
                const name = [p?.first_name, p?.last_name].filter(Boolean).join(" ") || "(unknown)";
                return (
                  <li key={r.id} className="flex items-center justify-between p-3 text-sm">
                    <span>
                      <span className="font-medium">{name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {REQUESTED_LABEL[r.requested_status] ?? r.requested_status}
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {r.status} · {r.decided_at ? new Date(r.decided_at).toLocaleDateString() : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <AccountManagement />
    </div>
  );
}

interface ManagedProfile {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  affiliation: string;
  is_suspended: boolean;
  archived_at: string | null;
}

type AffiliationFilter =
  | "all"
  | "visitor"
  | "attendee"
  | "interested"
  | "member_pending"
  | "member"
  | "declined";
type StatusFilter = "all" | "active" | "suspended";

function useDebounced<T>(value: T, delay = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

function AccountManagement() {
  const { isAdmin } = useAuth();

  // Active list state
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [affiliationFilter, setAffiliationFilter] = useState<AffiliationFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [active, setActive] = useState<ManagedProfile[]>([]);
  const [activeTotal, setActiveTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Archived list state
  const [archivedSearch, setArchivedSearch] = useState("");
  const debouncedArchivedSearch = useDebounced(archivedSearch);
  const [archivedPageSize, setArchivedPageSize] = useState(25);
  const [archivedPage, setArchivedPage] = useState(1);
  const [archived, setArchived] = useState<ManagedProfile[]>([]);
  const [archivedTotal, setArchivedTotal] = useState(0);
  const [archivedLoading, setArchivedLoading] = useState(true);

  const [busy, setBusy] = useState<string | null>(null);

  const filtersActive =
    debouncedSearch.trim() !== "" || affiliationFilter !== "all" || statusFilter !== "all";

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, affiliationFilter, statusFilter, pageSize]);
  useEffect(() => {
    setArchivedPage(1);
  }, [debouncedArchivedSearch, archivedPageSize]);

  const loadActive = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from("profiles")
      .select("id, first_name, last_name, email, affiliation, is_suspended, archived_at", {
        count: "exact",
      })
      .is("archived_at", null);

    const term = debouncedSearch.trim();
    if (term) {
      const esc = term.replace(/[%,]/g, " ");
      q = q.or(`first_name.ilike.%${esc}%,last_name.ilike.%${esc}%,email.ilike.%${esc}%`);
    }
    if (affiliationFilter !== "all") q = q.eq("affiliation", affiliationFilter);
    if (statusFilter === "active") q = q.eq("is_suspended", false);
    if (statusFilter === "suspended") q = q.eq("is_suspended", true);

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, count } = await q.order("last_name", { ascending: true }).range(from, to);
    setActive((data as ManagedProfile[]) ?? []);
    setActiveTotal(count ?? 0);
    setLoading(false);
  }, [debouncedSearch, affiliationFilter, statusFilter, page, pageSize]);

  const loadArchived = useCallback(async () => {
    setArchivedLoading(true);
    let q = supabase
      .from("profiles")
      .select("id, first_name, last_name, email, affiliation, is_suspended, archived_at", {
        count: "exact",
      })
      .not("archived_at", "is", null);

    const term = debouncedArchivedSearch.trim();
    if (term) {
      const esc = term.replace(/[%,]/g, " ");
      q = q.or(`first_name.ilike.%${esc}%,last_name.ilike.%${esc}%,email.ilike.%${esc}%`);
    }

    const from = (archivedPage - 1) * archivedPageSize;
    const to = from + archivedPageSize - 1;
    const { data, count } = await q.order("archived_at", { ascending: false }).range(from, to);
    setArchived((data as ManagedProfile[]) ?? []);
    setArchivedTotal(count ?? 0);
    setArchivedLoading(false);
  }, [debouncedArchivedSearch, archivedPage, archivedPageSize]);

  useEffect(() => {
    void loadActive();
  }, [loadActive]);
  useEffect(() => {
    void loadArchived();
  }, [loadArchived]);

  const reloadAll = useCallback(async () => {
    await Promise.all([loadActive(), loadArchived()]);
  }, [loadActive, loadArchived]);

  async function onSuspend(p: ManagedProfile) {
    // Reactivating is harmless; suspending signs the person out everywhere, so
    // a mis-tap next to Remove and Delete should not be one click away.
    if (
      !p.is_suspended &&
      !window.confirm(
        `Suspend ${p.email ?? "this user"}? They will be signed out and lose portal access until you reactivate them.`,
      )
    )
      return;
    setBusy(p.id);
    try {
      await setSuspended({ data: { user_id: p.id, suspended: !p.is_suspended } });
      toast.success(p.is_suspended ? "Account reactivated" : "Account suspended");
      await reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  async function onArchive(p: ManagedProfile) {
    if (
      !window.confirm(
        `Remove ${p.email ?? "this user"}? Their profile will be archived and they'll lose portal access.`,
      )
    )
      return;
    setBusy(p.id);
    try {
      await archiveUser({ data: { user_id: p.id } });
      toast.success("Account removed (archived)");
      await reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  async function onDelete(p: ManagedProfile) {
    if (!window.confirm(`PERMANENTLY delete ${p.email ?? "this user"}? This cannot be undone.`))
      return;
    if (!window.confirm("Are you absolutely sure? This deletes their login as well.")) return;
    setBusy(p.id);
    try {
      await deleteUserPermanently({ data: { user_id: p.id } });
      toast.success("Account permanently deleted");
      await reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  async function onAffiliation(p: ManagedProfile, value: string) {
    if (value === p.affiliation) return;
    setBusy(p.id);
    try {
      await setAffiliation({
        data: {
          user_id: p.id,
          affiliation: value as
            | "visitor"
            | "attendee"
            | "interested"
            | "member_pending"
            | "member"
            | "declined",
        },
      });
      toast.success(`Set to ${value}`);
      await reloadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  function resetFilters() {
    setSearch("");
    setAffiliationFilter("all");
    setStatusFilter("all");
  }

  const totalPages = Math.max(1, Math.ceil(activeTotal / pageSize));
  const archivedTotalPages = Math.max(1, Math.ceil(archivedTotal / archivedPageSize));

  return (
    <>
      <section className="mt-12">
        <h2 className="font-display text-xl text-primary">Member Accounts</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Suspend portal access, remove (archive), or permanently delete accounts.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input
            placeholder="Search name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full sm:w-64"
          />
          <Select
            value={affiliationFilter}
            onValueChange={(v) => setAffiliationFilter(v as AffiliationFilter)}
          >
            <SelectTrigger className="h-9 w-[170px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All affiliations</SelectItem>
              <SelectItem value="visitor">Visitor</SelectItem>
              <SelectItem value="attendee">Attendee</SelectItem>
              <SelectItem value="interested">Interested</SelectItem>
              <SelectItem value="member_pending">Member (pending)</SelectItem>
              <SelectItem value="member">Member</SelectItem>
              <SelectItem value="declined">Declined</SelectItem>
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
            <SelectTrigger className="h-9 w-[140px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="suspended">Suspended</SelectItem>
            </SelectContent>
          </Select>
          {filtersActive && (
            <Button size="sm" variant="ghost" onClick={resetFilters}>
              <X className="mr-1 h-3.5 w-3.5" /> Reset
            </Button>
          )}
        </div>

        <div className="mt-3 rounded-xl border border-border bg-card">
          {loading ? (
            <div className="p-4 text-sm text-muted-foreground">Loading…</div>
          ) : active.length === 0 ? (
            <div className="p-4 text-sm text-muted-foreground">No accounts match.</div>
          ) : (
            <ul className="divide-y divide-border">
              {active.map((p) => {
                const name = [p.first_name, p.last_name].filter(Boolean).join(" ") || "(unnamed)";
                return (
                  <li
                    key={p.id}
                    className={`flex flex-wrap items-center justify-between gap-3 p-3 ${p.is_suspended ? "opacity-60" : ""}`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{name}</div>
                      <div className="text-xs text-muted-foreground">
                        {p.email} · {p.affiliation}
                      </div>
                      {p.is_suspended && (
                        <span className="mt-1 inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider">
                          Suspended
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        value={p.affiliation}
                        onValueChange={(v) => onAffiliation(p, v)}
                        disabled={busy === p.id}
                      >
                        <SelectTrigger className="h-8 w-[150px] text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="visitor">Visitor</SelectItem>
                          <SelectItem value="attendee">Attendee</SelectItem>
                          <SelectItem value="interested">Interested</SelectItem>
                          <SelectItem value="member_pending">Member (pending)</SelectItem>
                          <SelectItem value="member">Member</SelectItem>
                          <SelectItem value="declined">Declined</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === p.id}
                        onClick={() => onSuspend(p)}
                      >
                        {p.is_suspended ? (
                          <>
                            <Play className="mr-1 h-3.5 w-3.5" /> Reactivate
                          </>
                        ) : (
                          <>
                            <Pause className="mr-1 h-3.5 w-3.5" /> Suspend
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy === p.id}
                        onClick={() => onArchive(p)}
                      >
                        <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove
                      </Button>
                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={busy === p.id}
                          onClick={() => onDelete(p)}
                        >
                          <AlertOctagon className="mr-1 h-3.5 w-3.5" /> Delete permanently
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={activeTotal}
          pageSize={pageSize}
          onPageSize={setPageSize}
          onPrev={() => setPage((p) => Math.max(1, p - 1))}
          onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
          label="accounts"
        />
      </section>

      <section className="mt-10">
        <h2 className="font-display text-xl text-primary">Archived Accounts</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input
            placeholder="Search archived…"
            value={archivedSearch}
            onChange={(e) => setArchivedSearch(e.target.value)}
            className="h-9 w-full sm:w-64"
          />
        </div>
        <div className="mt-3 rounded-xl border border-border bg-card">
          {archivedLoading ? (
            <div className="p-4 text-sm text-muted-foreground">Loading…</div>
          ) : archived.length === 0 ? (
            <div className="p-4 text-sm text-muted-foreground">No archived accounts.</div>
          ) : (
            <ul className="divide-y divide-border">
              {archived.map((p) => (
                <li key={p.id} className="flex items-center justify-between p-3 text-sm">
                  <span className="text-muted-foreground">{p.email ?? p.id}</span>
                  <span className="text-xs text-muted-foreground">
                    archived {p.archived_at ? new Date(p.archived_at).toLocaleDateString() : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <PaginationBar
          page={archivedPage}
          totalPages={archivedTotalPages}
          total={archivedTotal}
          pageSize={archivedPageSize}
          onPageSize={setArchivedPageSize}
          onPrev={() => setArchivedPage((p) => Math.max(1, p - 1))}
          onNext={() => setArchivedPage((p) => Math.min(archivedTotalPages, p + 1))}
          label="archived"
        />
      </section>
    </>
  );
}

interface PaginationBarProps {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPageSize: (n: number) => void;
  onPrev: () => void;
  onNext: () => void;
  label: string;
}

function PaginationBar({
  page,
  totalPages,
  total,
  pageSize,
  onPageSize,
  onPrev,
  onNext,
  label,
}: PaginationBarProps) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <div>
        Page {page} of {totalPages} · {total} {label}
      </div>
      <div className="flex items-center gap-2">
        <span>Per page</span>
        <Select value={String(pageSize)} onValueChange={(v) => onPageSize(Number(v))}>
          <SelectTrigger className="h-8 w-[80px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="25">25</SelectItem>
            <SelectItem value="50">50</SelectItem>
            <SelectItem value="100">100</SelectItem>
          </SelectContent>
        </Select>
        <Button size="sm" variant="outline" onClick={onPrev} disabled={page <= 1} className="h-8">
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={onNext}
          disabled={page >= totalPages}
          className="h-8"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
