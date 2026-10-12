import { useQuery } from "@tanstack/react-query";
import { CalendarCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { EmptyState, ListSkeleton } from "@/components/app/AppPage";

interface MemberReservation {
  id: string;
  facility_id: string;
  title: string;
  requester_name: string;
  organization: string | null;
  starts_at: string;
  ends_at: string;
  status: string;
}

const KEY = ["app", "reservations"] as const;

async function fetchReservations() {
  const nowIso = new Date().toISOString();
  const [rRes, fRes] = await Promise.all([
    supabase
      .from("facility_reservations")
      .select("id, facility_id, title, requester_name, organization, starts_at, ends_at, status")
      .gte("ends_at", nowIso)
      .in("status", ["approved", "pending"])
      .order("starts_at"),
    supabase.from("facilities").select("id, name"),
  ]);
  const facilities = new Map(
    ((fRes.data ?? []) as { id: string; name: string }[]).map((f) => [f.id, f.name]),
  );
  return ((rRes.data as MemberReservation[]) ?? []).map((r) => ({
    ...r,
    facility: facilities.get(r.facility_id) ?? "Facility",
  }));
}

/** Upcoming facility reservations (members can see who has each room). */
export function MemberReservations() {
  const q = useQuery({ queryKey: KEY, queryFn: fetchReservations, staleTime: 60_000 });
  useScheduleRealtime({ invalidateKeys: [KEY] });

  if (q.isPending) return <ListSkeleton rows={3} height="h-20" />;
  if (!q.data || q.data.length === 0) {
    return <EmptyState icon={CalendarCheck} title="No upcoming reservations" />;
  }
  return (
    <ul className="overflow-hidden rounded-2xl border border-border bg-card">
      {q.data.map((r) => (
        <li key={r.id} className="border-b border-border p-4 last:border-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{r.title}</span>
            <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              {r.facility}
            </span>
            {r.status === "pending" && (
              <span className="rounded bg-yellow-500/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-yellow-700">
                Pending
              </span>
            )}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {new Date(r.starts_at).toLocaleString()} → {new Date(r.ends_at).toLocaleString()}
          </div>
          <div className="mt-1 text-sm">
            Reserved by {r.requester_name}
            {r.organization && <span className="text-muted-foreground"> · {r.organization}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}
