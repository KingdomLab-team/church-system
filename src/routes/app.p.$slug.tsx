import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { AppPage } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { customizations } from "@/custom";

// THE ROUTE-LEVEL HOOK for a church's own pages inside the app.
//
// Custom pages used to be possible only under `src/routes/custom/`, which
// renders with the public website chrome — so a church that wanted a page in
// their app either did without the tab bar or edited a file upstream owns.
//
// Now a church registers a page in `src/custom/index.ts` (which template
// updates never touch) and it is served here, inside the app shell, with the
// tab bar, the header and the back chevron already working. Nothing to add to
// `src/routes/`, so nothing to merge on the next update.
export const Route = createFileRoute("/app/p/$slug")({
  head: ({ params }) => {
    const page = (customizations.appPages ?? []).find((p) => p.slug === params.slug);
    return { meta: [{ title: page?.title ?? "Not found" }] };
  },
  component: CustomAppPage,
});

function CustomAppPage() {
  const { slug } = Route.useParams();
  const navigate = useNavigate();
  const page = (customizations.appPages ?? []).find((p) => p.slug === slug);

  // A slug matching nothing is a mistyped or stale link, not something worth a
  // screen of its own: send them to the app's home.
  useEffect(() => {
    if (!page) void navigate({ to: "/app", replace: true });
  }, [page, navigate]);
  if (!page) return null;

  const Body = page.component;
  return (
    <AppPage title={page.title}>
      {page.requiresAuth ? (
        <SignInGate title={page.title} message="Sign in to see this page.">
          <Body />
        </SignInGate>
      ) : (
        <Body />
      )}
    </AppPage>
  );
}
