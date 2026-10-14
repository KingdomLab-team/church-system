import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Baby, Check, ShieldQuestion, User, X } from "lucide-react";
import {
  listPendingHouseholdLinks,
  confirmHouseholdLink,
  type PendingHouseholdLink,
} from "@/utils/household-verification.functions";

export const Route = createFileRoute("/admin/household-links")({
  head: () => ({ meta: [{ title: "Household Links · Admin" }] }),
  component: HouseholdLinks,
});

function memberName(m: { first_name: string | null; last_name: string | null }): string {
  return [m.first_name, m.last_name].filter(Boolean).join(" ") || "Unnamed";
}

/**
 * Staff review queue for household links (SEC-02).
 *
 * The platform groups people into households by matching the address they type.
 * That match is a good guess and a bad permission: typing a neighbour's street
 * address used to be enough to read and rewrite their child's medical notes and
 * pickup list. So reaching a household that has children on it now waits for a
 * person to confirm the link, and this is where that happens.
 *
 * Only links onto households WITH CHILDREN appear here. A household of adults
 * still works on the address match alone, so most families never touch this
 * screen.
 */
function HouseholdLinks() {
  const load = useServerFn(listPendingHouseholdLinks);
  const confirm = useServerFn(confirmHouseholdLink);

  const [rows, setRows] = useState<PendingHouseholdLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await load();
      setRows(res.pending);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load household links");
    } finally {
      setLoading(false);
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onConfirm = async (row: PendingHouseholdLink) => {
    setBusyId(row.profile_id);
    try {
      await confirm({ data: { profileId: row.profile_id } });
      toast.success(`${memberName(row)} confirmed into this household`);
      setRows((prev) => prev.filter((r) => r.profile_id !== row.profile_id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not confirm");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl p-4 md:p-8">
      <div className="mb-4">
        <h1 className="flex items-center gap-2 font-display text-2xl text-primary">
          <ShieldQuestion className="h-5 w-5 text-gold" /> Household Links
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          People whose address matches a household that has children on it. Confirm the ones who
          really are part of the family. Until you do, they cannot see or change those
          children&rsquo;s records.
        </p>
      </div>

      <div className="mb-6 rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
        An address match is a good guess, not proof. Two unrelated households at one street address,
        or two flats in the same building, look identical to the system. Confirm only when you know
        the person belongs to the family shown.
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center">
          <Check className="mx-auto mb-2 h-6 w-6 text-gold" />
          <p className="font-medium">Nothing waiting</p>
          <p className="mt-1 text-sm text-muted-foreground">
            No one is waiting to be confirmed into a household with children.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => {
            const children = row.household_members.filter((m) => m.kind === "child");
            const adults = row.household_members.filter((m) => m.kind !== "child");
            return (
              <li key={row.profile_id} className="rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-[220px] flex-1">
                    <p className="flex items-center gap-2 font-medium">
                      <User className="h-4 w-4 text-muted-foreground" />
                      {memberName(row)}
                    </p>
                    {row.email && (
                      <p className="mt-0.5 text-sm text-muted-foreground">{row.email}</p>
                    )}
                    <p className="mt-2 text-sm text-muted-foreground">
                      Wants to join{" "}
                      <span className="text-foreground">
                        {row.address_display ?? "this household"}
                      </span>
                    </p>
                    {row.their_address && (
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        Address they entered:{" "}
                        <span className="text-foreground">{row.their_address}</span>
                      </p>
                    )}

                    <div className="mt-3 space-y-1 text-sm">
                      {adults.length > 0 && (
                        <p className="text-muted-foreground">
                          Adults already on it: {adults.map(memberName).join(", ")}
                        </p>
                      )}
                      <p className="flex items-center gap-1.5 text-muted-foreground">
                        <Baby className="h-4 w-4" />
                        Children: {children.map(memberName).join(", ") || "none listed"}
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      disabled={busyId === row.profile_id}
                      onClick={() => void onConfirm(row)}
                    >
                      <Check className="mr-1 h-4 w-4" /> Confirm
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {rows.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          <X className="mr-1 inline h-4 w-4" />
          Nothing to do for someone who should not be in the family: leaving them unconfirmed is
          what keeps them out. Correct their address on their profile if it is wrong.
        </p>
      )}
    </div>
  );
}
