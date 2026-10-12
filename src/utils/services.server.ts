// Worship service planning: the server-side work that is not a server function.
//
// Right now that is one thing — the scheduled reminders for people on a service
// team. It goes through the EXISTING scheduler (`service.assignment_reminder`
// in `RECURRING_JOBS`) and the EXISTING push category (`serve`), so a church's
// notification preferences keep working and there is no second mechanism to
// understand or to fail silently.

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  ASSIGNMENT_DAY_BEFORE_DAYS,
  ASSIGNMENT_REPLY_CHASE_DAYS,
  assignmentReminderWindow,
  type JobData,
} from "@/lib/scheduler";
import { resolveTimeZone, TIMEZONE_SETTING_KEY, zonedDayKey } from "@/lib/timezone";
import { sendPushToUsers } from "./push.server";

interface AssignmentRow {
  id: string;
  plan_id: string;
  position_id: string;
  person_id: string;
  status: string;
  reminded_at: string | null;
}

/**
 * Two nudges, both idempotent:
 *
 *   * people who have not replied to an invitation for a service in the next
 *     week get asked again, while the scheduler still has time to find somebody
 *     else;
 *   * people who accepted get a plain "you are on tomorrow" the day before.
 *
 * `reminded_at` is stamped as each person is notified, so running the job twice
 * in a day sends nothing twice — which is the rule for every handler the
 * scheduler drives.
 */
export async function sendServiceAssignmentReminders(): Promise<JobData> {
  const { data: setting } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", TIMEZONE_SETTING_KEY)
    .maybeSingle();
  const timeZone = resolveTimeZone(setting?.value ?? null);
  const today = zonedDayKey(new Date(), timeZone);

  const chase = assignmentReminderWindow(today, ASSIGNMENT_REPLY_CHASE_DAYS);
  const { data: plans } = await supabaseAdmin
    .from("service_plans")
    .select("id, title, service_date")
    .eq("is_template", false)
    .eq("status", "published")
    .gte("service_date", chase.from)
    .lte("service_date", chase.to);
  if (!plans || plans.length === 0) return { plans: 0, reminded: 0 };

  const planById = new Map(plans.map((p) => [p.id, p]));
  const { data: assignments } = await supabaseAdmin
    .from("service_assignments")
    .select("id, plan_id, position_id, person_id, status, reminded_at")
    .in(
      "plan_id",
      plans.map((p) => p.id),
    );
  if (!assignments || assignments.length === 0) return { plans: plans.length, reminded: 0 };

  const dayBefore = assignmentReminderWindow(today, ASSIGNMENT_DAY_BEFORE_DAYS).to;
  const positionIds = [...new Set(assignments.map((a) => a.position_id))];
  const { data: positions } = positionIds.length
    ? await supabaseAdmin.from("service_positions").select("id, name").in("id", positionIds)
    : { data: [] };
  const positionName = new Map((positions ?? []).map((p) => [p.id, p.name]));

  const toChase: AssignmentRow[] = [];
  const toRemind: AssignmentRow[] = [];
  for (const a of assignments as AssignmentRow[]) {
    const plan = planById.get(a.plan_id);
    if (!plan?.service_date) continue;
    const day = plan.service_date.slice(0, 10);
    // Already nudged today? Leave them alone.
    if (a.reminded_at && zonedDayKey(new Date(a.reminded_at), timeZone) === today) continue;
    if (a.status === "pending") toChase.push(a);
    else if (a.status === "accepted" && day <= dayBefore) toRemind.push(a);
  }

  let reminded = 0;
  const stamp = new Date().toISOString();

  for (const [group, rows] of [
    ["chase", toChase],
    ["remind", toRemind],
  ] as const) {
    for (const a of rows) {
      const plan = planById.get(a.plan_id);
      if (!plan) continue;
      const role = positionName.get(a.position_id) ?? "your position";
      const when = plan.service_date ? plan.service_date.slice(0, 10) : "";
      const result = await sendPushToUsers({
        userIds: [a.person_id],
        category: "serve",
        title:
          group === "chase" ? `Can you serve? ${plan.title}` : `Serving tomorrow: ${plan.title}`,
        body:
          group === "chase"
            ? `${role} on ${when}. Tap to accept or decline.`
            : `${role} on ${when}. Thank you for serving!`,
        url: "/app/schedule",
        tag: `service-assignment-${a.id}`,
      });
      if (result.sent > 0 || result.failed > 0) reminded += 1;
      await supabaseAdmin.from("service_assignments").update({ reminded_at: stamp }).eq("id", a.id);
    }
  }

  return {
    plans: plans.length,
    chased: toChase.length,
    day_before: toRemind.length,
    reminded,
  };
}
