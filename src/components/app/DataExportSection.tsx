import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { exportMyData } from "@/utils/account.functions";

/**
 * "Download my data": a JSON file of everything the member can see about
 * themselves. Sits next to DeleteAccountSection on the profile screen.
 */
export function DataExportSection() {
  const [busy, setBusy] = useState(false);

  async function onExport() {
    setBusy(true);
    try {
      const data = await exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `my-data-${data.exported_at.slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Your data export is downloading.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not export your data");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-10 rounded-xl border border-border bg-card p-6">
      <div className="flex items-center gap-2">
        <Download className="h-5 w-5 text-primary" />
        <h2 className="font-display text-xl text-primary">Download my data</h2>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Get a copy of your profile, household, giving history, group memberships, volunteer signups
        and notification preferences as a JSON file.
      </p>
      <div className="mt-4">
        <Button variant="outline" disabled={busy} onClick={() => void onExport()}>
          {busy ? "Preparing…" : "Download my data"}
        </Button>
      </div>
    </section>
  );
}
