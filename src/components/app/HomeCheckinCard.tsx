import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Baby, ChevronRight } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { getMobileCheckinContext } from "@/utils/checkin-mobile.functions";

/**
 * Contextual check-in card on Home: only for signed-in parents with linked
 * children, only on configured service days.
 */
export function HomeCheckinCard() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["app", "checkin", "context"],
    queryFn: () => getMobileCheckinContext(),
    enabled: !!user,
    staleTime: 60_000,
  });
  const d = q.data;
  if (!user || !d || !d.isServiceDay || d.children.length === 0) return null;
  const pending = d.pending[0];
  const checkedIn = d.checkedIn.length;
  return (
    <Link
      to="/app/checkin"
      className="flex items-center gap-3 rounded-2xl border border-gold/40 bg-gold/10 p-4 active:bg-gold/20"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold text-gold-foreground">
        <Baby className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">
          {checkedIn > 0
            ? `${checkedIn} checked in today`
            : pending
              ? `Code ${pending.code} ready for the desk`
              : "Check the kids in for today"}
        </span>
        <span className="block text-sm text-muted-foreground">
          {pending || checkedIn > 0
            ? "Tap to see codes"
            : "Pick who's coming, then show the code at the desk."}
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}
