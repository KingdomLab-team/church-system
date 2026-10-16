import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { DEMO_ACCOUNTS, type DemoRole } from "@/lib/demo";

/**
 * Signs in as one of the public demo accounts and opens its landing page.
 * Signing in replaces any current session, so the same call switches between
 * the admin and member views. A full page load (not a client navigation)
 * makes sure nothing from the previous role's session lingers on screen.
 */
export function useDemoSignIn() {
  const [busy, setBusy] = useState<DemoRole | null>(null);

  async function signInAs(role: DemoRole) {
    const account = DEMO_ACCOUNTS[role];
    setBusy(role);
    const { error } = await supabase.auth.signInWithPassword({
      email: account.email,
      password: account.password,
    });
    if (error) {
      setBusy(null);
      toast.error("The demo is resetting. Please try again in a minute.");
      return;
    }
    window.location.assign(account.landing);
  }

  return { busy, signInAs };
}

/** Which demo account, if any, an email belongs to. */
export function demoRoleFor(email: string | null | undefined): DemoRole | null {
  if (!email) return null;
  const match = (Object.keys(DEMO_ACCOUNTS) as DemoRole[]).find(
    (role) => DEMO_ACCOUNTS[role].email === email.toLowerCase(),
  );
  return match ?? null;
}
