// A worked example of a custom page. To use it, copy this file's default
// export into a route file that upstream never touches:
//
//   src/routes/custom/food-pantry.tsx
//   ---------------------------------
//   import { createFileRoute } from "@tanstack/react-router";
//   import { ExamplePage } from "@/custom/examples/ExamplePage";
//   export const Route = createFileRoute("/custom/food-pantry")({ component: ExamplePage });
//
// Then run `npm run dev` (or `npm run build`); the route tree regenerates.
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";

export function ExamplePage() {
  return (
    <PublicLayout>
      <PageHero
        eyebrow="Custom page"
        title="Food Pantry"
        subtitle="This page belongs to this church, not the template."
      />
      <section className="mx-auto max-w-2xl px-4 pb-20 md:px-6">
        <div className="rounded-2xl border border-border bg-card p-6">
          <p className="text-sm text-muted-foreground">
            Everything under <code>src/custom/</code> and <code>src/routes/custom/</code> survives
            template updates untouched.
          </p>
        </div>
      </section>
    </PublicLayout>
  );
}
