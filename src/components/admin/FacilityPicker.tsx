import { useCallback, useEffect, useState } from "react";
import { useScheduleRealtime } from "@/hooks/useScheduleRealtime";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";

interface Facility {
  id: string;
  name: string;
}

type SourceType = "event" | "program" | "volunteer_opportunity" | "reservation";

/**
 * Multi-select facility picker. Loads/saves rows in `facility_bookings`
 * for the given (sourceType, sourceId). Pass sourceId=null while creating
 * a new row; the parent should call `saveBookings(newId)` after insert.
 */
export function FacilityPicker({
  sourceType,
  sourceId,
  selected,
  onChange,
  label = "Facilities used",
}: {
  sourceType: SourceType;
  sourceId: string | null;
  selected: string[];
  onChange: (ids: string[]) => void;
  label?: string;
}) {
  const [facilities, setFacilities] = useState<Facility[]>([]);

  const loadFacilities = useCallback(async () => {
    const { data } = await supabase
      .from("facilities")
      .select("id,name")
      .eq("is_active", true)
      .order("display_order")
      .order("name");
    setFacilities((data as Facility[]) ?? []);
  }, []);
  useEffect(() => {
    void loadFacilities();
  }, [loadFacilities]);
  useScheduleRealtime({ onChange: () => void loadFacilities(), tables: ["facilities"] });

  // Optionally load existing selection if parent didn't preload it
  useEffect(() => {
    if (!sourceId || selected.length > 0) return;
    void (async () => {
      const { data } = await supabase
        .from("facility_bookings")
        .select("facility_id")
        .eq("source_type", sourceType)
        .eq("source_id", sourceId);
      onChange(((data ?? []) as { facility_id: string }[]).map((r) => r.facility_id));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId, sourceType]);

  function toggle(id: string) {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else onChange([...selected, id]);
  }

  return (
    <div>
      <Label>{label}</Label>
      {facilities.length === 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">No facilities available.</p>
      ) : (
        <div className="mt-1 grid grid-cols-2 gap-1.5 rounded-md border border-border p-2">
          {facilities.map((f) => (
            <label
              key={f.id}
              className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-accent"
            >
              <Checkbox checked={selected.includes(f.id)} onCheckedChange={() => toggle(f.id)} />
              <span className="truncate">{f.name}</span>
            </label>
          ))}
        </div>
      )}
      <p className="mt-1 text-[11px] text-muted-foreground">
        Selected facilities will appear as busy on the rental calendar.
      </p>
    </div>
  );
}

/** Replace the bookings rows for (sourceType, sourceId) with the given facility ids. */
export async function saveFacilityBookings(
  sourceType: SourceType,
  sourceId: string,
  facilityIds: string[],
): Promise<{ ok: boolean; error?: string }> {
  // Easiest correct approach: delete then insert. Few rows per source.
  const del = await supabase
    .from("facility_bookings")
    .delete()
    .eq("source_type", sourceType)
    .eq("source_id", sourceId);
  if (del.error) return { ok: false, error: del.error.message };
  if (facilityIds.length === 0) return { ok: true };
  const rows = facilityIds.map((facility_id) => ({
    facility_id,
    source_type: sourceType,
    source_id: sourceId,
  }));
  const ins = await supabase.from("facility_bookings").insert(rows);
  if (ins.error) {
    toast.error("Could not save facility bookings", { description: ins.error.message });
    return { ok: false, error: ins.error.message };
  }
  return { ok: true };
}
