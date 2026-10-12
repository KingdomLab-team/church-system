import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMemo, useState } from "react";
import { Coffee, MapPin, Users, Heart, Car, DoorOpen } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { seoLinks, faqJsonLd } from "@/lib/seo";
import { FaqSection } from "@/components/site/FaqSection";
import { useChurchSettings, useTemplate } from "@/hooks/useChurchSettings";

export const Route = createFileRoute("/visit")({
  head: () => ({
    meta: [
      { title: "Plan Your Visit" },
      {
        name: "description",
        content:
          "First time visiting? Here's what to expect — and how to let us know you're coming.",
      },
      { property: "og:title", content: "Plan Your Visit" },
      { property: "og:description", content: "We can't wait to meet you." },
      ...seoLinks("/visit").meta,
    ],
    links: seoLinks("/visit").links,
  }),
  component: VisitPage,
});

function VisitPage() {
  const church = useChurchSettings();
  const t = useTemplate();
  // Church-editable Visit content (Admin → Settings → Visit Page). The FAQ
  // feeds both the visible accordion and the FAQPage JSON-LD below, so the
  // structured data always matches what visitors read. The parking/entrances
  // block only renders once the church writes its own directions — showing
  // another building's directions would be worse than showing none.
  const { visitFaq, visitParking } = church.content;
  const faq = useMemo(
    () => visitFaq.map((q) => ({ question: t(q.question), answer: t(q.answer) })),
    [visitFaq, t],
  );
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const emailVal = String(fd.get("email") || "").trim();
    if (emailVal && !isLikelyEmail(emailVal)) return toast.error(EMAIL_ERROR);
    setSubmitting(true);
    const { error } = await supabase.from("contacts").insert({
      first_name: String(fd.get("first_name") || ""),
      last_name: String(fd.get("last_name") || ""),
      email: String(fd.get("email") || "") || null,
      phone: String(fd.get("phone") || "") || null,
      address: String(fd.get("address") || "") || null,
      notes: String(fd.get("notes") || "") || null,
      contact_type: "visitor",
      source: "connect_card",
    });
    setSubmitting(false);
    if (error) {
      toast.error("Couldn't submit — please try again.");
      return;
    }
    setDone(true);
    toast.success("Thank you — we'll be in touch!");
  };

  return (
    <PublicLayout>
      {/* SSR-rendered so crawlers see it in the initial HTML; body placement is
          valid for JSON-LD. Built from the same editable FAQ as the accordion. */}
      {faq.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(faq)) }}
        />
      )}
      <PageHero pageKey="visit" />

      <section className="mx-auto max-w-7xl px-4 py-16 md:px-6">
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Coffee,
              title: "A warm welcome",
              body: "Stop by the welcome table when you arrive — we'll help you get oriented.",
            },
            {
              icon: Heart,
              title: "Family friendly",
              body: "Children are welcome. Ask a greeter about programs for kids and students.",
            },
            {
              icon: Users,
              title: "Come as you are",
              body: "Casual to Sunday best — wear what's comfortable. All are welcome.",
            },
            {
              icon: MapPin,
              title: "Easy to find",
              body: `${church.address} — parking available on site.`,
            },
          ].map((p) => (
            <div key={p.title} className="rounded-xl border border-border bg-card p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gold/15 text-gold">
                <p.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-lg text-primary">{p.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{p.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Parking & Entrances — only rendered once the church has written its
          own directions in Admin → Settings → Visit Page. */}
      {(visitParking.imageUrl || visitParking.items.length > 0) && (
        <section className="mx-auto max-w-5xl px-4 pb-4 md:px-6">
          <div className="rounded-2xl border border-border bg-card p-8 shadow-sm md:p-10">
            <div className="text-xs font-semibold uppercase tracking-widest text-gold">
              Parking &amp; Entrances
            </div>
            <h2 className="mt-2 font-display text-3xl text-primary">
              Where to park &amp; how to get in
            </h2>
            {visitParking.imageUrl && (
              <div className="mt-6 overflow-hidden rounded-xl border border-border">
                <img
                  src={visitParking.imageUrl}
                  alt={`Map of ${church.name} showing parking areas`}
                  className="h-auto w-full"
                  loading="lazy"
                />
              </div>
            )}
            {visitParking.items.length > 0 && (
              <div className="mt-6 grid gap-6 md:grid-cols-2">
                {visitParking.items.map((item, i) => {
                  const Icon = i % 2 === 0 ? Car : DoorOpen;
                  const spanBoth =
                    visitParking.items.length % 2 === 1 && i === visitParking.items.length - 1;
                  return (
                    <div
                      key={item.title}
                      className={`flex items-start gap-3 ${spanBoth ? "md:col-span-2" : ""}`}
                    >
                      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-gold/15 text-gold">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="font-semibold text-primary">{t(item.title)}</div>
                        <p className="mt-1 text-sm text-muted-foreground">{t(item.body)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {faq.length > 0 && (
        <FaqSection items={faq} eyebrow="Before you come" title="First-visit questions" />
      )}

      <section className="mx-auto max-w-2xl px-4 pb-20 md:px-6">
        <div className="rounded-2xl border border-border bg-card p-8 shadow-[var(--shadow-warm)] md:p-10">
          <div className="text-xs font-semibold uppercase tracking-widest text-gold">
            Connect Card
          </div>
          <h2 className="mt-2 font-display text-3xl text-primary">Let us know you're coming</h2>
          <p className="mt-3 text-sm text-muted-foreground">
            We'll have a warm welcome waiting for you.
          </p>

          {done ? (
            <div className="mt-6 rounded-lg bg-accent/40 p-6 text-center">
              <h3 className="font-display text-xl text-primary">Thank you!</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                We'll see you soon. Watch your inbox for a hello from our team.
              </p>
            </div>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={onSubmit}>
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  aria-label="First name"
                  name="first_name"
                  required
                  placeholder="First name"
                />
                <Input aria-label="Last name" name="last_name" placeholder="Last name" />
              </div>
              <Input aria-label="Email" name="email" type="email" placeholder="Email" />
              <Input aria-label="Phone" name="phone" placeholder="Phone" />
              <Input aria-label="Address" name="address" placeholder="Address (optional)" />
              <Textarea
                aria-label="Notes"
                name="notes"
                placeholder="Anything we should know? (optional)"
                rows={3}
              />
              <Button
                type="submit"
                disabled={submitting}
                variant="hero"
                size="lg"
                className="w-full"
              >
                {submitting ? "Sending…" : "Send Connect Card"}
              </Button>
            </form>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
