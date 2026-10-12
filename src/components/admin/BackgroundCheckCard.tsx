import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BackgroundCheckDialog, StatusBadge } from "@/components/admin/BackgroundCheckDialog";
import { daysUntilExpiry } from "@/lib/background-checks";
import { getContactBackgroundCheck } from "@/utils/background-checks.functions";

/** Contact detail aside: this person's background check, with edit for admins. */
export function BackgroundCheckCard({
  contactId,
  contactName,
}: {
  contactId: string;
  contactName: string;
}) {
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "background-check", contactId],
    queryFn: () => getContactBackgroundCheck({ data: { contact_id: contactId } }),
  });
  const [open, setOpen] = useState(false);
  const row = q.data?.row ?? null;
  const days = row ? daysUntilExpiry(row) : null;
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
        <ShieldCheck className="h-3.5 w-3.5" /> Background check
      </h2>
      {q.isPending ? (
        <div className="mt-3 text-sm text-muted-foreground">Loading…</div>
      ) : q.isError ? (
        <div className="mt-3 text-sm text-muted-foreground">Staff only.</div>
      ) : (
        <div className="mt-3 space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span>Status</span>
            <StatusBadge status={row?.effective ?? "none"} />
          </div>
          {row?.checked_on && (
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Checked</span>
              <span>{new Date(row.checked_on + "T12:00:00Z").toLocaleDateString()}</span>
            </div>
          )}
          {row?.expires_on && (
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Expires</span>
              <span>
                {new Date(row.expires_on + "T12:00:00Z").toLocaleDateString()}
                {days != null && days >= 0 && days <= 60 && (
                  <span className="ml-1 text-amber-700 dark:text-amber-300">({days}d)</span>
                )}
              </span>
            </div>
          )}
          {row?.provider && (
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Provider</span>
              <span>{row.provider}</span>
            </div>
          )}
          {q.data?.isAdmin && (
            <Button
              size="sm"
              variant="outline"
              className="mt-1 w-full"
              onClick={() => setOpen(true)}
            >
              {row ? "Update" : "Record a check"}
            </Button>
          )}
        </div>
      )}
      <BackgroundCheckDialog
        open={open}
        onOpenChange={setOpen}
        existing={row}
        contact={{ id: contactId, name: contactName }}
        onSaved={() =>
          void queryClient.invalidateQueries({ queryKey: ["admin", "background-check", contactId] })
        }
      />
    </div>
  );
}
