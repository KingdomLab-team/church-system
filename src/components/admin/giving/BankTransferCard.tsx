import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Landmark } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

const SETTING_KEY = "stripe.allow_bank_transfer";

/**
 * Admin → Giving → Bank transfer (ACH).
 *
 * Off until a church deliberately turns it on, and the copy says why: a Stripe
 * account that has not enabled bank transfers rejects the whole Checkout
 * session, so switching this on too early breaks online giving completely
 * rather than quietly offering one fewer option.
 */
export function BankTransferCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", SETTING_KEY)
        .maybeSingle();
      setEnabled((data?.value ?? "").trim().toLowerCase() === "true");
      setLoading(false);
    })();
  }, []);

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="flex items-center gap-2 font-display text-xl text-primary">
        <Landmark className="h-5 w-5" /> Bank transfer (ACH)
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Lets givers pay straight from their bank account instead of by card. The fee on a large gift
        is dramatically lower — on a $5,000 gift the difference is usually well over $100 — and
        larger donors often ask for it.
      </p>

      <div className="mt-4 flex items-start justify-between gap-4 rounded-lg border border-border p-3">
        <div className="min-w-0">
          <Label htmlFor="ach-enabled">Offer bank transfer at checkout</Label>
          <p className="mt-1 text-sm text-muted-foreground">
            Only for one-off gifts. Recurring giving stays card-only, because a recurring bank
            transfer needs an authorisation step this product does not have — half-supporting it
            would produce monthly gifts that silently stop.
          </p>
        </div>
        <Switch
          id="ach-enabled"
          checked={enabled}
          disabled={readOnly || loading || saving}
          onCheckedChange={async (next) => {
            setSaving(true);
            const { error } = await supabase.from("app_settings").upsert({
              key: SETTING_KEY,
              value: next ? "true" : "false",
              updated_by: user?.id,
            });
            setSaving(false);
            if (error) {
              toast.error("Could not save that", { description: error.message });
              return;
            }
            setEnabled(next);
            toast.success(next ? "Bank transfer is now offered" : "Bank transfer switched off");
          }}
        />
      </div>

      <div className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
        <p className="font-semibold">Before you turn this on</p>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5">
          <li>
            Enable <strong>ACH Direct Debit</strong> in your Stripe dashboard, under Settings →
            Payment methods. If Stripe has not approved it, turning this on here will stop online
            giving working at all.
          </li>
          <li>
            Add <code>payment_intent.succeeded</code> and <code>payment_intent.payment_failed</code>{" "}
            to your Stripe webhook. Those are what tell this site whether a transfer actually
            cleared.
          </li>
        </ol>
      </div>

      <div className="mt-4 text-sm text-muted-foreground">
        <p className="font-medium text-foreground">What changes once it is on</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5">
          <li>
            A bank transfer takes <strong>a few days to clear</strong>. Until it does, the gift
            shows as <em>Processing</em> — to the giver and to you.
          </li>
          <li>
            A transfer can <strong>fail after the fact</strong>, usually for insufficient funds. It
            is then marked as not having gone through.
          </li>
          <li>
            <strong>Year-end statements only count gifts that actually arrived.</strong> A pending
            or failed transfer is never included, because a statement claiming money the giver never
            gave is their tax problem, not just an inconvenience.
          </li>
        </ul>
      </div>
    </div>
  );
}
