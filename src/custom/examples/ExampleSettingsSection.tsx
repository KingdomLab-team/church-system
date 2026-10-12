// A worked example of a custom Settings tab. Register it in src/custom/index.ts.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

/**
 * Custom settings are ordinary app_settings rows. Pick a key prefix that
 * upstream will never use (your church's short name is a good one) and it
 * travels with the database like every other setting.
 */
const KEY = "custom.food_pantry.hours";

export function ExampleSettingsSection({ readOnly }: { readOnly: boolean }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error } = await supabase.from("app_settings").upsert({ key: KEY, value });
    setBusy(false);
    if (error) toast.error(error.message);
    else toast.success("Saved");
  }
  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="font-display text-xl text-primary">Food Pantry</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        An example of a church-specific settings tab.
      </p>
      <div className="mt-4 max-w-md">
        <Label htmlFor="pantry-hours">Opening hours</Label>
        <Input
          id="pantry-hours"
          className="mt-1"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={readOnly}
          placeholder="Tuesdays 9–11am"
        />
      </div>
      {!readOnly && (
        <Button className="mt-4" onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      )}
    </div>
  );
}
