import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useFeatures } from "@/hooks/useFeatures";
import { DEMO_ACCOUNTS, type DemoRole } from "@/lib/demo";

/** One-click entry to a showcase install. Renders nothing outside demo mode. */
export function DemoLogin() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<DemoRole | null>(null);
  const { demo } = useFeatures();
  if (!demo) return null;

  async function enter(role: DemoRole) {
    const account = DEMO_ACCOUNTS[role];
    setBusy(role);
    const { error } = await supabase.auth.signInWithPassword({
      email: account.email,
      password: account.password,
    });
    setBusy(null);
    if (error) {
      toast.error("The demo is resetting. Please try again in a minute.");
      return;
    }
    navigate({ href: account.landing });
  }

  return (
    <div className="mt-6 space-y-3 rounded-xl border border-gold/40 bg-gold/10 p-4">
      <p className="text-sm font-medium text-primary">Take a look around, no sign-up needed</p>
      {(Object.keys(DEMO_ACCOUNTS) as DemoRole[]).map((role) => (
        <div key={role}>
          <Button
            type="button"
            className="w-full"
            variant={role === "admin" ? "default" : "outline"}
            disabled={busy !== null}
            onClick={() => void enter(role)}
          >
            {busy === role ? "Opening…" : DEMO_ACCOUNTS[role].label}
          </Button>
          <p className="mt-1 text-xs text-muted-foreground">{DEMO_ACCOUNTS[role].description}</p>
        </div>
      ))}
    </div>
  );
}
