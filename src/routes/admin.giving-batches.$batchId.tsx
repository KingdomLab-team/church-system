import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Lock, Unlock, Trash2, Check, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtMoney, parseDollarsToCents } from "@/lib/giving";
import { ANONYMOUS_DONOR, validateBatchEntry, type ManualMethod } from "@/lib/giving-batches";
import {
  addBatchEntry,
  closeBatch,
  deleteBatchEntry,
  getBatch,
  reopenBatch,
  searchGivingContacts,
  updateBatch,
} from "@/utils/giving-batches.functions";

export const Route = createFileRoute("/admin/giving-batches/$batchId")({
  head: () => ({ meta: [{ title: "Batch entry · Admin" }] }),
  component: BatchPage,
});

type Pick = { id: string; first_name: string; last_name: string | null; email: string | null };

function BatchPage() {
  const { batchId } = Route.useParams();
  const queryClient = useQueryClient();
  const add = useServerFn(addBatchEntry);
  const remove = useServerFn(deleteBatchEntry);
  const close = useServerFn(closeBatch);
  const reopen = useServerFn(reopenBatch);
  const update = useServerFn(updateBatch);
  const search = useServerFn(searchGivingContacts);
  const q = useQuery({
    queryKey: ["admin", "giving", "batch", batchId],
    queryFn: () => getBatch({ data: { batchId } }),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "giving", "batch", batchId] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "giving", "batches"] });
  };

  // Quick-entry row state
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<Pick | null>(null);
  const [results, setResults] = useState<Pick[]>([]);
  const [amount, setAmount] = useState("");
  const [fund, setFund] = useState("");
  const [method, setMethod] = useState<ManualMethod>("check");
  const [checkNo, setCheckNo] = useState("");
  const [busy, setBusy] = useState(false);
  const [expected, setExpected] = useState("");
  const donorRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (q.data && !fund) setFund(q.data.funds[0] ?? "General Fund");
    if (q.data)
      setExpected(
        q.data.batch.expected_total_cents === null
          ? ""
          : (q.data.batch.expected_total_cents / 100).toFixed(2),
      );
  }, [q.data, fund]);

  useEffect(() => {
    if (picked || term.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => {
      search({ data: { q: term.trim() } })
        .then((r) => setResults(r.contacts))
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(t);
  }, [term, picked, search]);

  async function submitEntry(e?: React.FormEvent) {
    e?.preventDefault();
    const cents = parseDollarsToCents(amount);
    const v = validateBatchEntry({
      amount_cents: cents,
      payment_method: method,
      check_number: checkNo,
      fund,
    });
    if (!v.ok) return toast.error(v.error);
    setBusy(true);
    try {
      const r = await add({
        data: {
          batchId,
          contact_id: picked?.id ?? null,
          donor_name: picked ? undefined : term.trim() || ANONYMOUS_DONOR,
          amount_cents: cents!,
          fund,
          payment_method: method,
          check_number: checkNo || null,
        },
      });
      if (picked && !r.linkedToAccount)
        toast.message(
          "Recorded. This person has no app account yet, so it will appear on their statement once they sign up with the same email.",
        );
      setTerm("");
      setPicked(null);
      setAmount("");
      setCheckNo("");
      refresh();
      donorRef.current?.focus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add gift");
    } finally {
      setBusy(false);
    }
  }

  async function saveExpected() {
    const cents = expected.trim() ? parseDollarsToCents(expected) : null;
    if (expected.trim() && cents === null) return toast.error("Enter a dollar amount");
    try {
      await update({ data: { batchId, expected_total_cents: cents } });
      toast.success("Expected total saved");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    }
  }

  if (q.isLoading || !q.data)
    return <div className="p-12 text-center text-muted-foreground">Loading…</div>;
  const { batch, entries, reconciliation: rec, funds, campaigns } = q.data;
  const isOpen = batch.status === "open";

  return (
    <div className="mx-auto max-w-5xl p-4 md:p-8">
      <Link
        to="/admin/giving"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Giving
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-primary">{batch.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{batch.batch_date}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
              {isOpen ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}{" "}
              {isOpen
                ? "Open"
                : `Closed ${batch.closed_at ? new Date(batch.closed_at).toLocaleString() : ""}`}
            </span>
            {batch.reopen_count > 0 && (
              <span className="text-xs">
                Reopened {batch.reopen_count}× (last reason: {batch.notes})
              </span>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {isOpen ? (
            <Button
              disabled={!rec.reconciled}
              title={
                rec.reconciled ? "Close this batch" : "Entries must match the expected total first"
              }
              onClick={async () => {
                if (!confirm("Close this batch? Gifts become read-only until it is reopened."))
                  return;
                try {
                  await close({ data: { batchId } });
                  toast.success("Batch closed");
                  refresh();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not close");
                }
              }}
            >
              <Lock className="mr-1 h-4 w-4" /> Close batch
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={async () => {
                const reason = prompt("Why are you reopening this batch? (recorded on the batch)");
                if (!reason || reason.trim().length < 3) return;
                try {
                  await reopen({ data: { batchId, reason: reason.trim() } });
                  toast.success("Batch reopened");
                  refresh();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not reopen");
                }
              }}
            >
              <Unlock className="mr-1 h-4 w-4" /> Reopen
            </Button>
          )}
        </div>
      </div>

      {/* Running totals */}
      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        <Stat
          label="Entered"
          value={fmtMoney(rec.entered_cents)}
          sub={`${rec.count} gift${rec.count === 1 ? "" : "s"}`}
        />
        <Stat label="Cash" value={fmtMoney(rec.cash_cents)} />
        <Stat label="Checks" value={fmtMoney(rec.check_cents)} />
        <div
          className={`rounded-xl border p-4 ${rec.reconciled ? "border-primary/40 bg-primary/5" : rec.expected_cents === null ? "border-border bg-card" : "border-destructive/40 bg-destructive/5"}`}
        >
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Expected</div>
          {isOpen ? (
            <div className="mt-1 flex gap-1">
              <Input
                inputMode="decimal"
                value={expected}
                onChange={(e) => setExpected(e.target.value)}
                placeholder="from count sheet"
                className="h-9"
              />
              <Button size="sm" variant="outline" onClick={saveExpected} className="h-9">
                <Save className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <div className="mt-1 font-display text-2xl text-primary">
              {rec.expected_cents === null ? "—" : fmtMoney(rec.expected_cents)}
            </div>
          )}
          <div className="mt-1 text-xs">
            {rec.expected_cents === null ? (
              <span className="text-muted-foreground">Set the expected total to reconcile.</span>
            ) : rec.reconciled ? (
              <span className="inline-flex items-center gap-1 text-primary">
                <Check className="h-3 w-3" /> Reconciled
              </span>
            ) : (
              <span className="text-destructive">
                {rec.difference_cents! > 0 ? "Over" : "Short"} by{" "}
                {fmtMoney(Math.abs(rec.difference_cents!))}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Quick entry */}
      {isOpen && (
        <form onSubmit={submitEntry} className="mt-5 rounded-xl border border-border bg-card p-4">
          <div className="grid gap-2 md:grid-cols-[2fr_1fr_1.2fr_1fr_1fr_auto] md:items-end">
            <div className="relative">
              <Label htmlFor="e-donor">Donor</Label>
              <Input
                id="e-donor"
                ref={donorRef}
                className="mt-1"
                autoFocus
                placeholder="Type a name, or leave blank for loose cash"
                value={picked ? `${picked.first_name} ${picked.last_name ?? ""}`.trim() : term}
                onChange={(e) => {
                  setPicked(null);
                  setTerm(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && results.length > 0 && !picked) {
                    e.preventDefault();
                    setPicked(results[0]);
                    setResults([]);
                  }
                }}
              />
              {results.length > 0 && !picked && (
                <ul className="absolute z-10 mt-1 w-full divide-y divide-border rounded-md border border-border bg-popover shadow">
                  {results.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-accent/40"
                        onClick={() => {
                          setPicked(c);
                          setResults([]);
                        }}
                      >
                        <span>
                          {c.first_name} {c.last_name}
                        </span>
                        <span className="text-xs text-muted-foreground">{c.email}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <Label htmlFor="e-amount">Amount</Label>
              <Input
                id="e-amount"
                className="mt-1"
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="e-fund">Fund</Label>
              <select
                id="e-fund"
                className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={fund}
                onChange={(e) => setFund(e.target.value)}
              >
                {funds.map((f) => (
                  <option key={f}>{f}</option>
                ))}
                {campaigns.length > 0 && (
                  <optgroup label="Campaign funds">
                    {campaigns
                      .filter((c) => !funds.includes(c.fund))
                      .map((c) => (
                        <option key={c.id} value={c.fund}>
                          {c.fund} ({c.name})
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <Label htmlFor="e-method">Method</Label>
              <select
                id="e-method"
                className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={method}
                onChange={(e) => setMethod(e.target.value as ManualMethod)}
              >
                <option value="check">Check</option>
                <option value="cash">Cash</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <Label htmlFor="e-check">Check #</Label>
              <Input
                id="e-check"
                className="mt-1"
                value={checkNo}
                onChange={(e) => setCheckNo(e.target.value)}
                disabled={method !== "check"}
                placeholder={method === "check" ? "1042" : "—"}
              />
            </div>
            <Button type="submit" disabled={busy} className="h-10">
              {busy ? "…" : "Add"}
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Tab through the fields and press Enter to add the next gift. Gifts linked to a person
            with an app account show up in their giving history and year-end statement.
          </p>
        </form>
      )}

      {/* Entries */}
      <div className="mt-5 rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="p-3">#</th>
              <th className="p-3">Donor</th>
              <th className="p-3">Amount</th>
              <th className="p-3">Fund</th>
              <th className="p-3">Method</th>
              <th className="p-3">Check #</th>
              <th className="p-3">Linked</th>
              {isOpen && <th className="p-3" />}
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-muted-foreground">
                  No gifts entered yet.
                </td>
              </tr>
            ) : (
              entries.map((e, i) => (
                <tr key={e.id} className="border-b border-border/60 last:border-0">
                  <td className="p-3 text-muted-foreground">{i + 1}</td>
                  <td className="p-3">
                    {e.contact_id ? (
                      <Link
                        to="/admin/contacts/$id"
                        params={{ id: e.contact_id }}
                        className="font-medium text-primary hover:underline"
                      >
                        {e.donor_name}
                      </Link>
                    ) : (
                      <span
                        className={
                          e.donor_name === ANONYMOUS_DONOR ? "text-muted-foreground" : "font-medium"
                        }
                      >
                        {e.donor_name}
                      </span>
                    )}
                  </td>
                  <td className="p-3 font-medium">{fmtMoney(e.amount_cents)}</td>
                  <td className="p-3">{e.fund}</td>
                  <td className="p-3 capitalize">{e.payment_method}</td>
                  <td className="p-3">{e.check_number ?? "—"}</td>
                  <td className="p-3 text-xs text-muted-foreground">
                    {e.user_id ? "Account" : e.contact_id ? "Contact only" : "—"}
                  </td>
                  {isOpen && (
                    <td className="p-3 text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        title="Remove"
                        onClick={async () => {
                          if (!confirm("Remove this gift from the batch?")) return;
                          try {
                            await remove({ data: { id: e.id } });
                            refresh();
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Could not remove");
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl text-primary">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
