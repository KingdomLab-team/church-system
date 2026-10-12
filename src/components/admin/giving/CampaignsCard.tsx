import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Pencil, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fmtMoney, parseDollarsToCents } from "@/lib/giving";
import { campaignPercent } from "@/lib/giving-batches";
import { listCampaigns, saveCampaign, type CampaignRow } from "@/utils/giving-batches.functions";

type Form = {
  id?: string;
  name: string;
  description: string;
  fund: string;
  goal: string;
  starts_on: string;
  ends_on: string;
  is_public: boolean;
  active: boolean;
};

export function CampaignsCard({ funds }: { funds: string[] }) {
  const queryClient = useQueryClient();
  const save = useServerFn(saveCampaign);
  const q = useQuery({
    queryKey: ["admin", "giving", "campaigns"],
    queryFn: () => listCampaigns(),
  });
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);

  function openNew() {
    setForm({
      name: "",
      description: "",
      fund: funds[0] ?? "General Fund",
      goal: "",
      starts_on: "",
      ends_on: "",
      is_public: false,
      active: true,
    });
  }
  function openEdit(c: CampaignRow) {
    setForm({
      id: c.id,
      name: c.name,
      description: c.description ?? "",
      fund: c.fund,
      goal: (c.goal_cents / 100).toFixed(2),
      starts_on: c.starts_on ?? "",
      ends_on: c.ends_on ?? "",
      is_public: c.is_public,
      active: c.active,
    });
  }

  async function onSave() {
    if (!form) return;
    const goal = parseDollarsToCents(form.goal);
    if (!goal || goal <= 0) return toast.error("Enter a goal amount");
    setBusy(true);
    try {
      await save({
        data: {
          id: form.id,
          name: form.name.trim(),
          description: form.description.trim() || null,
          fund: form.fund,
          goal_cents: goal,
          starts_on: form.starts_on || null,
          ends_on: form.ends_on || null,
          is_public: form.is_public,
          active: form.active,
        },
      });
      toast.success("Campaign saved");
      setForm(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "giving", "campaigns"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save campaign");
    } finally {
      setBusy(false);
    }
  }

  const campaigns = q.data?.campaigns ?? [];
  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-primary">Campaigns & pledges</h2>
          <p className="text-xs text-muted-foreground">
            A goal for a fund over a period. Gifts to that fund count automatically; pledges track
            commitments.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={openNew}>
          <Plus className="mr-1 h-4 w-4" /> New campaign
        </Button>
      </div>
      {q.isLoading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : campaigns.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No campaigns yet.
        </div>
      ) : (
        <ul className="space-y-3">
          {campaigns.map((c) => {
            const pct = campaignPercent(c.raised_cents, c.goal_cents);
            return (
              <li key={c.id} className={c.active ? "" : "opacity-60"}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2">
                    <Link
                      to="/admin/giving-campaigns/$campaignId"
                      params={{ campaignId: c.id }}
                      className="font-medium text-primary hover:underline"
                    >
                      {c.name}
                    </Link>
                    {c.is_public && (
                      <Globe
                        className="h-3.5 w-3.5 text-muted-foreground"
                        aria-label="Shown on the Give page"
                      />
                    )}
                    {!c.active && <span className="text-xs text-muted-foreground">(inactive)</span>}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      title="Edit"
                      onClick={() => openEdit(c)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <span className="text-muted-foreground">
                    {fmtMoney(c.raised_cents)} of {fmtMoney(c.goal_cents)} · {pct}% ·{" "}
                    {c.pledge_count} pledge{c.pledge_count === 1 ? "" : "s"} (
                    {fmtMoney(c.pledged_cents)})
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-gold" style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={form !== null} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Edit campaign" : "New campaign"}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="c-name">Name</Label>
                <Input
                  id="c-name"
                  className="mt-1"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="New roof"
                />
              </div>
              <div>
                <Label htmlFor="c-desc">Description (optional)</Label>
                <Textarea
                  id="c-desc"
                  className="mt-1"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="c-fund">Fund</Label>
                  <select
                    id="c-fund"
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={form.fund}
                    onChange={(e) => setForm({ ...form, fund: e.target.value })}
                  >
                    {funds.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="c-goal">Goal (USD)</Label>
                  <Input
                    id="c-goal"
                    className="mt-1"
                    inputMode="decimal"
                    value={form.goal}
                    onChange={(e) => setForm({ ...form, goal: e.target.value })}
                    placeholder="50,000"
                  />
                </div>
                <div>
                  <Label htmlFor="c-start">Starts</Label>
                  <Input
                    id="c-start"
                    type="date"
                    className="mt-1"
                    value={form.starts_on}
                    onChange={(e) => setForm({ ...form, starts_on: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="c-end">Ends</Label>
                  <Input
                    id="c-end"
                    type="date"
                    className="mt-1"
                    value={form.ends_on}
                    onChange={(e) => setForm({ ...form, ends_on: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="c-public">Show progress on the public Give page</Label>
                <Switch
                  id="c-public"
                  checked={form.is_public}
                  onCheckedChange={(v) => setForm({ ...form, is_public: v })}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label htmlFor="c-active">Active</Label>
                <Switch
                  id="c-active"
                  checked={form.active}
                  onCheckedChange={(v) => setForm({ ...form, active: v })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={onSave} disabled={busy || !form?.name.trim()}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
