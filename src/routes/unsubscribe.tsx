import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { unsubscribeByToken } from "@/utils/email.functions";
import { seoLinks, NOINDEX } from "@/lib/seo";
import { useChurchSettings } from "@/hooks/useChurchSettings";

export const Route = createFileRoute("/unsubscribe")({
  head: () => ({
    meta: [{ title: "Unsubscribe" }, NOINDEX, ...seoLinks("/unsubscribe").meta],
    links: seoLinks("/unsubscribe").links,
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
  component: UnsubscribePage,
});

function UnsubscribePage() {
  const church = useChurchSettings();
  const { token } = Route.useSearch();
  const unsubFn = useServerFn(unsubscribeByToken);

  const [status, setStatus] = useState<"idle" | "loading" | "done" | "invalid">(
    token ? "idle" : "invalid",
  );
  const [email, setEmail] = useState<string | null>(null);

  async function confirm() {
    if (!token) return;
    setStatus("loading");
    try {
      const res = await unsubFn({ data: { token } });
      if (res.ok) {
        setEmail(res.email ?? null);
        setStatus("done");
      } else {
        setStatus("invalid");
      }
    } catch {
      setStatus("invalid");
    }
  }

  useEffect(() => {
    // Don't auto-unsubscribe; require a click for safety against link prefetchers.
  }, []);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center p-6 text-center">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
        Email preferences
      </div>
      <h1 className="mt-2 font-display text-3xl text-primary">Unsubscribe</h1>

      {status === "invalid" && (
        <p className="mt-4 text-muted-foreground">
          This unsubscribe link is invalid or has expired. If you keep receiving emails, contact us
          directly.
        </p>
      )}

      {status === "idle" && (
        <>
          <p className="mt-4 text-muted-foreground">
            Click the button below to stop receiving emails from {church.name}.
          </p>
          <Button className="mt-6" size="lg" onClick={confirm}>
            Confirm unsubscribe
          </Button>
        </>
      )}

      {status === "loading" && (
        <p className="mt-4 text-muted-foreground">Updating your preferences…</p>
      )}

      {status === "done" && (
        <>
          <p className="mt-4 text-muted-foreground">
            {email ? (
              <>
                You've unsubscribed <span className="font-semibold">{email}</span>.
              </>
            ) : (
              "You've unsubscribed."
            )}{" "}
            You won't receive further emails from us.
          </p>
          <Link to="/" className="mt-6 text-sm text-primary underline">
            Return to homepage
          </Link>
        </>
      )}
    </div>
  );
}
