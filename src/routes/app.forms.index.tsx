import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, ChevronRight } from "lucide-react";
import { AppPage, EmptyState, ListSkeleton } from "@/components/app/AppPage";
import { listPublicForms } from "@/utils/forms.functions";

// Forms a member can fill out without leaving the app.
export const Route = createFileRoute("/app/forms/")({
  head: () => ({ meta: [{ title: "Forms" }] }),
  component: FormsListPage,
});

function FormsListPage() {
  const q = useQuery({
    queryKey: ["app", "forms"],
    queryFn: () => listPublicForms(),
    staleTime: 60_000,
  });
  const forms = q.data?.forms ?? [];
  return (
    <AppPage title="Forms & sign-ups" back="/app/more">
      {q.isLoading ? (
        <ListSkeleton rows={3} height="h-16" />
      ) : forms.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Nothing to fill out right now"
          body="Sign-ups and forms appear here when the church opens them."
        />
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-border bg-card">
          {forms.map((f) => (
            <li key={f.id} className="border-b border-border last:border-0">
              <Link
                to="/app/forms/$slug"
                params={{ slug: f.slug }}
                className="flex min-h-14 items-center gap-3 px-4 py-3 active:bg-accent/60"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <ClipboardList className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-foreground">{f.title}</span>
                  {f.description && (
                    <span className="line-clamp-1 block text-xs text-muted-foreground">
                      {f.description}
                    </span>
                  )}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppPage>
  );
}
