import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface Row {
  user_id: string;
  created_at: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
}

export function ProgramRegistrationsDialog({
  programId,
  programTitle,
  open,
  onOpenChange,
}: {
  programId: string | null;
  programTitle: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !programId) return;
    (async () => {
      setLoading(true);
      const { data: regs } = await supabase
        .from("program_registrations")
        .select("user_id,created_at")
        .eq("program_id", programId);
      const ids = (regs ?? []).map((r) => r.user_id);
      let profiles: Array<{
        id: string;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        phone: string | null;
      }> = [];
      if (ids.length) {
        const { data: ps } = await supabase
          .from("profiles")
          .select("id,first_name,last_name,email,phone")
          .in("id", ids);
        profiles = ps ?? [];
      }
      const merged: Row[] = (regs ?? []).map((r) => {
        const p = profiles.find((x) => x.id === r.user_id);
        return {
          user_id: r.user_id,
          created_at: r.created_at,
          first_name: p?.first_name ?? null,
          last_name: p?.last_name ?? null,
          email: p?.email ?? null,
          phone: p?.phone ?? null,
        };
      });
      setRows(merged);
      setLoading(false);
    })();
  }, [open, programId]);

  function exportCsv() {
    const csv = ["first_name,last_name,email,phone,registered_at"]
      .concat(
        rows.map((r) =>
          [r.first_name ?? "", r.last_name ?? "", r.email ?? "", r.phone ?? "", r.created_at]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(","),
        ),
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `registrations-${programTitle.replace(/\W+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{programTitle} — registrations</DialogTitle>
        </DialogHeader>
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm text-muted-foreground">{rows.length} registered</div>
          {rows.length > 0 && (
            <Button size="sm" variant="outline" onClick={exportCsv}>
              <Download className="h-3 w-3" /> Export CSV
            </Button>
          )}
        </div>
        {loading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No registrations yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-2 py-2 text-left">Name</th>
                  <th className="px-2 py-2 text-left">Email</th>
                  <th className="px-2 py-2 text-left">Phone</th>
                  <th className="px-2 py-2 text-left">When</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.user_id} className="border-t border-border">
                    <td className="px-2 py-2">
                      {[r.first_name, r.last_name].filter(Boolean).join(" ") || "—"}
                    </td>
                    <td className="px-2 py-2">{r.email ?? "—"}</td>
                    <td className="px-2 py-2">{r.phone ?? "—"}</td>
                    <td className="px-2 py-2 text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
