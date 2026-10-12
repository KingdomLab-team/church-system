import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import {
  DONATION_STATUS_LABELS,
  countsTowardGiving,
  donationStatus,
  settledOnly,
} from "@/lib/giving";
import { useServerFn } from "@tanstack/react-start";
import { sendDonationReceipt } from "@/utils/receipts.functions";
import { getGivingStatus } from "@/utils/giving.functions";
import { recordManualGift } from "@/utils/giving-batches.functions";
import { BatchesCard } from "@/components/admin/giving/BatchesCard";
import { CampaignsCard } from "@/components/admin/giving/CampaignsCard";
import { BankTransferCard } from "@/components/admin/giving/BankTransferCard";
import { Download, Plus, Search, Settings2, Heart, AlertTriangle, Mail } from "lucide-react";

export const Route = createFileRoute("/admin/giving")({
  head: () => ({ meta: [{ title: "Giving · Admin" }] }),
  component: AdminGivingPage,
});

interface Donation {
  id: string;
  donor_name: string;
  donor_email: string | null;
  amount_cents: number;
  fund: string;
  is_recurring: boolean;
  payment_method: string | null;
  stripe_payment_intent_id: string | null;
  stripe_subscription_id: string | null;
  receipt_sent_at: string | null;
  notes: string | null;
  donated_at: string;
  status?: string | null;
  failure_reason?: string | null;
}

const PER_PAGE = 25;

function fmt(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

function AdminGivingPage() {
  const sendReceipt = useServerFn(sendDonationReceipt);
  const fetchGivingStatus = useServerFn(getGivingStatus);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [funds, setFunds] = useState<string[]>([
    "General Fund",
    "Missions",
    "Building Fund",
    "Benevolence",
  ]);
  const [loading, setLoading] = useState(true);
  const [stripeConfigured, setStripeConfigured] = useState<boolean | null>(null);

  // filters
  const [range, setRange] = useState<"30" | "90" | "ytd" | "all">("ytd");
  const [fundFilter, setFundFilter] = useState<string>("all");
  const [type, setType] = useState<"all" | "recurring" | "one_time">("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  async function load() {
    setLoading(true);
    const { data } = await supabase
      .from("donations")
      .select("*")
      .order("donated_at", { ascending: false })
      .limit(2000);
    setDonations((data as Donation[]) ?? []);
    const { data: fundsRow } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", "giving.funds")
      .maybeSingle();
    if (fundsRow?.value) {
      try {
        setFunds(JSON.parse(fundsRow.value));
      } catch {
        /* keep default */
      }
    }
    const status = await fetchGivingStatus().catch(() => ({ enabled: false }));
    setStripeConfigured(Boolean(status?.enabled));
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    let list = donations;
    const now = new Date();
    if (range !== "all") {
      let cutoff: number;
      if (range === "ytd") cutoff = new Date(now.getFullYear(), 0, 1).getTime();
      else cutoff = Date.now() - Number(range) * 86400000;
      list = list.filter((d) => +new Date(d.donated_at) >= cutoff);
    }
    if (fundFilter !== "all") list = list.filter((d) => d.fund === fundFilter);
    if (type !== "all")
      list = list.filter((d) => (type === "recurring" ? d.is_recurring : !d.is_recurring));
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      list = list.filter(
        (d) =>
          d.donor_name.toLowerCase().includes(s) || (d.donor_email ?? "").toLowerCase().includes(s),
      );
    }
    return list;
  }, [donations, range, fundFilter, type, q]);

  const metrics = useMemo(() => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
    // Only money that actually arrived. A pending bank transfer has not been
    // given yet and a failed one never will be, so neither belongs in a figure
    // a church reads as "what we received" — they are reported separately below.
    const settled = settledOnly(donations);
    const total = settled.reduce((s, d) => s + d.amount_cents, 0);
    const thisMonth = settled
      .filter((d) => +new Date(d.donated_at) >= monthStart)
      .reduce((s, d) => s + d.amount_cents, 0);
    const lastMonth = settled
      .filter((d) => {
        const t = +new Date(d.donated_at);
        return t >= lastMonthStart && t < monthStart;
      })
      .reduce((s, d) => s + d.amount_cents, 0);
    const recurring = new Set(
      settled.filter((d) => d.is_recurring).map((d) => d.donor_email ?? d.donor_name),
    ).size;
    const avg = settled.length ? Math.round(total / settled.length) : 0;
    const pending = donations.filter((d) => donationStatus(d) === "pending");
    const failed = donations.filter((d) => donationStatus(d) === "failed");
    return {
      total,
      thisMonth,
      lastMonth,
      recurring,
      avg,
      pendingCents: pending.reduce((s, d) => s + d.amount_cents, 0),
      pendingCount: pending.length,
      failedCount: failed.length,
    };
  }, [donations]);

  const fundTotalsYtd = useMemo(() => {
    const ytd = new Date(new Date().getFullYear(), 0, 1).getTime();
    const ytdDonations = settledOnly(donations).filter((d) => +new Date(d.donated_at) >= ytd);
    const total = ytdDonations.reduce((s, d) => s + d.amount_cents, 0) || 1;
    return funds.map((f) => {
      const sum = ytdDonations.filter((d) => d.fund === f).reduce((s, d) => s + d.amount_cents, 0);
      return { fund: f, sum, pct: Math.round((sum / total) * 100) };
    });
  }, [donations, funds]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const pageRows = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  useEffect(() => {
    setPage(1);
  }, [range, fundFilter, type, q]);

  function exportCsv() {
    const rows = [
      [
        "Date",
        "Donor",
        "Email",
        "Amount",
        "Fund",
        "Type",
        "Method",
        "Stripe Charge",
        "Receipt Sent",
        "Status",
      ],
      ...filtered.map((d) => [
        new Date(d.donated_at).toISOString(),
        d.donor_name,
        d.donor_email ?? "",
        (d.amount_cents / 100).toFixed(2),
        d.fund,
        d.is_recurring ? "Recurring" : "One-time",
        d.payment_method ?? "",
        d.stripe_payment_intent_id ?? "",
        d.receipt_sent_at ?? "",
        DONATION_STATUS_LABELS[donationStatus(d)],
      ]),
    ];
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `donations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-primary">Giving</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Donations, funds, donors, and CSV export.
          </p>
        </div>
        <div className="flex gap-2">
          <FundsManagerDialog
            funds={funds}
            onSaved={(f) => {
              setFunds(f);
            }}
          />
          <AddGiftDialog funds={funds} onSaved={() => void load()} sendReceipt={sendReceipt} />
        </div>
      </div>

      {stripeConfigured === false && (
        <div className="mt-4 flex items-start gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" />
          <div>
            Stripe isn't configured yet. Add your Stripe secret key in{" "}
            <a className="underline" href="/admin/settings">
              Settings
            </a>{" "}
            to accept online gifts. You can still record manual gifts (cash/check) above.
          </div>
        </div>
      )}

      {/* Metrics */}
      <div className="mt-6 grid gap-3 md:grid-cols-5">
        <Metric label="Total received" value={fmt(metrics.total)} />
        <Metric label="This month" value={fmt(metrics.thisMonth)} />
        <Metric label="Last month" value={fmt(metrics.lastMonth)} />
        <Metric label="Recurring donors" value={String(metrics.recurring)} />
        <Metric label="Average gift" value={fmt(metrics.avg)} />
      </div>

      {/* Bank transfers in flight. Kept out of the totals above on purpose, and
          said out loud here so nobody thinks the figures are simply wrong. */}
      {(metrics.pendingCount > 0 || metrics.failedCount > 0) && (
        <div className="mt-3 rounded-md border border-border bg-muted/40 p-3 text-sm">
          {metrics.pendingCount > 0 && (
            <div>
              <strong>{fmt(metrics.pendingCents)}</strong> from {metrics.pendingCount} bank transfer
              {metrics.pendingCount === 1 ? "" : "s"} is still clearing, and is not counted above
              until it arrives.
            </div>
          )}
          {metrics.failedCount > 0 && (
            <div className={metrics.pendingCount > 0 ? "mt-1" : undefined}>
              {metrics.failedCount} gift{metrics.failedCount === 1 ? "" : "s"} did not go through.
              Filter below to see which — the giver usually does not know.
            </div>
          )}
        </div>
      )}

      {/* Funds */}
      <div className="mt-6 rounded-xl border border-border bg-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-primary">Funds breakdown (YTD)</h2>
        </div>
        <div className="space-y-3">
          {fundTotalsYtd.map((f) => (
            <div key={f.fund}>
              <div className="flex justify-between text-sm">
                <span className="font-medium">{f.fund}</span>
                <span className="text-muted-foreground">
                  {fmt(f.sum)} · {f.pct}%
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-gold" style={{ width: `${f.pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <BatchesCard />
      <CampaignsCard funds={funds} />
      <div className="mt-6">
        <BankTransferCard />
      </div>

      {/* Filters */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search donor name or email…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <Select value={range} onValueChange={(v) => setRange(v as typeof range)}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="30">Last 30 days</SelectItem>
            <SelectItem value="90">Last 90 days</SelectItem>
            <SelectItem value="ytd">Year to date</SelectItem>
            <SelectItem value="all">All time</SelectItem>
          </SelectContent>
        </Select>
        <Select value={fundFilter} onValueChange={setFundFilter}>
          <SelectTrigger className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All funds</SelectItem>
            {funds.map((f) => (
              <SelectItem key={f} value={f}>
                {f}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All gifts</SelectItem>
            <SelectItem value="recurring">Recurring</SelectItem>
            <SelectItem value="one_time">One-time</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={exportCsv}>
          <Download className="mr-2 h-4 w-4" />
          CSV
        </Button>
      </div>

      {/* Table */}
      <div className="mt-4 rounded-xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Donor</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Fund</th>
                <th className="p-3">Type</th>
                <th className="p-3">Method</th>
                <th className="p-3">Receipt</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-muted-foreground">
                    Loading…
                  </td>
                </tr>
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-muted-foreground">
                    <Heart className="mx-auto mb-2 h-6 w-6 opacity-40" />
                    No donations recorded yet.
                  </td>
                </tr>
              ) : (
                pageRows.map((d) => (
                  <tr key={d.id} className="border-b border-border/60 last:border-0">
                    <td className="p-3 whitespace-nowrap">
                      {new Date(d.donated_at).toLocaleDateString()}
                    </td>
                    <td className="p-3">
                      <div className="font-medium">{d.donor_name}</div>
                      {d.donor_email && (
                        <div className="text-xs text-muted-foreground">{d.donor_email}</div>
                      )}
                    </td>
                    <td className="p-3 font-medium">
                      <span className={countsTowardGiving(d) ? undefined : "text-muted-foreground"}>
                        {fmt(d.amount_cents)}
                      </span>
                      {!countsTowardGiving(d) && (
                        <div className="mt-0.5">
                          <Badge
                            variant={donationStatus(d) === "failed" ? "destructive" : "secondary"}
                          >
                            {DONATION_STATUS_LABELS[donationStatus(d)]}
                          </Badge>
                          {d.failure_reason && (
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {d.failure_reason}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-3">{d.fund}</td>
                    <td className="p-3">
                      {d.is_recurring ? (
                        <Badge>Recurring</Badge>
                      ) : (
                        <Badge variant="outline">One-time</Badge>
                      )}
                    </td>
                    <td className="p-3 capitalize">{d.payment_method ?? "—"}</td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {d.receipt_sent_at ? new Date(d.receipt_sent_at).toLocaleDateString() : "—"}
                    </td>
                    <td className="p-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!d.donor_email}
                        title={
                          d.donor_email
                            ? d.receipt_sent_at
                              ? "Resend receipt"
                              : "Send receipt"
                            : "No email on file"
                        }
                        onClick={async () => {
                          const r = await sendReceipt({
                            data: { donation_id: d.id, force: true },
                          }).catch((e: Error) => ({
                            ok: false as const,
                            reason: "send_failed" as const,
                            error: e.message,
                          }));
                          if (r.ok) {
                            toast.success("Receipt sent");
                            void load();
                          } else if (r.reason === "not_configured")
                            toast.error("Resend isn't configured in Settings");
                          else if (r.reason === "no_email") toast.error("No donor email on file");
                          else toast.error(("error" in r && r.error) || "Failed to send receipt");
                        }}
                      >
                        <Mail className="mr-1 h-3.5 w-3.5" />
                        {d.receipt_sent_at ? "Resend" : "Send"}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <div className="text-muted-foreground">
            Page {page} of {totalPages}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl text-primary">{value}</div>
    </div>
  );
}

function AddGiftDialog({
  funds,
  onSaved,
  sendReceipt,
}: {
  funds: string[];
  onSaved: () => void;
  sendReceipt: ReturnType<typeof useServerFn<typeof sendDonationReceipt>>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const record = useServerFn(recordManualGift);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const amount = Math.round(Number(fd.get("amount")) * 100);
    if (!amount || amount <= 0) return toast.error("Enter an amount");
    const donorEmailVal = String(fd.get("donor_email") || "").trim();
    if (donorEmailVal && !isLikelyEmail(donorEmailVal)) return toast.error(EMAIL_ERROR);
    setBusy(true);
    // Server-side so the gift is linked to the donor's account (by email) and
    // therefore reaches their giving history and year-end statement.
    let inserted: { id: string; donor_email: string | null; linkedToAccount: boolean };
    try {
      inserted = await record({
        data: {
          donor_name: String(fd.get("donor_name") || "").trim(),
          donor_email: donorEmailVal || null,
          amount_cents: amount,
          fund: String(fd.get("fund") || funds[0]),
          payment_method: String(fd.get("payment_method") || "cash") as
            | "cash"
            | "check"
            | "card"
            | "ach"
            | "other",
          check_number: String(fd.get("check_number") || "") || null,
          donated_at: String(fd.get("donated_at") || new Date().toISOString().slice(0, 10)),
          notes: String(fd.get("notes") || "") || null,
        },
      });
    } catch (err) {
      setBusy(false);
      return toast.error(err instanceof Error ? err.message : "Could not record gift");
    }
    setBusy(false);
    toast.success(
      inserted.linkedToAccount
        ? "Gift recorded and linked to the donor's account"
        : "Gift recorded",
    );
    setOpen(false);
    onSaved();
    if (inserted?.donor_email) {
      const r = await sendReceipt({ data: { donation_id: inserted.id } }).catch((e: Error) => ({
        ok: false as const,
        reason: "send_failed" as const,
        error: e.message,
      }));
      if (r.ok) toast.success("Receipt emailed to donor");
      else if (r.reason === "not_configured")
        toast.message("Receipt not sent — Resend isn't configured in Settings.");
      else if (r.reason !== "already_sent") toast.error("Receipt could not be sent");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          Add gift
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a manual gift</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Donor name</Label>
              <Input name="donor_name" required />
            </div>
            <div>
              <Label>Email</Label>
              <Input name="donor_email" type="email" />
            </div>
            <div>
              <Label>Amount (USD)</Label>
              <Input name="amount" type="number" step="0.01" required />
            </div>
            <div>
              <Label>Date</Label>
              <Input
                name="donated_at"
                type="date"
                defaultValue={new Date().toISOString().slice(0, 10)}
              />
            </div>
            <div>
              <Label>Fund</Label>
              <select
                name="fund"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {funds.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <Label>Method</Label>
              <select
                name="payment_method"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="cash">Cash</option>
                <option value="check">Check</option>
                <option value="card">Card</option>
                <option value="ach">ACH</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <Label>Check # (optional)</Label>
              <Input name="check_number" />
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea name="notes" rows={2} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save gift"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function FundsManagerDialog({
  funds,
  onSaved,
}: {
  funds: string[];
  onSaved: (f: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<string[]>(funds);
  useEffect(() => {
    setList(funds);
  }, [funds, open]);

  async function save() {
    const cleaned = list.map((s) => s.trim()).filter(Boolean);
    const { error } = await supabase.from("app_settings").upsert({
      key: "giving.funds",
      value: JSON.stringify(cleaned),
    });
    if (error) return toast.error(error.message);
    toast.success("Funds updated");
    onSaved(cleaned);
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Settings2 className="mr-2 h-4 w-4" />
          Manage funds
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Funds</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          {list.map((f, i) => (
            <div key={i} className="flex gap-2">
              <Input
                value={f}
                onChange={(e) => {
                  const next = [...list];
                  next[i] = e.target.value;
                  setList(next);
                }}
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setList(list.filter((_, idx) => idx !== i))}
              >
                Remove
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setList([...list, ""])}>
            <Plus className="mr-1 h-3 w-3" />
            Add fund
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
