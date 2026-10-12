import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronLeft, ChevronRight, Home, Plus, Search, Trash2, GitMerge } from "lucide-react";
import { HouseholdWizard } from "@/components/households/HouseholdWizard";
import {
  listHouseholds,
  createHouseholdWithMembers,
  deleteHousehold,
  searchHouseholds,
  mergeHouseholds,
  type HouseholdRow,
} from "@/utils/households-admin.functions";

export const Route = createFileRoute("/admin/households/")({
  head: () => ({ meta: [{ title: "Households · Admin" }] }),
  component: HouseholdsList,
});

function useDebounced<T>(value: T, delay = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

function HouseholdsList() {
  const list = useServerFn(listHouseholds);
  const create = useServerFn(createHouseholdWithMembers);
  const remove = useServerFn(deleteHousehold);
  const merge = useServerFn(mergeHouseholds);
  const search = useServerFn(searchHouseholds);

  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounced(query);
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [pageSize, setPageSize] = useState(50);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<HouseholdRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [mergeFor, setMergeFor] = useState<HouseholdRow | null>(null);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, onlyEmpty, onlyDuplicates, pageSize]);

  const reload = useMemo(
    () => async () => {
      setLoading(true);
      try {
        const res = await list({
          data: { search: debouncedQuery, page, pageSize, onlyEmpty, onlyDuplicates },
        });
        setRows(res.rows);
        setTotal(res.total);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to load");
      } finally {
        setLoading(false);
      }
    },
    [list, debouncedQuery, page, pageSize, onlyEmpty, onlyDuplicates],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl text-primary">
            <Home className="h-5 w-5 text-gold" /> Households
          </h1>
          <p className="text-sm text-muted-foreground">
            Build a household once — add every adult and child together. Sorted by family name.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> New household
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name (any member) or address…"
            className="pl-8"
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={onlyEmpty} onCheckedChange={(v) => setOnlyEmpty(!!v)} />
          Empty only
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={onlyDuplicates} onCheckedChange={(v) => setOnlyDuplicates(!!v)} />
          Possible duplicates
        </label>
        {(query || onlyEmpty || onlyDuplicates) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setQuery("");
              setOnlyEmpty(false);
              setOnlyDuplicates(false);
            }}
          >
            Reset
          </Button>
        )}
      </div>

      <div className="rounded-lg border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="p-3 text-left">Household</th>
              <th className="p-3 text-left">Contacts</th>
              <th className="p-3 text-left">Children</th>
              <th className="p-3 text-left">Updated</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
                  No households found.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-border/60 last:border-0">
                  <td className="p-3">
                    <Link
                      to="/admin/households/$householdId"
                      params={{ householdId: r.id }}
                      className="font-medium text-primary hover:underline"
                    >
                      {r.primary_label}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {r.address_display ? r.address_display.split("\n")[0] : "No address"}
                    </div>
                  </td>
                  <td className="p-3">
                    {r.primary_name ? (
                      <div>
                        <span className="font-medium">{r.primary_name}</span>
                        <span className="ml-1 text-[10px] uppercase tracking-wider text-gold">
                          Primary
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">No contact</span>
                    )}
                    {r.secondary_name && (
                      <div className="text-xs text-muted-foreground">
                        {r.secondary_name}
                        <span className="ml-1 text-[10px] uppercase tracking-wider">Secondary</span>
                      </div>
                    )}
                  </td>
                  <td className="p-3">
                    {r.children_names.length ? (
                      <span>{r.children_names.join(", ")}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {new Date(r.updated_at).toLocaleDateString()}
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="outline" size="sm" onClick={() => setMergeFor(r)}>
                        <GitMerge className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={r.adult_count + r.child_count > 0}
                        onClick={async () => {
                          if (!confirm("Delete this empty household?")) return;
                          try {
                            await remove({ data: { householdId: r.id } });
                            toast.success("Household deleted");
                            void reload();
                          } catch (e) {
                            toast.error(e instanceof Error ? e.message : "Failed");
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
        <div>
          Page {page} of {totalPages} · {total} household{total === 1 ? "" : "s"}
        </div>
        <div className="flex items-center gap-2">
          <Select value={String(pageSize)} onValueChange={(v) => setPageSize(parseInt(v))}>
            <SelectTrigger className="w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="25">25</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <HouseholdWizard
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreate={async (payload) => {
          try {
            const res = await create({ data: payload });
            toast.success("Household created");
            setCreateOpen(false);
            void reload();
            return res.id;
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Failed");
            return null;
          }
        }}
      />

      {mergeFor && (
        <MergeDialog
          source={mergeFor}
          onClose={() => setMergeFor(null)}
          onSearch={async (q) => (await search({ data: { query: q, limit: 20 } })).rows}
          onMerge={async (targetId) => {
            try {
              await merge({ data: { sourceId: mergeFor.id, targetId } });
              toast.success("Households merged");
              setMergeFor(null);
              void reload();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Failed");
            }
          }}
        />
      )}
    </div>
  );
}

function MergeDialog({
  source,
  onClose,
  onSearch,
  onMerge,
}: {
  source: HouseholdRow;
  onClose: () => void;
  onSearch: (q: string) => Promise<{ id: string; label: string; address_display: string | null }[]>;
  onMerge: (targetId: string) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [results, setResults] = useState<
    { id: string; label: string; address_display: string | null }[]
  >([]);
  const [target, setTarget] = useState<{ id: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => setResults(await onSearch(dq)))();
  }, [dq, onSearch]);

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Merge household</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="rounded border border-border bg-muted p-2">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              Source (will be removed)
            </div>
            <div>{source.primary_label}</div>
          </div>
          <div>
            <Label>Search target household</Label>
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name or address…"
            />
          </div>
          <div className="max-h-56 overflow-y-auto rounded border border-border">
            {results
              .filter((r) => r.id !== source.id)
              .map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setTarget(r)}
                  className={`block w-full border-b border-border/40 p-2 text-left text-sm last:border-0 hover:bg-accent ${target?.id === r.id ? "bg-accent" : ""}`}
                >
                  {r.label}
                  {r.address_display && (
                    <span className="text-xs text-muted-foreground">
                      {" "}
                      · {r.address_display.split("\n")[0]}
                    </span>
                  )}
                </button>
              ))}
            {results.filter((r) => r.id !== source.id).length === 0 && (
              <div className="p-3 text-xs text-muted-foreground">No matches.</div>
            )}
          </div>
          {target && (
            <div className="rounded border border-primary/40 bg-primary/5 p-2 text-xs">
              All members from the source will be moved into:
              <div className="mt-1 font-medium">{target.label}</div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!target || busy}
            onClick={async () => {
              if (!target) return;
              setBusy(true);
              await onMerge(target.id);
              setBusy(false);
            }}
          >
            Merge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
