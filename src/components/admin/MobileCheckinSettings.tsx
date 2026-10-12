import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HelpTip } from "./HelpTip";
import { Checkbox } from "@/components/ui/checkbox";
import { parseServiceDays, parseWindowMinutes } from "@/lib/checkin-mobile";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Settings → Check-In: which days parents may pre-check-in from the app, and for how long a code stays valid. */
export function MobileCheckinSettings({
  values,
  readOnly,
  onSaved,
}: {
  values: Record<string, string>;
  readOnly?: boolean;
  onSaved: (patch: Record<string, string>) => void;
}) {
  const { user } = useAuth();
  const [days, setDays] = useState<number[]>(parseServiceDays(values["checkin.service_days"]));
  const [minutes, setMinutes] = useState(
    String(parseWindowMinutes(values["checkin.mobile_window_minutes"])),
  );
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const patch = {
      "checkin.service_days": days.length ? [...days].sort().join(",") : "0",
      "checkin.mobile_window_minutes": String(parseWindowMinutes(minutes)),
    };
    const { error } = await supabase.from("app_settings").upsert(
      Object.entries(patch).map(([key, value]) => ({ key, value, updated_by: user?.id })),
      { onConflict: "key" },
    );
    setSaving(false);
    if (error) return toast.error("Could not save", { description: error.message });
    onSaved(patch);
    toast.success("Mobile check-in settings saved");
  }

  return (
    <div className="mt-6 border-t border-border pt-6">
      <div className="text-base font-medium">Mobile pre-check-in (church app)</div>
      <p className="mt-1 text-sm text-muted-foreground">
        Parents can pick their children in the app and get a QR code to show at the desk. Nothing is
        checked in until staff scan or enter the code.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Label>Service days</Label>
            <HelpTip label="About service days">
              The days parents are allowed to check a child in from their phone before arriving. On
              any other day the app will not generate a code. Tick every day you run children&apos;s
              programming, not just Sunday.
            </HelpTip>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <label
                key={d}
                className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-sm"
              >
                <Checkbox
                  checked={days.includes(i)}
                  disabled={readOnly}
                  onCheckedChange={(v) =>
                    setDays((prev) => (v ? [...prev, i] : prev.filter((x) => x !== i)))
                  }
                />
                {d}
              </label>
            ))}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <Label htmlFor="checkin-window">Code valid for (minutes)</Label>
            <HelpTip label="About the code window">
              A parent starts check-in on their phone and gets a short code, which the desk then
              confirms. This is how long that code works before it expires. Long enough to cover
              travel and the queue; short enough that a screenshot from last week is useless.
            </HelpTip>
          </div>
          <Input
            id="checkin-window"
            type="number"
            min={15}
            max={1440}
            value={minutes}
            disabled={readOnly}
            onChange={(e) => setMinutes(e.target.value)}
            className="mt-2 max-w-[10rem]"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Between 15 minutes and 24 hours. Default 180.
          </p>
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button onClick={() => void save()} disabled={readOnly || saving}>
          {saving ? "Saving…" : "Save check-in settings"}
        </Button>
      </div>
    </div>
  );
}
