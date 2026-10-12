import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { seoLinks, NOINDEX } from "@/lib/seo";
import { useChurchSettings } from "@/hooks/useChurchSettings";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [{ title: "Set New Password" }, NOINDEX, ...seoLinks("/reset-password").meta],
    links: seoLinks("/reset-password").links,
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const church = useChurchSettings();
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [ready, setReady] = useState<"checking" | "ok" | "missing">("checking");

  useEffect(() => {
    const sub = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setReady("ok");
    });
    // Fallback: if a session already exists (Supabase parsed the hash), allow.
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady((r) => (r === "checking" ? "ok" : r));
    });
    const t = setTimeout(() => setReady((r) => (r === "checking" ? "missing" : r)), 1500);
    return () => {
      sub.data.subscription.unsubscribe();
      clearTimeout(t);
    };
  }, []);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get("password") || "");
    const confirm = String(fd.get("confirm") || "");
    if (password.length < 6) return toast.error("Password must be at least 6 characters.");
    if (password !== confirm) return toast.error("Passwords do not match.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      return toast.error(error.message);
    }
    await supabase.auth.signOut();
    setBusy(false);
    toast.success("Password updated. Please sign in with your new password.");
    navigate({ to: "/login" });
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
          <h1 className="font-display text-2xl text-primary">Set a new password</h1>

          {ready === "missing" ? (
            <div className="mt-6 space-y-4 text-sm">
              <p className="text-muted-foreground">
                This reset link is invalid or has expired. Request a new one to continue.
              </p>
              <Button asChild variant="hero" className="w-full">
                <Link to="/forgot-password">Request a new link</Link>
              </Button>
            </div>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={onSubmit}>
              <div className="relative">
                <Input
                  name="password"
                  type={show ? "text" : "password"}
                  required
                  minLength={6}
                  placeholder="New password"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-primary"
                  aria-label={show ? "Hide password" : "Show password"}
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <div className="relative">
                <Input
                  name="confirm"
                  type={showConfirm ? "text" : "password"}
                  required
                  minLength={6}
                  placeholder="Confirm new password"
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((s) => !s)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-primary"
                  aria-label={showConfirm ? "Hide password" : "Show password"}
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button
                type="submit"
                disabled={busy || ready !== "ok"}
                variant="hero"
                className="w-full"
              >
                {busy ? "Saving…" : "Update password"}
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
