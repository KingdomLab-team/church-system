import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useState } from "react";
import { MapPin, Phone, Mail, Clock, Heart } from "lucide-react";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { SmsConsentCheckbox } from "@/components/site/SmsConsentDisclosure";
import { seoLinks } from "@/lib/seo";
import { useChurchSettings } from "@/hooks/useChurchSettings";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact Us" },
      {
        name: "description",
        content: "Reach out to our church — address, phone, email, and contact form.",
      },
      { property: "og:title", content: "Contact Us" },
      { property: "og:description", content: "We'd love to hear from you." },
      ...seoLinks("/contact").meta,
    ],
    links: seoLinks("/contact").links,
  }),
  component: ContactPage,
});

function ContactPage() {
  const church = useChurchSettings();
  const [submitted, setSubmitted] = useState(false);
  const contactItems = [
    { icon: MapPin, label: "Visit", value: church.address },
    ...(church.mailingAddress
      ? [{ icon: MapPin, label: "Mailing Address", value: church.mailingAddress }]
      : []),
    { icon: Phone, label: "Phone", value: church.phone },
    { icon: Mail, label: "Email", value: church.email },
    { icon: Clock, label: "Office Hours", value: "Mon–Thu · 9 AM – 4 PM" },
  ];
  return (
    <PublicLayout>
      <PageHero pageKey="contact" />

      <section className="mx-auto grid max-w-7xl gap-12 px-4 pb-20 md:px-6 md:grid-cols-5">
        <div className="md:col-span-2 space-y-6">
          {contactItems.map((c) => (
            <div key={c.label} className="flex gap-4">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-gold/15 text-gold">
                <c.icon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-gold">
                  {c.label}
                </div>
                <div className="mt-1 whitespace-pre-line text-foreground">{c.value}</div>
              </div>
            </div>
          ))}

          <div className="overflow-hidden rounded-xl border border-border">
            <iframe
              title="Map"
              className="h-64 w-full"
              src={`https://www.google.com/maps?q=${encodeURIComponent(church.address)}&output=embed`}
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <div className="rounded-2xl border border-border bg-card p-8 shadow-sm md:p-10">
            <h2 className="font-display text-2xl text-primary">Send us a message</h2>
            {submitted ? (
              <p className="mt-6 rounded-md bg-accent/40 p-4 text-sm">
                Thank you! We'll be in touch soon.
              </p>
            ) : (
              <form
                className="mt-6 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  const emailVal = String(fd.get("email") || "").trim();
                  if (!isLikelyEmail(emailVal)) {
                    toast.error(EMAIL_ERROR);
                    return;
                  }
                  setSubmitted(true);
                  toast.success("Message sent — we'll reply soon.");
                }}
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <Input aria-label="First name" required placeholder="First name" />
                  <Input aria-label="Last name" required placeholder="Last name" />
                </div>
                <Input aria-label="Email" name="email" type="email" required placeholder="Email" />
                <Input aria-label="Phone" type="tel" placeholder="Phone (optional)" />
                <SmsConsentCheckbox />
                <Textarea aria-label="Message" required placeholder="How can we help?" rows={5} />
                <Button type="submit" variant="hero" size="lg" className="w-full">
                  Send Message
                </Button>
              </form>
            )}
          </div>

          <div className="mt-6 rounded-xl border border-gold/40 bg-gold/10 p-5">
            <div className="flex items-center gap-2 text-primary">
              <Heart className="h-4 w-4 text-gold" />
              <div className="font-display text-lg">Need prayer or assistance?</div>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Submit a confidential prayer request, or — for members — request financial or resource
              help.
            </p>
            <Button asChild className="mt-3" variant="outline" size="sm">
              <Link to="/requests">Open request form</Link>
            </Button>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
