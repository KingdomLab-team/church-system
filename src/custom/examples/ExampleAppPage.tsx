// A worked example of a custom page INSIDE the church app — with the tab bar,
// the header and the back chevron already there.
//
// To use it, register it in src/custom/index.ts:
//
//   import { ExampleAppPage } from "./examples/ExampleAppPage";
//
//   export const customizations: Customizations = {
//     appPages: [
//       { slug: "pantry", title: "Food Pantry", component: ExampleAppPage },
//     ],
//     // …and give people a way to reach it:
//     appMoreItems: [
//       { to: "/app/p/pantry", label: "Food Pantry", icon: ShoppingBasket },
//     ],
//   };
//
// It is then served at /app/p/pantry. You add NOTHING to src/routes/, so a
// template update never touches it and never conflicts with it.

export function ExampleAppPage() {
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-border bg-card p-4">
        <p className="text-sm">
          This page belongs to this church, not the template. It lives in <code>src/custom/</code>,
          which updates leave alone.
        </p>
      </div>
      <div className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
        <p>
          Anything you can write in React works here. The app shell handles the chrome — write only
          what is inside the page.
        </p>
      </div>
    </div>
  );
}
