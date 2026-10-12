import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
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
import {
  PLEDGE_FREQUENCY_LABELS,
  campaignPercent,
  pledgeTotalCents,
  type PledgeFrequency,
} from "@/lib/giving-batches";
import {
  deleteCampaign,
  deletePledge,
  getCampaign,
  savePledge,
  searchGivingContacts,
} from "@/utils/giving-batches.functions";

export const Route = createFileRoute("/admin/giving-campaigns/$campaignId")({
  head: () => ({ meta: [{ title: "Campaign · Admin" }] }),
  component: CampaignPage,
});

type Pick = { id: string; first_name: string; last_name: string | null; email: string | null };

function CampaignPage() {
  const { campaignId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const save = useServerFn(savePledge);
  const remove = useServerFn(deletePledge);
  const removeCampaign = useServerFn(deleteCampaign);
  const search = useServerFn(searchGivingContacts);
  const q = useQuery({
    queryKey: ["admin", "giving", "campaign", campaignId],
    queryFn: () => getCampaign({ data: { id: campaignId } }),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "giving", "campaign", campaignId] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "giving", "campaigns"] });
  };

  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<Pick | null>(null);
  const [results, setResults] = useState<Pick[]>([]);
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<PledgeFrequency>("one_time");
  const [startOn, setStartOn] = useState("");
  const [endOn, setEndOn] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || picked || term.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => {
      search({ data: { q: term.trim() } })
        .then((r) => setResults(r.contacts))
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(t);
  }, [term, picked, open, search]);

  async function onSave() {
    const cents = parseDollarsToCents(amount);
    if (!cents) return toast.error("Enter an amount");
    setBusy(true);
    try {
      await save({
        data: {
          campaign_id: campaignId,
          contact_id: picked?.id ?? null,
          pledger_name: picked ? undefined : term.trim(),
          amount_cents: cents,
          frequency,
          start_on: startOn || null,
          end_on: endOn || null,
        },
      });
      toast.success("Pledge recorded");
      setOpen(false);
      setTerm("");
      setPicked(null);
      setAmount("");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save pledge");
    } finally {
      setBusy(false);
    }
  }

  if (q.isLoading || !q.data)
    return <div className="p-12 text-center text-muted-foreground">Loading…</div>;
  const { campaign: c, pledges } = q.data;
  const pct = campaignPercent(c.raised_cents, c.goal_cents);
  const pledgedTotal = pledges.reduce((s, p) => s + pledgeTotalCents(p, c), 0);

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
          <h1 className="font-display text-2xl text-primary">{c.name}</h1>
          <div className="mt-1 text-sm text-muted-foreground">
            {c.fund}
            {c.starts_on || c.ends_on ? ` · ${c.starts_on ?? "…"} → ${c.ends_on ?? "…"}` : ""}
            {c.is_public && " · shown on the Give page"}
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setOpen(true)}>
            <Plus className="mr-1 h-4 w-4" /> Add pledge
          </Button>
          <Button
            variant="outline"
            className="text-destructive"
            onClick={async () => {
              if (!confirm("Delete this campaign and its pledges? Gifts are kept.")) return;
              try {
                await removeCampaign({ data: { id: campaignId } });
                void queryClient.invalidateQueries({ queryKey: ["admin", "giving", "campaigns"] });
                void navigate({ to: "/admin/giving" });
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not delete");
              }
            }}
          >
            <Trash2 className="mr-1 h-4 w-4" /> Delete
          </Button>
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="font-medium">
            {fmtMoney(c.raised_cents)} raised of {fmtMoney(c.goal_cents)}
          </span>
          <span className="text-muted-foreground">
            {pct}% · {c.gift_count} gift{c.gift_count === 1 ? "" : "s"} · {pledges.length} pledge
            {pledges.length === 1 ? "" : "s"} committing {fmtMoney(pledgedTotal)}
          </span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-gold" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="mt-5 rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="p-3">Pledger</th>
              <th className="p-3">Pledge</th>
              <th className="p-3">Commitment</th>
              <th className="p-3">Given</th>
              <th className="p-3">Progress</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {pledges.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted-foreground">
                  No pledges yet.
                </td>
              </tr>
            ) : (
              pledges.map((p) => {
                const total = pledgeTotalCents(p, c);
                const ppct = campaignPercent(p.given_cents, total);
                return (
                  <tr key={p.id} className="border-b border-border/60 last:border-0">
                    <td className="p-3">
                      {p.contact_id ? (
                        <Link
                          to="/admin/contacts/$id"
                          params={{ id: p.contact_id }}
                          className="font-medium text-primary hover:underline"
                        >
                          {p.pledger_name}
                        </Link>
                      ) : (
                        <span className="font-medium">{p.pledger_name}</span>
                      )}
                      {!p.user_id && (
                        <div className="text-xs text-muted-foreground">No app account linked</div>
                      )}
                    </td>
                    <td className="p-3">
                      {fmtMoney(p.amount_cents)}{" "}
                      {PLEDGE_FREQUENCY_LABELS[p.frequency].toLowerCase()}
                      {p.start_on && (
                        <div className="text-xs text-muted-foreground">
                          from {p.start_on}
                          {p.end_on ? ` to ${p.end_on}` : ""}
                        </div>
                      )}
                    </td>
                    <td className="p-3">{fmtMoney(total)}</td>
                    <td className="p-3">{fmtMoney(p.given_cents)}</td>
                    <td className="p-3">
                      <div className="h-2 w-28 overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-primary" style={{ width: `${ppct}%` }} />
                      </div>
                      <div className="text-xs text-muted-foreground">{ppct}%</div>
                    </td>
                    <td className="p-3 text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        title="Remove pledge"
                        onClick={async () => {
                          if (!confirm("Remove this pledge?")) return;
                          try {
                            await remove({ data: { id: p.id } });
                            refresh();
                          } catch (e) {
                            toast.error(e instanceof Error ? e.message : "Could not remove");
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a pledge</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="relative">
              <Label htmlFor="p-who">Who</Label>
              <Input
                id="p-who"
                className="mt-1"
                placeholder="Search contacts, or type a name"
                value={picked ? `${picked.first_name} ${picked.last_name ?? ""}`.trim() : term}
                onChange={(e) => {
                  setPicked(null);
                  setTerm(e.target.value);
                }}
                autoFocus
              />
              {results.length > 0 && !picked && (
                <ul className="absolute z-10 mt-1 w-full divide-y divide-border rounded-md border border-border bg-popover shadow">
                  {results.map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-accent/40"
                        onClick={() => {
                          setPicked(r);
                          setResults([]);
                        }}
                      >
                        <span>
                          {r.first_name} {r.last_name}
                        </span>
                        <span className="text-xs text-muted-foreground">{r.email}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="p-amount">Amount (USD)</Label>
                <Input
                  id="p-amount"
                  className="mt-1"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="p-freq">Frequency</Label>
                <select
                  id="p-freq"
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as PledgeFrequency)}
                >
                  {(Object.keys(PLEDGE_FREQUENCY_LABELS) as PledgeFrequency[]).map((f) => (
                    <option key={f} value={f}>
                      {PLEDGE_FREQUENCY_LABELS[f]}
                    </option>
                  ))}
                </select>
              </div>
              {frequency !== "one_time" && (
                <>
                  <div>
                    <Label htmlFor="p-start">Starts</Label>
                    <Input
                      id="p-start"
                      type="date"
                      className="mt-1"
                      value={startOn}
                      onChange={(e) => setStartOn(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="p-end">Ends (defaults to campaign end)</Label>
                    <Input
                      id="p-end"
                      type="date"
                      className="mt-1"
                      value={endOn}
                      onChange={(e) => setEndOn(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={onSave} disabled={busy || (!picked && !term.trim())}>
              {busy ? "Saving…" : "Save pledge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
