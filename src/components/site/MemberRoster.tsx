import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

type Source = "program" | "sunday_school" | "volunteer";

/**
 * Members-only roster. Shows first name + last initial of people involved
 * in a program, sunday school class, or volunteer opportunity.
 * Renders nothing for non-members.
 */
export function MemberRoster({
  source,
  id,
  label = "Who's involved",
}: {
  source: Source;
  id: string;
  label?: string;
}) {
  const { isMember, isStaff, user } = useAuth();
  const [names, setNames] = useState<{ first_name: string; last_initial: string }[] | null>(null);
  const [open, setOpen] = useState(false);

  const allowed = !!user && (isMember || isStaff);

  useEffect(() => {
    if (!allowed || !open || names !== null) return;
    void (async () => {
      const fn =
        source === "sunday_school"
          ? "get_sunday_school_roster"
          : source === "program"
            ? "get_program_roster"
            : "get_volunteer_roster";
      const arg = source === "volunteer" ? { _opp_id: id } : { _program_id: id };
      const { data } = await supabase.rpc(fn, arg);
      setNames((data as { first_name: string; last_initial: string }[]) ?? []);
    })();
  }, [allowed, open, source, id, names]);

  if (!allowed) return null;

  return (
    <div className="mt-3 rounded-md border border-border bg-accent/20 p-3">
      <button
        type="button"
        className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wider text-primary"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-gold" />
          {label}
        </span>
        <span className="text-muted-foreground">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <div className="mt-2 text-xs text-muted-foreground">
          {names === null ? (
            "Loading…"
          ) : names.length === 0 ? (
            "No one yet."
          ) : (
            <span>
              {names
                .map((n) => `${n.first_name}${n.last_initial ? " " + n.last_initial + "." : ""}`)
                .join(", ")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
