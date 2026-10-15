import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { Heart, Clock } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { getGivingStatus, createGivingCheckout } from "@/utils/giving.functions";
import { seoLinks, faqJsonLd, type QA } from "@/lib/seo";
import { FaqSection } from "@/components/site/FaqSection";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { CampaignProgress } from "@/components/site/CampaignProgress";
import { useFeatures } from "@/hooks/useFeatures";
import { DEMO_GIVING_NOTICE } from "@/lib/demo";

// Starter giving FAQ — generic, church-editable copy. Shared between the visible
// accordion and the FAQPage JSON-LD so the structured data matches the page.
const GIVE_FAQ: QA[] = [
  {
    question: "Is online giving secure?",
    answer:
      "Yes. Online gifts are processed through a PCI-compliant payment provider (Stripe). We never see or store your card details.",
  },
  {
    question: "Will I get a receipt for tax purposes?",
    answer:
      "Yes. A receipt is emailed to you after each gift, and gifts are tax-deductible to the extent allowed by law.",
  },
  {
    question: "Can I set up a recurring gift?",
    answer:
      'Yes. Check the "recurring monthly gift" option before you give to set up an automatic monthly contribution. You can change or cancel it at any time.',
  },
  {
    question: "Can I choose what my gift supports?",
    answer:
      "Yes. Use the fund selector to designate your gift — for example to the General Fund, Missions, Building Fund, or Benevolence.",
  },
  {
    question: "What if I'd rather not give online?",
    answer:
      "You're always welcome to give in person on Sunday or mail a check to the church office. Every gift is appreciated.",
  },
];

export const Route = createFileRoute("/give")({
  head: () => ({
    meta: [
      { title: "Give" },
      {
        name: "description",
        content: "Support the ministry of our church through secure online giving.",
      },
      { property: "og:title", content: "Give" },
      { property: "og:description", content: "Secure online tithes and offerings." },
      ...seoLinks("/give").meta,
    ],
    links: seoLinks("/give").links,
    scripts: [{ type: "application/ld+json", children: JSON.stringify(faqJsonLd(GIVE_FAQ)) }],
  }),
  component: GivePage,
});

const amounts = [25, 50, 100, 250];
const funds = ["General Fund", "Missions", "Building Fund", "Benevolence"];

function GivePage() {
  const church = useChurchSettings();
  const [amount, setAmount] = useState<number | "">(50);
  const [custom, setCustom] = useState("");
  const [fund, setFund] = useState(funds[0]);
  const [recurring, setRecurring] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const { demo } = useFeatures();
  const [bankTransfer, setBankTransfer] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fetchStatus = useServerFn(getGivingStatus);
  const startCheckout = useServerFn(createGivingCheckout);

  useEffect(() => {
    let cancelled = false;
    void fetchStatus()
      .then((r) => {
        if (cancelled) return;
        setEnabled(r.enabled);
        setBankTransfer(r.bankTransfer);
      })
      .catch(() => {
        if (!cancelled) setEnabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchStatus]);

  // Show a thank-you / cancelled notice when Stripe redirects back.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const status = new URLSearchParams(window.location.search).get("status");
    if (status === "success") {
      toast.success("Thank you for your generous gift!", {
        description: "A receipt will be emailed to you.",
      });
    } else if (status === "cancelled") {
      toast.info("Your gift was cancelled — no charge was made.");
    }
  }, []);

  const dollars = custom !== "" ? Number(custom) : typeof amount === "number" ? amount : 0;
  const amountCents = Math.round(dollars * 100);

  const onGive = async () => {
    if (!enabled) {
      if (demo) {
        toast.info(DEMO_GIVING_NOTICE.title, { description: DEMO_GIVING_NOTICE.body });
        return;
      }
      toast.info("Online giving is coming soon", {
        description:
          "We're finalizing our secure payment setup. In the meantime, please give in person on Sunday or mail a check to the church office. Thank you!",
      });
      return;
    }
    if (!amountCents || amountCents < 100) {
      toast.error("Please enter an amount of at least $1.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await startCheckout({ data: { amountCents, fund, recurring } });
      if (!res.ok) {
        toast.error("Could not start checkout", { description: res.error });
        return;
      }
      window.location.href = res.url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout failed");
    } finally {
      setSubmitting(false);
    }
  };

  const blocked = enabled === false;

  return (
    <PublicLayout>
      <PageHero pageKey="give" />

      <section className="mx-auto max-w-2xl px-4 py-16 md:px-6">
        {blocked && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-gold/40 bg-gold/10 p-5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold text-gold-foreground">
              <Clock className="h-5 w-5" />
            </span>
            <div>
              {demo ? (
                <>
                  <div className="font-display text-lg text-primary">
                    {DEMO_GIVING_NOTICE.title}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{DEMO_GIVING_NOTICE.body}</p>
                </>
              ) : (
                <>
                  <div className="font-display text-lg text-primary">
                    Online giving is coming soon
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    We're finalizing our secure payment setup. Until then, you can give in person on
                    Sunday morning or mail a check to the church office. Thank you for your
                    generosity.
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        <CampaignProgress />

        <div
          className={`rounded-2xl border border-border bg-card p-8 shadow-[var(--shadow-warm)] md:p-10 ${blocked ? "opacity-75" : ""}`}
        >
          <div className="mb-6 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-gold">
            <Heart className="h-3.5 w-3.5" /> Secure online giving
          </div>

          <fieldset disabled={blocked} className="contents">
            <div>
              <div id="give-amount-label" className="text-sm font-medium text-foreground">
                Choose an amount
              </div>
              <div
                role="group"
                aria-labelledby="give-amount-label"
                className="mt-3 grid grid-cols-4 gap-2"
              >
                {amounts.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => {
                      setAmount(a);
                      setCustom("");
                    }}
                    disabled={blocked}
                    aria-pressed={amount === a && !custom}
                    className={`rounded-md border px-3 py-3 text-sm font-medium transition-colors disabled:cursor-not-allowed ${
                      amount === a && !custom
                        ? "border-gold bg-gold text-gold-foreground"
                        : "border-border bg-background hover:border-gold/60"
                    }`}
                  >
                    ${a}
                  </button>
                ))}
              </div>
              <input
                type="number"
                aria-label="Custom amount"
                placeholder="Custom amount"
                value={custom}
                onChange={(e) => {
                  setCustom(e.target.value);
                  setAmount("");
                }}
                disabled={blocked}
                className="mt-3 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:border-gold focus:outline-none disabled:cursor-not-allowed"
              />
            </div>

            <div className="mt-6">
              <label htmlFor="give-fund" className="text-sm font-medium text-foreground">
                Designate to fund
              </label>
              <select
                id="give-fund"
                value={fund}
                onChange={(e) => setFund(e.target.value)}
                disabled={blocked}
                className="mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:cursor-not-allowed"
              >
                {funds.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>

            <label className="mt-6 flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={recurring}
                onChange={(e) => setRecurring(e.target.checked)}
                disabled={blocked}
                className="h-4 w-4 rounded border-input accent-gold"
              />
              Make this a recurring monthly gift
            </label>

            {/* The trade-off, at the point the giver chooses — not buried in a
                FAQ. Bank transfer is only offered on one-off gifts, so it is
                hidden once "monthly" is ticked rather than promising something
                the next screen will not show. */}
            {bankTransfer && !recurring && !blocked && (
              <p className="mt-4 rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
                On the next screen you can pay by <strong>card</strong> or straight from your{" "}
                <strong>bank account</strong>. A bank transfer costs the church far less in fees, so
                more of your gift reaches the ministry — it just takes a few days to clear instead
                of being instant.
              </p>
            )}
          </fieldset>

          <Button
            variant="hero"
            size="lg"
            className="mt-8 w-full"
            onClick={onGive}
            disabled={enabled === null || submitting}
          >
            {submitting
              ? "Redirecting to secure checkout…"
              : blocked
                ? demo
                  ? "Off in this demo"
                  : "Coming soon"
                : `Give ${custom ? `$${custom}` : amount ? `$${amount}` : ""} ${recurring ? "monthly" : ""}`.trim()}
          </Button>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            {church.name} is a 501(c)(3). All gifts are tax-deductible. A receipt will be emailed to
            you.
          </p>
        </div>
      </section>

      <FaqSection items={GIVE_FAQ} eyebrow="Giving" title="Giving questions" />
    </PublicLayout>
  );
}
