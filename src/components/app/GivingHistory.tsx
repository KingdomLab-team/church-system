import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Heart, Download, Mail, Eye, Repeat, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { getMyGivingStatement, createBillingPortalSession } from "@/utils/giving.functions";
import { sendDonationReceipt, getDonationReceiptHtml } from "@/utils/receipts.functions";
import { getMyPledges } from "@/utils/giving-batches.functions";
import { PLEDGE_FREQUENCY_LABELS, campaignPercent, pledgeTotalCents } from "@/lib/giving-batches";
import {
  DONATION_STATUS_LABELS,
  countsTowardGiving,
  donationStatus,
  fmtMoney,
  givingYears,
  settledOnly,
  summarizeYear,
  ytdTotal,
} from "@/lib/giving";
import { downloadGivingStatement } from "@/lib/giving-statement-pdf";
import { EmptyState, ListSkeleton, SectionTitle } from "@/components/app/AppPage";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";

/** Mobile giving history: totals, per-gift receipts, year statements, manage recurring. */
export function GivingHistory() {
  const { user } = useAuth();
  const fetchStatement = useServerFn(getMyGivingStatement);
  const portal = useServerFn(createBillingPortalSession);
  const sendReceipt = useServerFn(sendDonationReceipt);
  const getHtml = useServerFn(getDonationReceiptHtml);
  const [preview, setPreview] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["app", "giving", "mine", user?.id],
    queryFn: () => fetchStatement(),
    staleTime: 60_000,
  });
  const fetchPledges = useServerFn(getMyPledges);
  const pledgesQ = useQuery({
    queryKey: ["app", "giving", "pledges", user?.id],
    queryFn: () => fetchPledges(),
    staleTime: 60_000,
    enabled: Boolean(user),
  });
  const campaigns = pledgesQ.data?.campaigns ?? [];
  const rows = useMemo(() => q.data?.donations ?? [], [q.data]);
  const years = useMemo(() => givingYears(rows), [rows]);
  const hasRecurring = rows.some((r) => r.is_recurring);

  const openPortal = useMutation({
    mutationFn: () => portal(),
    onSuccess: (r) => {
      if (!r.ok) return toast.error("Couldn't open the giving portal", { description: r.error });
      window.location.href = r.url;
    },
  });

  async function view(id: string) {
    const r = await getHtml({ data: { donation_id: id } }).catch(() => null);
    if (!r || !r.ok || !("html" in r)) return toast.error("Could not load the receipt");
    setPreview(r.html);
  }
  async function email(id: string) {
    const r = await sendReceipt({ data: { donation_id: id, force: true } }).catch(() => null);
    if (r?.ok) toast.success("Receipt emailed");
    else
      toast.error(
        r && "reason" in r && r.reason === "no_email"
          ? "No email on file"
          : "Could not send the receipt",
      );
  }

  if (q.isPending) return <ListSkeleton rows={3} height="h-20" />;
  const campaignsBlock =
    campaigns.length > 0 ? (
      <>
        <SectionTitle>Campaigns</SectionTitle>
        <ul className="space-y-3">
          {campaigns.map((c) => {
            const pct = campaignPercent(c.raised_cents, c.goal_cents);
            const pledgeTotal = c.my_pledge ? pledgeTotalCents(c.my_pledge, c) : 0;
            const myPct = pledgeTotal ? campaignPercent(c.my_given_cents, pledgeTotal) : 0;
            return (
              <li key={c.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="font-medium">{c.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {fmtMoney(c.raised_cents)} of {fmtMoney(c.goal_cents)} · {pct}%
                  </div>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-gold" style={{ width: `${pct}%` }} />
                </div>
                {c.my_pledge ? (
                  <div className="mt-3 text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span>
                        Your pledge: {fmtMoney(c.my_pledge.amount_cents)}{" "}
                        {PLEDGE_FREQUENCY_LABELS[c.my_pledge.frequency].toLowerCase()}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {fmtMoney(c.my_given_cents)} of {fmtMoney(pledgeTotal)} · {myPct}%
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-primary" style={{ width: `${myPct}%` }} />
                    </div>
                  </div>
                ) : c.my_given_cents > 0 ? (
                  <div className="mt-2 text-xs text-muted-foreground">
                    You have given {fmtMoney(c.my_given_cents)} toward this.
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </>
    ) : null;
  if (rows.length === 0) {
    return (
      <div>
        <EmptyState
          icon={Heart}
          title="No gifts on file yet"
          body="When you give, your receipts and statements appear here."
        />
        {campaignsBlock}
      </div>
    );
  }
  const donorName = user?.email ?? "";

  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            This year
          </div>
          <div className="font-display text-2xl text-primary">{fmtMoney(ytdTotal(rows))}</div>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            All time
          </div>
          <div className="font-display text-2xl text-primary">
            {/* Settled gifts only. A total that includes a bank transfer which
                later bounced is a number the giver would take to their
                accountant. */}
            {fmtMoney(settledOnly(rows).reduce((s, r) => s + r.amount_cents, 0))}
          </div>
        </div>
      </div>

      {hasRecurring && (
        <Button
          className="mt-4 h-12 w-full"
          variant="outline"
          disabled={openPortal.isPending}
          onClick={() => openPortal.mutate()}
        >
          <Repeat className="mr-2 h-4 w-4" /> Manage or cancel my recurring gift{" "}
          <ExternalLink className="ml-2 h-3.5 w-3.5" />
        </Button>
      )}

      {campaignsBlock}

      <SectionTitle>Statements</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {years.map((y) => (
          <Button
            key={y}
            variant="outline"
            className="h-11"
            onClick={() => q.data && downloadGivingStatement(rows, y, q.data.church, donorName)}
          >
            <Download className="mr-2 h-4 w-4" /> {y} statement ·{" "}
            {fmtMoney(summarizeYear(rows, y).total_cents)}
          </Button>
        ))}
      </div>

      <SectionTitle>Gifts</SectionTitle>
      <ul className="overflow-hidden rounded-2xl border border-border bg-card">
        {rows.map((d) => (
          <li key={d.id} className="border-b border-border p-4 last:border-0">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div
                  className={
                    countsTowardGiving(d) ? "font-medium" : "font-medium text-muted-foreground"
                  }
                >
                  {fmtMoney(d.amount_cents)}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {new Date(d.donated_at).toLocaleDateString()} · {d.fund} ·{" "}
                  {d.is_recurring ? "Recurring" : "One-time"}
                </div>
                {/* A bank transfer takes days, and can fail afterwards. Saying
                    so here is the difference between a giver waiting patiently
                    and a giver ringing the office. */}
                {donationStatus(d) === "pending" && (
                  <div className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                    {DONATION_STATUS_LABELS.pending} — bank transfers take a few days to clear. Your
                    receipt is issued once it does.
                  </div>
                )}
                {donationStatus(d) === "failed" && (
                  <div className="mt-1 text-xs text-destructive">
                    This gift did not go through
                    {d.failure_reason ? ` (${d.failure_reason})` : ""}. Nothing was taken from your
                    account.
                  </div>
                )}
              </div>
              {/* No receipt for money that has not arrived: a receipt is a tax
                  document, and one issued early is a problem for the giver. */}
              {countsTowardGiving(d) && (
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    aria-label="View receipt"
                    onClick={() => void view(d.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-primary hover:bg-accent"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Email receipt"
                    onClick={() => void email(d.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-primary hover:bg-accent"
                  >
                    <Mail className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Drawer open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DrawerContent className="max-h-[92dvh]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Receipt</DrawerTitle>
            <DrawerDescription>
              Use your browser&apos;s share or print option to save it.
            </DrawerDescription>
          </DrawerHeader>
          {preview && (
            <iframe
              title="Receipt"
              srcDoc={preview}
              sandbox=""
              className="h-[70vh] w-full bg-white"
            />
          )}
        </DrawerContent>
      </Drawer>
    </div>
  );
}
