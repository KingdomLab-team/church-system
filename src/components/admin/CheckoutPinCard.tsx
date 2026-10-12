import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { setMyCheckoutPin, myPinStatus } from "@/utils/checkin-override.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HelpTip } from "./HelpTip";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";

export function CheckoutPinCard() {
  const setPin = useServerFn(setMyCheckoutPin);
  const status = useServerFn(myPinStatus);
  const [hasPin, setHasPin] = useState(false);
  const [pin, setPin1] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void status().then((r) => setHasPin(r.hasPin));
  }, []);

  async function save() {
    if (!/^\d{4,8}$/.test(pin)) {
      toast.error("PIN must be 4–8 digits");
      return;
    }
    if (pin !== confirm) {
      toast.error("PINs don't match");
      return;
    }
    setSaving(true);
    const r = await setPin({ data: { pin } });
    setSaving(false);
    if (!r.ok) {
      toast.error("Could not save PIN");
      return;
    }
    toast.success("PIN saved");
    setPin1("");
    setConfirm("");
    setHasPin(true);
  }

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-center gap-2">
        <KeyRound className="h-5 w-5 text-gold" />
        <h3 className="font-display text-lg text-primary">My Check-Out Override PIN</h3>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Used to co-sign override check-outs in the children's check-in.{" "}
        {hasPin ? "A PIN is currently set." : "No PIN set yet."}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Label className="text-xs">New PIN (4–8 digits)</Label>
            <HelpTip label="About the override PIN">
              Normally a child is only released to whoever holds the matching security tag. When
              that tag is lost, or an approved adult arrives without it, a staff member types this
              PIN to release the child anyway and their name is recorded against it. Yours alone:
              never share it, and pick something not tied to your birthday.
            </HelpTip>
          </div>
          <Input
            type="password"
            inputMode="numeric"
            pattern="\d*"
            value={pin}
            onChange={(e) => setPin1(e.target.value)}
            maxLength={8}
          />
        </div>
        <div>
          <Label className="text-xs">Confirm PIN</Label>
          <Input
            type="password"
            inputMode="numeric"
            pattern="\d*"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            maxLength={8}
          />
        </div>
      </div>
      <div className="mt-3">
        <Button size="sm" onClick={save} disabled={saving}>
          {saving ? "Saving…" : hasPin ? "Update PIN" : "Set PIN"}
        </Button>
      </div>
    </div>
  );
}
