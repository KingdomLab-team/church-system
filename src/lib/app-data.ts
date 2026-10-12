// Client-side data for the church app's public screens (Home, Events,
// Sermons, Serve). These read through the browser Supabase client so RLS
// applies exactly as it does on the marketing site; React Query keys live
// here too so the layout can prefetch adjacent tabs.

import { supabase } from "@/integrations/supabase/client";
import type { EventRow, EventOverrideRow } from "@/utils/events";
import {
  buildPublicCalendarItems,
  type PublicCalItem,
  type PublicProgramRow,
  type PublicVolunteerRow,
} from "@/utils/public-calendar";

export const appKeys = {
  calendar: (days: number) => ["app", "calendar", days] as const,
  sermons: (limit: number) => ["app", "sermons", limit] as const,
  serve: (userId: string | null) => ["app", "serve", userId ?? "anon"] as const,
  missions: ["app", "missions"] as const,
};

export async function fetchCalendar(days: number, limit = 60): Promise<PublicCalItem[]> {
  const nowIso = new Date().toISOString();
  const [{ data: e }, { data: o }, { data: progs }, { data: opps }] = await Promise.all([
    supabase.from("events").select("*").eq("published", true),
    supabase.from("event_overrides").select("*"),
    supabase
      .from("programs")
      .select(
        "id,title,description,location,kind,meets_starts_at,meets_duration_minutes,meets_recurrence,meets_recurrence_until,meets_recurrence_count",
      )
      .eq("is_active", true),
    supabase
      .from("volunteer_opportunities")
      .select("id,title,description,location,starts_at,ends_at")
      .eq("is_active", true)
      .gte("starts_at", nowIso),
  ]);
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + days);
  return buildPublicCalendarItems({
    events: (e ?? []) as EventRow[],
    eventOverrides: (o ?? []) as EventOverrideRow[],
    programs: (progs ?? []) as PublicProgramRow[],
    opportunities: (opps ?? []) as PublicVolunteerRow[],
    from,
    to,
  })
    .filter((i) => i.startsAt.getTime() >= Date.now() - 60 * 60 * 1000)
    .slice(0, limit);
}

export interface AppSermon {
  id: string;
  youtube_video_id: string;
  title: string;
  series: string | null;
  speaker: string | null;
  preached_on: string | null;
  pdf_url: string | null;
  is_featured: boolean;
}

export async function fetchSermons(limit = 50): Promise<AppSermon[]> {
  const { data } = await supabase
    .from("sermons")
    .select("id,youtube_video_id,title,series,speaker,preached_on,pdf_url,is_featured")
    .eq("is_hidden", false)
    .order("preached_on", { ascending: false, nullsFirst: false })
    .limit(limit);
  return (data as AppSermon[]) ?? [];
}

export interface ServeOpportunity {
  id: string;
  title: string;
  description: string | null;
  role: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  capacity: number | null;
  requires_background_check: boolean;
}

export interface ServeData {
  items: ServeOpportunity[];
  /** Sign-up counts per opportunity (only readable when signed in). */
  counts: Record<string, number>;
  /** opportunity id → the caller's signup id. */
  mine: Record<string, string>;
  /** The caller's background-check status when any slot requires one. */
  checkStatus: string | null;
}

export async function fetchServe(userId: string | null): Promise<ServeData> {
  const nowIso = new Date().toISOString();
  const { data } = await supabase
    .from("volunteer_opportunities")
    .select(
      "id,title,description,role,location,starts_at,ends_at,capacity,requires_background_check",
    )
    .eq("is_active", true)
    .gte("starts_at", nowIso)
    .order("starts_at")
    .limit(60);
  const items = (data as ServeOpportunity[]) ?? [];
  const counts: Record<string, number> = {};
  const mine: Record<string, string> = {};
  if (items.length) {
    const ids = items.map((o) => o.id);
    // Counts come from a count-only RPC: signup rows themselves are visible
    // only to staff and to the person who signed up.
    const [{ data: countRows }, { data: sigs }] = await Promise.all([
      supabase.rpc("get_volunteer_signup_counts", { _opp_ids: ids }),
      userId
        ? supabase
            .from("volunteer_signups")
            .select("id,opportunity_id,user_id")
            .in("opportunity_id", ids)
        : Promise.resolve({
            data: [] as { id: string; opportunity_id: string; user_id: string | null }[],
          }),
    ]);
    for (const r of countRows ?? []) counts[r.opportunity_id] = Number(r.signup_count);
    for (const s of sigs ?? []) {
      if (s.user_id === userId) mine[s.opportunity_id] = s.id;
    }
  }
  let checkStatus: string | null = null;
  if (userId && items.some((o) => o.requires_background_check)) {
    const { data: st } = await supabase.rpc("my_background_check_status");
    checkStatus = (st as string | null) ?? "none";
  }
  return { items, counts, mine, checkStatus };
}

export interface AppMission {
  id: string;
  title: string;
  description: string | null;
  photo_url: string | null;
  location: string | null;
  schedule_note: string | null;
  starts_on: string | null;
  ends_on: string | null;
  is_ongoing: boolean;
  leader_name: string | null;
  cost_cents: number | null;
}

export async function fetchMissions(): Promise<AppMission[]> {
  const { data } = await supabase
    .from("programs")
    .select(
      "id,title,description,photo_url,location,schedule_note,starts_on,ends_on,is_ongoing,leader_name,cost_cents",
    )
    .eq("kind", "mission")
    .eq("is_active", true)
    .order("display_order")
    .order("starts_on", { ascending: false, nullsFirst: false })
    .limit(12);
  return (data as AppMission[]) ?? [];
}

/* ------------------------------ formatting ------------------------------ */

export function fmtDay(d: Date): string {
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export function fmtTime(d: Date): string {
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function fmtDateOnly(iso: string): string {
  return new Date(iso + "T00:00:00").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "Today", "Tomorrow", or the weekday + date. */
export function relativeDay(d: Date, now = new Date()): string {
  const a = new Date(d);
  a.setHours(0, 0, 0, 0);
  const b = new Date(now);
  b.setHours(0, 0, 0, 0);
  const diff = Math.round((a.getTime() - b.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return fmtDay(d);
}
