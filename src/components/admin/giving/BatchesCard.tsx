import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Lock, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fmtMoney, parseDollarsToCents } from "@/lib/giving";
import { createBatch, listBatches } from "@/utils/giving-batches.functions";

/** Admin → Giving: Sunday plate batches (cash and check entry). */
export function BatchesCard() {
  const navigate = useNavigate();
  const create = useServerFn(createBatch);
  const q = useQuery({ queryKey: ["admin", "giving", "batches"], queryFn: () => listBatches() });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [expected, setExpected] = useState("");
  const [busy, setBusy] = useState(false);

  async function onCreate() {
    const cents = expected.trim() ? parseDollarsToCents(expected) : null;
    if (expected.trim() && cents === null)
      return toast.error("Expected total must be a dollar amount");
    setBusy(true);
    try {
      const { id } = await create({
        data: {
          name: name.trim() || `Offering ${date}`,
          batch_date: date,
          expected_total_cents: cents,
        },
      });
      setOpen(false);
      void navigate({ to: "/admin/giving-batches/$batchId", params: { batchId: id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create batch");
    } finally {
      setBusy(false);
    }
  }

  const batches = q.data?.batches ?? [];
  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-primary">Cash & check batches</h2>
          <p className="text-xs text-muted-foreground">
            Count the plate, enter each gift, reconcile against the expected total, then close the
            batch. Closed batches cannot change without an explicit reopen.
          </p>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> New batch
        </Button>
      </div>
      {q.isLoading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : batches.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No batches yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Batch</th>
                <th className="py-2 pr-3">Entered</th>
                <th className="py-2 pr-3">Expected</th>
                <th className="py-2 pr-3">Gifts</th>
                <th className="py-2 pr-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {batches.slice(0, 12).map((b) => {
                const off =
                  b.expected_total_cents !== null && b.entered_cents !== b.expected_total_cents;
                return (
                  <tr key={b.id} className="border-t border-border/60">
                    <td className="py-2 pr-3 whitespace-nowrap">{b.batch_date}</td>
                    <td className="py-2 pr-3">
                      <Link
                        to="/admin/giving-batches/$batchId"
                        params={{ batchId: b.id }}
                        className="font-medium text-primary hover:underline"
                      >
                        {b.name}
                      </Link>
                    </td>
                    <td className="py-2 pr-3">{fmtMoney(b.entered_cents)}</td>
                    <td
                      className={`py-2 pr-3 ${off && b.status === "open" ? "text-destructive" : ""}`}
                    >
                      {b.expected_total_cents === null ? "—" : fmtMoney(b.expected_total_cents)}
                    </td>
                    <td className="py-2 pr-3">{b.entry_count}</td>
                    <td className="py-2 pr-3">
                      <span className="inline-flex items-center gap-1 text-xs">
                        {b.status === "closed" ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Unlock className="h-3 w-3" />
                        )}
                        {b.status === "closed" ? "Closed" : "Open"}
                        {b.reopen_count > 0 && (
                          <span className="text-muted-foreground">
                            (reopened {b.reopen_count}×)
                          </span>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New batch</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="b-date">Date</Label>
              <Input
                id="b-date"
                type="date"
                className="mt-1"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="b-name">Name</Label>
              <Input
                id="b-name"
                className="mt-1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={`Offering ${date}`}
              />
            </div>
            <div>
              <Label htmlFor="b-expected">Expected total (from the count sheet)</Label>
              <Input
                id="b-expected"
                className="mt-1"
                inputMode="decimal"
                value={expected}
                onChange={(e) => setExpected(e.target.value)}
                placeholder="1,250.00"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                You can set or change this later; the batch cannot close until the entries match it.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={onCreate} disabled={busy}>
              {busy ? "Creating…" : "Start entering"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
