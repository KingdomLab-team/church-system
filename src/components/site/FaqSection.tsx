import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import type { QA } from "@/lib/seo";

/**
 * Visible FAQ block (accessible accordion) for public pages. Render the SAME
 * `items` array through `faqJsonLd()` in the route's `head()` so the structured
 * data matches the on-page text — required for Google's FAQ rich results and
 * useful for AI answer engines. Starter copy lives with each page and is meant
 * to be edited per church.
 */
export function FaqSection({
  items,
  eyebrow = "FAQ",
  title = "Frequently asked questions",
}: {
  items: QA[];
  eyebrow?: string;
  title?: string;
}) {
  return (
    <section className="mx-auto max-w-3xl px-4 pb-16 md:px-6">
      <div className="rounded-2xl border border-border bg-card p-8 shadow-sm md:p-10">
        <div className="text-xs font-semibold uppercase tracking-widest text-gold">{eyebrow}</div>
        <h2 className="mt-2 font-display text-3xl text-primary">{title}</h2>
        <Accordion type="single" collapsible className="mt-6">
          {items.map((qa, i) => (
            <AccordionItem key={i} value={`faq-${i}`}>
              <AccordionTrigger className="font-display text-base text-primary">
                {qa.question}
              </AccordionTrigger>
              <AccordionContent className="text-muted-foreground">{qa.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
