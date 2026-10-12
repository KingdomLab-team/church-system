import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { AppPage, EmptyState, ListSkeleton } from "@/components/app/AppPage";
import { FormRenderer } from "@/components/forms/FormRenderer";
import { getPublicForm } from "@/utils/forms.functions";

export const Route = createFileRoute("/app/forms/$slug")({
  head: () => ({ meta: [{ title: "Form" }] }),
  component: AppFormPage,
});

function AppFormPage() {
  const { slug } = Route.useParams();
  const q = useQuery({
    queryKey: ["app", "form", slug],
    queryFn: () => getPublicForm({ data: { slug } }),
    staleTime: 30_000,
  });
  return (
    <AppPage title={q.data?.form.title ?? "Form"} back="/app/forms">
      {q.isLoading ? (
        <ListSkeleton rows={4} height="h-14" />
      ) : !q.data ? (
        <EmptyState
          icon={ClipboardList}
          title="Form not found"
          body="It may have been removed or is not open yet."
        />
      ) : (
        <div className="rounded-2xl border border-border bg-card p-4">
          <FormRenderer
            key={q.data.form.slug}
            form={q.data.form}
            fields={q.data.fields}
            availability={q.data.availability}
            signInHref={`/app/forms/${slug}`}
            onSubmitted={() => void q.refetch()}
          />
        </div>
      )}
    </AppPage>
  );
}
