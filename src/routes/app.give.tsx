import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Heart, Clock, CheckCircle2, Repeat, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import {
  getGivingStatus,
  createGivingCheckout,
  createAppGivingCheckout,
} from "@/utils/giving.functions";
import {
  DEFAULT_FUNDS,
  GIVING_PRESETS_DOLLARS,
  fmtMoney,
  isValidGiftCents,
  parseDollarsToCents,
} from "@/lib/giving";
import { AppPageTitle } from "@/components/app/AppPage";
import { useFeatures } from "@/hooks/useFeatures";
import { DEMO_GIVING_NOTICE } from "@/lib/demo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

// Give tab: native amount + fund entry, one-time or monthly, then Stripe
// Checkout for the card itself (we never touch card data). Signed-in givers
// get their Stripe customer attached so saved cards appear; everyone lands
// back on an in-app confirmation.
export const Route = createFileRoute("/app/give")({
  head: () => ({ meta: [{ title: "Give" }] }),
  validateSearch: (s: Record<string, unknown>): { status?: "success" | "cancelled" } => ({
    ...(s.status === "success" || s.status === "cancelled" ? { status: s.status } : {}),
  }),
  component: GivePage,
});

function GivePage() {
  const { status } = Route.useSearch();
  const church = useChurchSettings();
  const { user } = useAuth();
  const fetchStatus = useServerFn(getGivingStatus);
  const publicCheckout = useServerFn(createGivingCheckout);
  const appCheckout = useServerFn(createAppGivingCheckout);
  const [preset, setPreset] = useState<number | null>(50);
  const [custom, setCustom] = useState("");
  const [fund, setFund] = useState(DEFAULT_FUNDS[0]);
  const [recurring, setRecurring] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const enabled = useQuery({
    queryKey: ["app", "giving", "status"],
    queryFn: () => fetchStatus(),
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (status === "cancelled") toast.info("No charge was made.");
  }, [status]);

  const { demo } = useFeatures();
  const cents = custom !== "" ? parseDollarsToCents(custom) : preset != null ? preset * 100 : null;
  const valid = isValidGiftCents(cents);

  async function give() {
    if (!valid) return toast.error("Enter an amount between $1 and $50,000.");
    setSubmitting(true);
    try {
      const res = user
        ? await appCheckout({ data: { amountCents: cents, fund, recurring } })
        : await publicCheckout({ data: { amountCents: cents, fund, recurring, returnTo: "app" } });
      if (!res.ok) return toast.error("Could not start checkout", { description: res.error });
      window.location.href = res.url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (status === "success") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600">
          <CheckCircle2 className="h-9 w-9" />
        </span>
        <h1 className="mt-5 font-display text-3xl text-primary">Thank you</h1>
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">
          Your gift to {church.name} went through. A receipt is on its way to your email.
        </p>
        <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
          {user && (
            <Button asChild className="h-12" variant="outline">
              <Link to="/app/giving">See my giving history</Link>
            </Button>
          )}
          <Button asChild className="h-12" variant="hero">
            <Link to="/app" search={{}}>
              Back to home
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const blocked = enabled.data && !enabled.data.enabled;

  return (
    <div>
      <AppPageTitle title="Give" subtitle={`Support the ministry of ${church.name}.`} />

      {enabled.isPending ? (
        <Skeleton className="h-80 w-full rounded-2xl" />
      ) : blocked ? (
        <div className="flex items-start gap-3 rounded-2xl border border-gold/40 bg-gold/10 p-5">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold text-gold-foreground">
            <Clock className="h-5 w-5" />
          </span>
          <div>
            <div className="font-display text-lg text-primary">
              {demo ? DEMO_GIVING_NOTICE.title : "Online giving is coming soon"}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {demo
                ? DEMO_GIVING_NOTICE.body
                : "Until then, you can give in person on Sunday or mail a check to the church office. Thank you for your generosity."}
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gold">
            <Heart className="h-3.5 w-3.5" /> Secure online giving
          </div>

          <fieldset>
            <legend className="text-sm font-medium">Amount</legend>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {GIVING_PRESETS_DOLLARS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    setPreset(a);
                    setCustom("");
                  }}
                  className={`h-12 rounded-xl border text-base font-medium ${
                    preset === a && !custom
                      ? "border-gold bg-gold text-gold-foreground"
                      : "border-border bg-background"
                  }`}
                >
                  ${a}
                </button>
              ))}
            </div>
            <div className="relative mt-2">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg text-muted-foreground">
                $
              </span>
              <input
                type="text"
                inputMode="decimal"
                aria-label="Custom amount"
                placeholder="Other amount"
                value={custom}
                onChange={(e) => {
                  setCustom(e.target.value);
                  setPreset(null);
                }}
                className="h-14 w-full rounded-xl border border-input bg-background pl-9 pr-4 text-xl focus:border-gold focus:outline-none"
              />
            </div>
          </fieldset>

          <div className="mt-4">
            <label htmlFor="give-fund" className="text-sm font-medium">
              Designate to
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {DEFAULT_FUNDS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFund(f)}
                  className={`h-12 rounded-xl border px-3 text-sm font-medium ${
                    fund === f
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Frequency">
            <button
              type="button"
              role="radio"
              aria-checked={!recurring}
              onClick={() => setRecurring(false)}
              className={`h-12 rounded-xl border text-sm font-medium ${!recurring ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"}`}
            >
              One time
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={recurring}
              onClick={() => setRecurring(true)}
              className={`inline-flex h-12 items-center justify-center gap-1.5 rounded-xl border text-sm font-medium ${recurring ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"}`}
            >
              <Repeat className="h-4 w-4" /> Monthly
            </button>
          </div>

          {/* Said here rather than in a FAQ: this is the moment the giver
              decides. Hidden on monthly, which stays card-only. */}
          {enabled.data?.bankTransfer && !recurring && (
            <p className="mt-3 rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
              You can pay by card or straight from your bank account. A bank transfer costs the
              church far less in fees, so more of your gift reaches the ministry — it takes a few
              days to clear rather than going through instantly.
            </p>
          )}

          <Button
            className="mt-5 h-14 w-full text-lg"
            variant="hero"
            disabled={!valid || submitting}
            onClick={() => void give()}
          >
            {submitting
              ? "Opening secure checkout…"
              : `Give ${valid ? fmtMoney(cents) : ""}${recurring ? " monthly" : ""}`}
          </Button>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Card details are entered on Stripe&apos;s secure page. {church.name} is a 501(c)(3);
            gifts are tax-deductible.
          </p>
        </div>
      )}

      {user && (
        <Link
          to="/app/giving"
          className="mt-4 flex items-center gap-3 rounded-2xl border border-border bg-card p-4 active:bg-accent/60"
        >
          <span className="flex-1 text-sm font-medium">
            My giving history, receipts &amp; statements
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
      )}
    </div>
  );
}
