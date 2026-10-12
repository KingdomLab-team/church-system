import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Checkbox } from "@/components/ui/checkbox";
import { ageLabel, suggestRoomId } from "@/lib/checkin";
import { AlertTriangle } from "lucide-react";

interface Child {
  id: string;
  first_name: string | null;
  last_name: string | null;
  date_of_birth: string | null;
  photo_url: string | null;
  allergies: string | null;
}

interface Room {
  id: string;
  name: string;
  min_age_months: number | null;
  max_age_months: number | null;
  sort_order: number;
}

interface Selection {
  childId: string;
  roomId: string;
}

interface Props {
  children: Child[];
  onChange: (sel: Selection[]) => void;
}

export function ChildSelector({ children, onChange }: Props) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [picks, setPicks] = useState<Record<string, { selected: boolean; roomId: string }>>({});

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("checkin_rooms")
        .select("id, name, min_age_months, max_age_months, sort_order")
        .eq("active", true)
        .order("sort_order");
      const list = (data as Room[]) ?? [];
      setRooms(list);
      const init: Record<string, { selected: boolean; roomId: string }> = {};
      for (const c of children) {
        init[c.id] = { selected: true, roomId: suggestRoomId(c.date_of_birth, list) ?? "" };
      }
      setPicks(init);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children.map((c) => c.id).join(",")]);

  useEffect(() => {
    const sel = Object.entries(picks)
      .filter(([, v]) => v.selected && v.roomId)
      .map(([childId, v]) => ({ childId, roomId: v.roomId }));
    onChange(sel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picks]);

  return (
    <div className="space-y-3">
      {children.map((c) => {
        const p = picks[c.id];
        return (
          <div
            key={c.id}
            className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-card p-4"
          >
            <Checkbox
              checked={p?.selected ?? false}
              onCheckedChange={(v) =>
                setPicks((prev) => ({ ...prev, [c.id]: { ...prev[c.id], selected: !!v } }))
              }
              className="h-6 w-6"
            />
            {c.photo_url ? (
              <img src={c.photo_url} alt="" className="h-12 w-12 rounded-full object-cover" />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                {c.first_name?.[0] ?? "?"}
              </div>
            )}
            <div className="min-w-[140px] flex-1">
              <div className="font-medium">
                {c.first_name} {c.last_name}
              </div>
              <div className="text-xs text-muted-foreground">{ageLabel(c.date_of_birth)}</div>
              {c.allergies && (
                <div className="mt-1 inline-flex items-center gap-1 rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                  <AlertTriangle className="h-3 w-3" /> {c.allergies}
                </div>
              )}
            </div>
            <select
              value={p?.roomId ?? ""}
              onChange={(e) =>
                setPicks((prev) => ({ ...prev, [c.id]: { ...prev[c.id], roomId: e.target.value } }))
              }
              className="h-11 min-w-[180px] rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Select a room…</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        );
      })}
    </div>
  );
}
