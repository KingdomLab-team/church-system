import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { seoLinks, NOINDEX } from "@/lib/seo";
import { useChurchSettings } from "@/hooks/useChurchSettings";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [{ title: "Reset Password" }, NOINDEX, ...seoLinks("/forgot-password").meta],
    links: seoLinks("/forgot-password").links,
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const church = useChurchSettings();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email") || "").trim();
    if (!isLikelyEmail(email)) return toast.error(EMAIL_ERROR);
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    // Don't leak whether the account exists.
    if (error && error.message.toLowerCase().includes("network")) {
      toast.error("Network error. Please try again.");
      return;
    }
    setSent(true);
    toast.success("If that email exists, we've sent a reset link.");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-accent/30 via-background to-accent/30 px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-8 flex items-center justify-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <span className="font-display text-xl">{church.initials}</span>
          </div>
          <div>
            <div className="font-display text-lg text-primary">{church.shortName}</div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              Member Portal
            </div>
          </div>
        </Link>

        <div className="rounded-2xl border border-border bg-card p-8 shadow-[var(--shadow-warm)]">
          <h1 className="font-display text-2xl text-primary">Reset your password</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Enter the email associated with your account and we'll send you a link to set a new
            password.
          </p>

          {sent ? (
            <div className="mt-6 space-y-4 text-sm">
              <p className="text-foreground">
                Check your inbox for a reset link. If you don't see it within a few minutes, check
                your spam folder.
              </p>
              <Button asChild variant="hero" className="w-full">
                <Link to="/login">Back to sign in</Link>
              </Button>
            </div>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={onSubmit}>
              <Input aria-label="Email" name="email" type="email" required placeholder="Email" />
              <Button type="submit" disabled={busy} variant="hero" className="w-full">
                {busy ? "Sending…" : "Send reset link"}
              </Button>
            </form>
          )}

          <div className="mt-5 text-center">
            <Link to="/login" className="text-sm text-muted-foreground hover:text-primary">
              ← Back to sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
