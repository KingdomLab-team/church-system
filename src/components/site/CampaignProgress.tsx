import { useQuery } from "@tanstack/react-query";
import { Target } from "lucide-react";
import { fmtMoney } from "@/lib/giving";
import { campaignPercent } from "@/lib/giving-batches";
import { listPublicCampaigns } from "@/utils/giving-batches.functions";

/** Progress bars for campaigns the church marked public. Renders nothing when there are none. */
export function CampaignProgress({ className }: { className?: string }) {
  const q = useQuery({
    queryKey: ["public-campaigns"],
    queryFn: () => listPublicCampaigns(),
    staleTime: 60_000,
  });
  const campaigns = q.data?.campaigns ?? [];
  if (campaigns.length === 0) return null;
  return (
    <div className={className ?? "mb-6 rounded-2xl border border-border bg-card p-6"}>
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gold">
        <Target className="h-3.5 w-3.5" /> Campaigns
      </div>
      <ul className="space-y-4">
        {campaigns.map((c) => {
          const pct = campaignPercent(c.raised_cents, c.goal_cents);
          return (
            <li key={c.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-display text-lg text-primary">{c.name}</div>
                <div className="text-sm text-muted-foreground">
                  {fmtMoney(c.raised_cents)} of {fmtMoney(c.goal_cents)} · {pct}%
                </div>
              </div>
              {c.description && (
                <p className="mt-1 text-sm text-muted-foreground">{c.description}</p>
              )}
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-gold transition-[width]" style={{ width: `${pct}%` }} />
              </div>
              {c.ends_on && (
                <div className="mt-1 text-xs text-muted-foreground">
                  Through {new Date(`${c.ends_on}T00:00:00`).toLocaleDateString()}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
