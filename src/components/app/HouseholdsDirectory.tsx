import { useEffect, useState } from "react";
import { Home } from "lucide-react";
import { getHouseholdsDirectory, type DirectoryHousehold } from "@/utils/households.functions";

const AFFILIATION_LABELS: Record<string, string> = {
  visitor: "Visitor",
  attendee: "Regular attendee",
  interested: "Interested",
  member_pending: "Member (pending)",
  member: "Member",
  declined: "Declined",
};

export function HouseholdsDirectory() {
  const [households, setHouseholds] = useState<DirectoryHousehold[] | null>(null);
  const [allowed, setAllowed] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const res = await getHouseholdsDirectory();
        setHouseholds(res.households);
      } catch {
        setAllowed(false);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (!allowed) return null;

  return (
    <section className="mt-14">
      <div className="flex items-center gap-2">
        <Home className="h-5 w-5 text-gold" />
        <h2 className="font-display text-2xl text-primary">Church Households</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Visible to certified members and church staff only.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {loading ? (
          <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Loading…
          </div>
        ) : !households || households.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            No households on file yet.
          </div>
        ) : (
          households.map((h) => (
            <div key={h.id} className="rounded-xl border border-border bg-card p-5">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">
                {h.address_display}
              </div>
              <ul className="mt-3 space-y-1.5">
                {h.members.map((m) => {
                  const name = [m.first_name, m.last_name].filter(Boolean).join(" ") || "(unnamed)";
                  return (
                    <li
                      key={m.id}
                      className={`flex items-center justify-between text-sm ${m.is_suspended ? "opacity-50" : ""}`}
                    >
                      <span className="font-medium">{name}</span>
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        {m.is_suspended && (
                          <span className="rounded bg-muted px-1.5 py-0.5 uppercase tracking-wider">
                            Suspended
                          </span>
                        )}
                        <span>{AFFILIATION_LABELS[m.affiliation] ?? m.affiliation}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
