import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { MapPin, X } from "lucide-react";
import { toast } from "sonner";

interface Props {
  userId: string;
}

interface ProfileSnapshot {
  mailing_same_as_home: boolean | null;
  mailing_prompt_dismissed_at: string | null;
  home_address_line1: string | null;
}

const SESSION_KEY = "hmc:mailing-prompt-snoozed";

export function MailingAddressBanner({ userId }: Props) {
  const [profile, setProfile] = useState<ProfileSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [snoozed, setSnoozed] = useState(false);

  useEffect(() => {
    setSnoozed(typeof window !== "undefined" && sessionStorage.getItem(SESSION_KEY) === "1");
    void (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("mailing_same_as_home, mailing_prompt_dismissed_at, home_address_line1")
        .eq("id", userId)
        .maybeSingle();
      setProfile((data as ProfileSnapshot | null) ?? null);
      setLoading(false);
    })();
  }, [userId]);

  if (loading || !profile) return null;
  // Hide if user already answered, dismissed permanently, snoozed for the session,
  // or hasn't entered a home address yet.
  if (profile.mailing_same_as_home !== null) return null;
  if (profile.mailing_prompt_dismissed_at) return null;
  if (snoozed) return null;
  if (!profile.home_address_line1) return null;

  async function setSame() {
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ mailing_same_as_home: true })
      .eq("id", userId);
    setBusy(false);
    if (error) return toast.error(error.message);
    setProfile((p) => p && { ...p, mailing_same_as_home: true });
    toast.success("Got it — we'll use your home address for mail.");
  }

  function snooze() {
    sessionStorage.setItem(SESSION_KEY, "1");
    setSnoozed(true);
  }

  async function saveDifferent(form: HTMLFormElement) {
    const fd = new FormData(form);
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        mailing_same_as_home: false,
        mailing_address_line1: String(fd.get("mailing_address_line1") || "") || null,
        mailing_address_line2: String(fd.get("mailing_address_line2") || "") || null,
        mailing_city: String(fd.get("mailing_city") || "") || null,
        mailing_state: String(fd.get("mailing_state") || "") || null,
        mailing_postal_code: String(fd.get("mailing_postal_code") || "") || null,
      })
      .eq("id", userId);
    setBusy(false);
    if (error) return toast.error(error.message);
    setOpen(false);
    setProfile((p) => p && { ...p, mailing_same_as_home: false });
    toast.success("Mailing address saved.");
  }

  return (
    <>
      <div className="mt-6 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-gold/40 bg-gold/10 p-4">
        <div className="flex items-start gap-3">
          <MapPin className="mt-0.5 h-5 w-5 text-gold" />
          <div>
            <div className="font-medium text-primary">
              Is your mailing address the same as your home address?
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              We'll use it for newsletters and printed mailings, and to help link your household.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="hero" onClick={setSame} disabled={busy}>
            Yes, same
          </Button>
          <Button size="sm" variant="outline" onClick={() => setOpen(true)} disabled={busy}>
            No, it's different
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={snooze}
            disabled={busy}
            title="Remind me later"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add mailing address</DialogTitle>
            <DialogDescription>
              Enter the address where we should send physical mail.
            </DialogDescription>
          </DialogHeader>
          <form
            id="mailing-form"
            onSubmit={(e) => {
              e.preventDefault();
              void saveDifferent(e.currentTarget);
            }}
            className="grid gap-3"
          >
            <div>
              <Label htmlFor="mailing_address_line1">Street address</Label>
              <Input id="mailing_address_line1" name="mailing_address_line1" required />
            </div>
            <div>
              <Label htmlFor="mailing_address_line2">Apt / Suite / Unit / PO Box</Label>
              <Input id="mailing_address_line2" name="mailing_address_line2" />
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <Label htmlFor="mailing_city">City</Label>
                <Input id="mailing_city" name="mailing_city" required />
              </div>
              <div>
                <Label htmlFor="mailing_state">State</Label>
                <Input id="mailing_state" name="mailing_state" maxLength={20} required />
              </div>
              <div>
                <Label htmlFor="mailing_postal_code">ZIP</Label>
                <Input
                  id="mailing_postal_code"
                  name="mailing_postal_code"
                  maxLength={10}
                  required
                />
              </div>
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button form="mailing-form" type="submit" variant="hero" disabled={busy}>
              {busy ? "Saving…" : "Save mailing address"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
