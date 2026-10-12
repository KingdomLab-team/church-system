import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { flagSessionAlert, sendCheckinAlert } from "@/utils/checkin.functions";
import { maskCode, dayNumber, todayISO } from "@/lib/checkin";
import { Bell, Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface ActiveSession {
  id: string;
  child_id: string;
  room_id: string;
  service_date: string;
  security_code: string;
  checked_in_at: string;
  status: string;
}

interface ChildLite {
  id: string;
  first_name: string;
  last_name: string;
  photo_url: string | null;
  household_id: string | null;
}

interface RoomLite {
  id: string;
  name: string;
}

const ROOM_COLORS = [
  "border-l-blue-500",
  "border-l-emerald-500",
  "border-l-amber-500",
  "border-l-purple-500",
  "border-l-pink-500",
  "border-l-cyan-500",
];

export function ActiveBoard() {
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [children, setChildren] = useState<Record<string, ChildLite>>({});
  const [rooms, setRooms] = useState<RoomLite[]>([]);
  const [loading, setLoading] = useState(true);
  const flagAlert = useServerFn(flagSessionAlert);
  const sendAlert = useServerFn(sendCheckinAlert);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel("checkin_sessions_board")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "checkin_sessions" },
        () => void load(),
      )
      .subscribe();
    const interval = setInterval(() => void load(), 30000);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
    };
  }, []);

  async function load() {
    const { data: sess } = await supabase
      .from("checkin_sessions")
      .select("id, child_id, room_id, service_date, security_code, checked_in_at, status")
      .in("status", ["checked_in", "alert"])
      .order("checked_in_at", { ascending: false });
    setSessions((sess as ActiveSession[]) ?? []);
    const childIds = Array.from(new Set((sess ?? []).map((s) => s.child_id)));
    if (childIds.length) {
      const { data: kids } = await supabase
        .from("children")
        .select("id, first_name, last_name, photo_url, household_id")
        .in("id", childIds);
      const map: Record<string, ChildLite> = {};
      for (const k of (kids ?? []) as ChildLite[]) map[k.id] = k;
      setChildren(map);
    }
    const { data: rms } = await supabase
      .from("checkin_rooms")
      .select("id, name")
      .order("sort_order");
    setRooms((rms as RoomLite[]) ?? []);
    setLoading(false);
  }

  async function onFlag(s: ActiveSession) {
    const child = children[s.child_id];
    if (!child) return;
    if (!confirm(`Flag ${child.first_name} as alert? This may send an SMS to the family.`)) return;
    const res = await flagAlert({ data: { session_id: s.id } });
    if (!res.ok) {
      toast.error("Could not flag");
      return;
    }
    // try sending SMS to first authorized pickup
    const { data: pu } = await supabase
      .from("authorized_pickups")
      .select("name, phone")
      .eq("child_id", s.child_id)
      .not("phone", "is", null)
      .limit(1)
      .maybeSingle();
    if (pu?.phone) {
      const sms = await sendAlert({
        data: {
          child_id: s.child_id,
          child_name: `${child.first_name} ${child.last_name}`,
          to_phone: pu.phone,
          reason: "manual_alert",
        },
      });
      if (sms.sent) toast.success("Flagged · SMS sent to family");
      else toast.success("Flagged (no SMS sent)");
    } else {
      toast.success("Flagged");
    }
    void load();
  }

  if (loading) return <div className="p-6 text-muted-foreground">Loading…</div>;

  const today = todayISO();
  const totalsByRoom = new Map<string, number>();
  for (const s of sessions) totalsByRoom.set(s.room_id, (totalsByRoom.get(s.room_id) ?? 0) + 1);

  const roomColor = (roomId: string) => {
    const idx = rooms.findIndex((r) => r.id === roomId);
    return ROOM_COLORS[idx % ROOM_COLORS.length];
  };
  const roomName = (id: string) => rooms.find((r) => r.id === id)?.name ?? "—";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">
          Total: {sessions.length}
        </div>
        {rooms.map((r) => {
          const n = totalsByRoom.get(r.id) ?? 0;
          if (!n) return null;
          return (
            <div key={r.id} className="rounded-md bg-muted px-3 py-1.5 text-sm">
              {r.name}: <span className="font-semibold">{n}</span>
            </div>
          );
        })}
      </div>

      {sessions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center text-muted-foreground">
          No children currently checked in.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {sessions.map((s) => {
            const c = children[s.child_id];
            const isAlert = s.status === "alert";
            const multiDay = s.service_date < today;
            const dayN = multiDay ? dayNumber(s.service_date) : 1;
            return (
              <div
                key={s.id}
                className={`rounded-lg border bg-card p-4 border-l-4 ${roomColor(s.room_id)} ${
                  isAlert ? "border-destructive ring-2 ring-destructive/30" : "border-border"
                }`}
              >
                <div className="flex items-start gap-3">
                  {c?.photo_url ? (
                    <img src={c.photo_url} alt="" className="h-12 w-12 rounded-full object-cover" />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-sm">
                      {c?.first_name?.[0] ?? "?"}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-medium">
                      {c ? `${c.first_name} ${c.last_name}` : "Unknown"}
                      {isAlert && <Bell className="h-4 w-4 text-destructive" />}
                    </div>
                    <div className="text-xs text-muted-foreground">{roomName(s.room_id)}</div>
                    <div className="mt-1 text-[10px] text-muted-foreground">
                      In:{" "}
                      {new Date(s.checked_in_at).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-lg font-bold tracking-wider">
                      {maskCode(s.security_code)}
                    </div>
                    {multiDay && (
                      <div className="mt-1 inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        <Calendar className="h-3 w-3" /> Day {dayN}
                      </div>
                    )}
                  </div>
                </div>
                {!isAlert && (
                  <div className="mt-3 flex justify-end">
                    <Button size="sm" variant="ghost" onClick={() => onFlag(s)}>
                      <Bell className="mr-1 h-3 w-3" /> Flag
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
