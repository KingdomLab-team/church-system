import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import { attendanceSeries, type AttendanceRow } from "@/lib/service-attendance";
import {
  attendanceByWeek,
  givingByFund,
  givingYearOverYear,
  groupHealth,
  newPeopleFunnel,
  volunteerCoverage,
} from "@/lib/reports";

async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const roles = (data ?? []).map((r) => r.role);
  if (!roles.some((r) => r === "admin" || r === "superadmin" || r === "leader"))
    throw new Error("Forbidden");
  return { isAdmin: roles.some((r) => r === "admin" || r === "superadmin") };
}

/**
 * Every report on the admin Reports page, aggregated server-side from the
 * last two years of data. Staff only; giving figures are admin only and come
 * back empty for leaders.
 */
export const getReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { isAdmin } = await assertStaff(context.userId);
    const now = new Date();
    const twoYearsAgo = new Date(Date.UTC(now.getUTCFullYear() - 1, 0, 1)).toISOString();
    const yearAgo = new Date(now.getTime() - 366 * 86_400_000).toISOString();
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 86_400_000).toISOString();
    const sixtyDaysAhead = new Date(now.getTime() + 60 * 86_400_000).toISOString();

    const [gifts, checkins, groups, members, meetings, contacts, profiles, opps] =
      await Promise.all([
        isAdmin
          ? supabaseAdmin
              .from("donations")
              .select("donated_at, amount_cents, fund")
              .gte("donated_at", twoYearsAgo)
              .limit(50000)
          : Promise.resolve({
              data: [] as { donated_at: string; amount_cents: number; fund: string | null }[],
            }),
        supabaseAdmin
          .from("checkin_sessions")
          .select("service_date, room_id")
          .gte("service_date", yearAgo.slice(0, 10))
          .limit(50000),
        supabaseAdmin.from("groups").select("id, name, group_type"),
        supabaseAdmin.from("group_members").select("group_id, status"),
        supabaseAdmin
          .from("group_meetings")
          .select("id, group_id, meets_at")
          .gte("meets_at", new Date(now.getTime() - 365 * 86_400_000).toISOString()),
        supabaseAdmin
          .from("contacts")
          .select("created_at, contact_type, source, email")
          .gte("created_at", yearAgo),
        supabaseAdmin.from("profiles").select("email, affiliation, created_at"),
        supabaseAdmin
          .from("volunteer_opportunities")
          .select("id, title, starts_at, capacity, role, program_id")
          .eq("is_active", true)
          .gte("starts_at", now.toISOString())
          .lte("starts_at", sixtyDaysAhead),
      ]);

    // Headcounts taken on Sunday. Until these existed the attendance trend was
    // children's check-in alone, so a church could look like it was shrinking
    // because fewer toddlers came.
    const { data: counted } = await supabaseAdmin
      .from("service_attendance")
      .select(
        "id, service_date, service_name, campus_id, adults, children, youth, online, children_from_checkin, notes",
      )
      .gte("service_date", yearAgo.slice(0, 10))
      .limit(5000);
    const checkinByDate: Record<string, number> = {};
    for (const c of checkins.data ?? []) {
      const date = (c.service_date ?? "").slice(0, 10);
      if (!date) continue;
      checkinByDate[date] = (checkinByDate[date] ?? 0) + 1;
    }
    const meetingIds = (meetings.data ?? [])
      .filter((m) => m.meets_at >= ninetyDaysAgo)
      .map((m) => m.id);
    const [attendance, counts] = await Promise.all([
      meetingIds.length
        ? supabaseAdmin
            .from("group_attendance")
            .select("meeting_id, present")
            .in("meeting_id", meetingIds)
        : Promise.resolve({ data: [] as { meeting_id: string; present: boolean }[] }),
      (opps.data ?? []).length
        ? supabaseAdmin.rpc("get_volunteer_signup_counts", {
            _opp_ids: (opps.data ?? []).map((o) => o.id),
          })
        : Promise.resolve({ data: [] as { opportunity_id: string; signup_count: number }[] }),
    ]);

    const giftRows = (gifts.data ?? []).map((g) => ({
      donated_at: g.donated_at ?? "",
      amount_cents: g.amount_cents,
      fund: g.fund,
    }));
    return {
      isAdmin,
      generated_at: now.toISOString(),
      giving_by_fund: givingByFund(giftRows, 12, now),
      giving_yoy: givingYearOverYear(giftRows, now),
      attendance: attendanceByWeek(
        (checkins.data ?? []).map((c) => ({
          service_date: c.service_date ?? "",
          room_id: c.room_id,
        })),
        26,
        now,
      ),
      // The congregation's own numbers, with the children's check-in figure
      // kept as its OWN series on every point rather than folded in.
      attendance_points: attendanceSeries((counted ?? []) as AttendanceRow[], checkinByDate),
      groups: groupHealth(
        groups.data ?? [],
        (members.data ?? []).map((m) => ({ group_id: m.group_id, status: m.status ?? "active" })),
        meetings.data ?? [],
        (attendance.data ?? []).map((a) => ({
          meeting_id: a.meeting_id,
          present: a.present ?? false,
        })),
        now,
      ),
      funnel: newPeopleFunnel(
        (contacts.data ?? []).map((c) => ({
          created_at: c.created_at ?? "",
          contact_type: c.contact_type ?? "visitor",
          source: c.source,
          email: c.email,
        })),
        (profiles.data ?? []).map((p) => ({
          email: p.email,
          affiliation: p.affiliation,
          created_at: p.created_at ?? "",
        })),
        12,
        now,
      ),
      coverage: volunteerCoverage(
        opps.data ?? [],
        (counts.data ?? []).map((r) => ({
          opportunity_id: r.opportunity_id,
          signup_count: Number(r.signup_count),
        })),
        60,
        now,
      ),
    };
  });
