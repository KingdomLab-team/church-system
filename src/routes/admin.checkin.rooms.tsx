import { createFileRoute, Link } from "@tanstack/react-router";
import { useCampus } from "@/hooks/useCampus";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash } from "lucide-react";

export const Route = createFileRoute("/admin/checkin/rooms")({
  head: () => ({ meta: [{ title: "Rooms · Check-In" }] }),
  component: RoomsPage,
});

interface Room {
  id: string;
  name: string;
  description: string | null;
  min_age_months: number | null;
  max_age_months: number | null;
  capacity: number | null;
  active: boolean;
  sort_order: number;
  /** Multi-site: null means church-wide. */
  campus_id?: string | null;
}

function RoomsPage() {
  const [allRooms, setRooms] = useState<Room[]>([]);
  const campus = useCampus();
  const rooms = campus.filter<Room>(allRooms);
  const [counts, setCounts] = useState<Record<string, number>>({});

  async function load() {
    const { data } = await supabase.from("checkin_rooms").select("*").order("sort_order");
    setRooms((data as Room[]) ?? []);
    const { data: sess } = await supabase
      .from("checkin_sessions")
      .select("room_id")
      .eq("status", "checked_in");
    const c: Record<string, number> = {};
    for (const s of sess ?? []) c[s.room_id] = (c[s.room_id] ?? 0) + 1;
    setCounts(c);
  }
  useEffect(() => {
    void load();
  }, []);

  async function update(id: string, patch: Partial<Room>) {
    const { error } = await supabase.from("checkin_rooms").update(patch).eq("id", id);
    if (error) toast.error(error.message);
    else void load();
  }

  async function add() {
    const { error } = await supabase.from("checkin_rooms").insert({
      name: "New Room",
      sort_order: rooms.length + 1,
    });
    if (error) toast.error(error.message);
    else void load();
  }

  async function remove(r: Room) {
    if ((counts[r.id] ?? 0) > 0) {
      toast.error("Cannot delete a room with active check-ins. Deactivate instead.");
      return;
    }
    if (!confirm(`Delete room "${r.name}"?`)) return;
    const { error } = await supabase.from("checkin_rooms").delete().eq("id", r.id);
    if (error) toast.error(error.message);
    else void load();
  }

  return (
    <div className="p-6 md:p-10">
      <Link
        to="/admin/checkin"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Check-In
      </Link>
      <h1 className="mt-2 font-display text-4xl text-primary">Rooms</h1>

      <div className="mt-6 space-y-2">
        {rooms.map((r) => (
          <div key={r.id} className="rounded-lg border border-border bg-card p-4">
            <div className="grid gap-2 md:grid-cols-[1fr_1fr_120px_120px_120px_auto] md:items-center">
              <Input
                value={r.name}
                onChange={(e) =>
                  setRooms((rs) =>
                    rs.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)),
                  )
                }
                onBlur={() => update(r.id, { name: r.name })}
              />
              <Input
                placeholder="Description"
                value={r.description ?? ""}
                onChange={(e) =>
                  setRooms((rs) =>
                    rs.map((x) => (x.id === r.id ? { ...x, description: e.target.value } : x)),
                  )
                }
                onBlur={() => update(r.id, { description: r.description })}
              />
              <Input
                type="number"
                placeholder="Min mo"
                value={r.min_age_months ?? ""}
                onChange={(e) =>
                  setRooms((rs) =>
                    rs.map((x) =>
                      x.id === r.id
                        ? {
                            ...x,
                            min_age_months: e.target.value === "" ? null : Number(e.target.value),
                          }
                        : x,
                    ),
                  )
                }
                onBlur={() => update(r.id, { min_age_months: r.min_age_months })}
              />
              <Input
                type="number"
                placeholder="Max mo"
                value={r.max_age_months ?? ""}
                onChange={(e) =>
                  setRooms((rs) =>
                    rs.map((x) =>
                      x.id === r.id
                        ? {
                            ...x,
                            max_age_months: e.target.value === "" ? null : Number(e.target.value),
                          }
                        : x,
                    ),
                  )
                }
                onBlur={() => update(r.id, { max_age_months: r.max_age_months })}
              />
              <Input
                type="number"
                placeholder="Capacity"
                value={r.capacity ?? ""}
                onChange={(e) =>
                  setRooms((rs) =>
                    rs.map((x) =>
                      x.id === r.id
                        ? { ...x, capacity: e.target.value === "" ? null : Number(e.target.value) }
                        : x,
                    ),
                  )
                }
                onBlur={() => update(r.id, { capacity: r.capacity })}
              />
              <div className="flex items-center gap-2">
                <Switch checked={r.active} onCheckedChange={(v) => update(r.id, { active: !!v })} />
                <Button variant="ghost" size="icon" onClick={() => remove(r)}>
                  <Trash className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="mt-2 text-xs text-muted-foreground">
              Currently checked in: <span className="font-semibold">{counts[r.id] ?? 0}</span>
              {r.capacity ? ` / ${r.capacity}` : ""}
            </div>
          </div>
        ))}
      </div>

      <Button onClick={add} className="mt-4">
        <Plus className="mr-2 h-4 w-4" /> Add Room
      </Button>
    </div>
  );
}
