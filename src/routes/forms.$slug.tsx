import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { FormRenderer } from "@/components/forms/FormRenderer";
import { getPublicForm } from "@/utils/forms.functions";
import { NOINDEX } from "@/lib/seo";

// Public rendering of a church-built form, in the site chrome.
export const Route = createFileRoute("/forms/$slug")({
  // `?consent=` arrives on a personal background-check consent link. Everything
  // else about this page is unchanged when it is absent.
  // Every key optional, so existing links to this page stay valid without one.
  validateSearch: (search: Record<string, unknown>): { consent?: string } =>
    typeof search.consent === "string" ? { consent: search.consent } : {},
  head: () => ({ meta: [{ title: "Form" }, NOINDEX] }),
  component: PublicFormPage,
});

function PublicFormPage() {
  const { slug } = Route.useParams();
  const { consent } = Route.useSearch();
  const q = useQuery({
    queryKey: ["public-form", slug],
    queryFn: () => getPublicForm({ data: { slug } }),
    staleTime: 30_000,
  });

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Forms"
        title={q.data?.form.title ?? (q.isLoading ? "Loading…" : "Form not found")}
        subtitle={q.data ? undefined : q.isLoading ? undefined : "This form may have been removed."}
      />
      <section className="mx-auto max-w-2xl px-4 pb-20 md:px-6">
        {q.data && (
          <div className="rounded-2xl border border-border bg-card p-6 md:p-8">
            <FormRenderer
              key={q.data.form.slug}
              form={q.data.form}
              fields={q.data.fields}
              availability={q.data.availability}
              signInHref={`/forms/${slug}`}
              consentToken={consent}
              onSubmitted={() => void q.refetch()}
            />
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
