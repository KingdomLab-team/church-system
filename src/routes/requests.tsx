import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { AssistanceRequestForm } from "@/components/site/AssistanceRequestForm";
import { seoLinks } from "@/lib/seo";

export const Route = createFileRoute("/requests")({
  head: () => ({
    meta: [
      { title: "Prayer & Assistance" },
      {
        name: "description",
        content:
          "Submit a prayer request or ask for confidential financial or resource assistance.",
      },
      ...seoLinks("/requests").meta,
    ],
    links: seoLinks("/requests").links,
  }),
  component: RequestsPage,
});

function RequestsPage() {
  return (
    <PublicLayout>
      <PageHero
        eyebrow="Pastoral Care"
        title="Prayer & Assistance"
        subtitle="Let us walk alongside you. All requests are confidential and seen only by our pastoral care team."
      />
      <section className="mx-auto max-w-2xl px-4 pb-20 md:px-6">
        <div className="rounded-2xl border border-border bg-card p-6 md:p-8">
          <AssistanceRequestForm />
        </div>
      </section>
    </PublicLayout>
  );
}
