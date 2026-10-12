import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";

const SCHEDULE_TABLES = [
  "events",
  "event_overrides",
  "programs",
  "volunteer_opportunities",
  "facility_reservations",
  "facility_rental_requests",
  "facility_bookings",
  "facilities",
] as const;

type Options = {
  /** Called (debounced) on any change to a scheduled table. */
  onChange?: () => void;
  /** React Query keys to invalidate on any change. */
  invalidateKeys?: QueryKey[];
  /** Debounce window in ms (default 250). */
  debounceMs?: number;
  /** Optional subset of tables (defaults to all scheduled tables). */
  tables?: readonly string[];
};

/**
 * Subscribes to Postgres changes on all scheduled tables and triggers a
 * debounced refresh / query invalidation. One channel per mounting surface.
 */
export function useScheduleRealtime({
  onChange,
  invalidateKeys,
  debounceMs = 250,
  tables = SCHEDULE_TABLES,
}: Options) {
  const queryClient = useQueryClient();
  const onChangeRef = useRef(onChange);
  const keysRef = useRef(invalidateKeys);
  onChangeRef.current = onChange;
  keysRef.current = invalidateKeys;

  useEffect(() => {
    const channelName = `schedule-rt-${Math.random().toString(36).slice(2, 10)}`;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const fire = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        onChangeRef.current?.();
        const keys = keysRef.current;
        if (keys && keys.length) {
          for (const k of keys) queryClient.invalidateQueries({ queryKey: k });
        }
      }, debounceMs);
    };

    let channel = supabase.channel(channelName);
    for (const t of tables) {
      channel = (
        channel as unknown as {
          on: (e: string, f: Record<string, string>, cb: () => void) => typeof channel;
        }
      ).on("postgres_changes", { event: "*", schema: "public", table: t }, fire);
    }
    channel.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounceMs, tables.join("|")]);
}
