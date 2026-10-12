// Reporting: pure aggregation shared by the admin Reports page and the tests.
// Every function takes plain rows and returns plain rows, so the page can
// render charts from them and export them to CSV without touching the
// database twice.

export interface GiftRow {
  donated_at: string;
  amount_cents: number;
  fund: string | null;
}
export interface CheckinRow {
  service_date: string;
  room_id: string | null;
}
export interface GroupRow {
  id: string;
  name: string;
  group_type: string | null;
}
export interface GroupMemberRow {
  group_id: string;
  status: string;
}
export interface MeetingRow {
  id: string;
  group_id: string;
  meets_at: string;
}
export interface AttendanceRow {
  meeting_id: string;
  present: boolean;
}
export interface ContactRow {
  created_at: string;
  contact_type: string;
  source: string | null;
  email: string | null;
}
export interface ProfileRow {
  email: string | null;
  affiliation: string | null;
  created_at: string;
}
export interface OpportunityRow {
  id: string;
  title: string;
  starts_at: string;
  capacity: number | null;
  role: string | null;
  program_id: string | null;
}
export interface SignupCountRow {
  opportunity_id: string;
  signup_count: number;
}

/** "2026-03" for a date, in UTC to keep server and browser consistent. */
export function monthKey(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** The last `n` month keys ending with the month of `now`, oldest first. */
export function lastMonths(n: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(monthKey(d));
  }
  return out;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
}

// ---------------------------------------------------------------------------
// Giving
// ---------------------------------------------------------------------------
export interface FundMonthRow {
  month: string;
  /** fund name -> cents */
  funds: Record<string, number>;
  total_cents: number;
}

/** Giving per fund per month for the last `months` months (zero-filled). */
export function givingByFund(
  gifts: GiftRow[],
  months = 12,
  now = new Date(),
): { rows: FundMonthRow[]; funds: string[] } {
  const keys = lastMonths(months, now);
  const index = new Map(keys.map((k, i) => [k, i]));
  const fundTotals = new Map<string, number>();
  const rows: FundMonthRow[] = keys.map((month) => ({ month, funds: {}, total_cents: 0 }));
  for (const g of gifts) {
    const i = index.get(monthKey(g.donated_at));
    if (i == null) continue;
    const fund = g.fund?.trim() || "Unspecified";
    rows[i].funds[fund] = (rows[i].funds[fund] ?? 0) + g.amount_cents;
    rows[i].total_cents += g.amount_cents;
    fundTotals.set(fund, (fundTotals.get(fund) ?? 0) + g.amount_cents);
  }
  const funds = Array.from(fundTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([f]) => f);
  return { rows, funds };
}

export interface YoyRow {
  month: string;
  /** Calendar month label ("Jan"). */
  label: string;
  this_year_cents: number;
  last_year_cents: number;
}

/** This calendar year against last, by month; future months of this year are null-ish zero. */
export function givingYearOverYear(
  gifts: GiftRow[],
  now = new Date(),
): {
  rows: YoyRow[];
  this_year_total: number;
  last_year_total: number;
  ytd_change_pct: number | null;
} {
  const y = now.getUTCFullYear();
  const rows: YoyRow[] = Array.from({ length: 12 }, (_, m) => ({
    month: `${y}-${String(m + 1).padStart(2, "0")}`,
    label: new Date(Date.UTC(2000, m, 1)).toLocaleString("en-US", {
      month: "short",
      timeZone: "UTC",
    }),
    this_year_cents: 0,
    last_year_cents: 0,
  }));
  for (const g of gifts) {
    const d = new Date(g.donated_at);
    const m = d.getUTCMonth();
    if (d.getUTCFullYear() === y) rows[m].this_year_cents += g.amount_cents;
    else if (d.getUTCFullYear() === y - 1) rows[m].last_year_cents += g.amount_cents;
  }
  const thisTotal = rows.reduce((s, r) => s + r.this_year_cents, 0);
  const lastTotal = rows.reduce((s, r) => s + r.last_year_cents, 0);
  // Year-to-date comparison: same months of last year as have elapsed this year.
  const elapsed = now.getUTCMonth();
  const lastYtd = rows.slice(0, elapsed + 1).reduce((s, r) => s + r.last_year_cents, 0);
  const change = lastYtd > 0 ? Math.round(((thisTotal - lastYtd) / lastYtd) * 1000) / 10 : null;
  return { rows, this_year_total: thisTotal, last_year_total: lastTotal, ytd_change_pct: change };
}

// ---------------------------------------------------------------------------
// Attendance (children's check-in)
// ---------------------------------------------------------------------------
export interface AttendanceWeekRow {
  service_date: string;
  checked_in: number;
}

/** Children checked in per service date, for the last `weeks` weeks, oldest first. */
export function attendanceByWeek(
  checkins: CheckinRow[],
  weeks = 26,
  now = new Date(),
): { rows: AttendanceWeekRow[]; average: number; trend_pct: number | null } {
  const cutoff = new Date(now.getTime() - weeks * 7 * 86_400_000);
  const counts = new Map<string, number>();
  for (const c of checkins) {
    if (new Date(c.service_date) < cutoff) continue;
    counts.set(c.service_date, (counts.get(c.service_date) ?? 0) + 1);
  }
  const rows = Array.from(counts.entries())
    .map(([service_date, checked_in]) => ({ service_date, checked_in }))
    .sort((a, b) => a.service_date.localeCompare(b.service_date));
  const average = rows.length
    ? Math.round((rows.reduce((s, r) => s + r.checked_in, 0) / rows.length) * 10) / 10
    : 0;
  // Trend: last 4 services against the 4 before them.
  const recent = rows.slice(-4);
  const prior = rows.slice(-8, -4);
  const avg = (r: AttendanceWeekRow[]) =>
    r.length ? r.reduce((s, x) => s + x.checked_in, 0) / r.length : 0;
  const trend =
    prior.length === 4 && avg(prior) > 0
      ? Math.round(((avg(recent) - avg(prior)) / avg(prior)) * 1000) / 10
      : null;
  return { rows, average, trend_pct: trend };
}

// ---------------------------------------------------------------------------
// Group health
// ---------------------------------------------------------------------------
export interface GroupHealthRow {
  id: string;
  name: string;
  group_type: string | null;
  members: number;
  meetings_90d: number;
  /** Average days between meetings in the window, null when fewer than 2. */
  cadence_days: number | null;
  /** Average present per meeting that has attendance recorded. */
  avg_present: number | null;
  /** avg_present / members, 0..100. */
  attendance_pct: number | null;
  last_met: string | null;
  health: "healthy" | "watch" | "inactive";
}

export function groupHealth(
  groups: GroupRow[],
  members: GroupMemberRow[],
  meetings: MeetingRow[],
  attendance: AttendanceRow[],
  now = new Date(),
): GroupHealthRow[] {
  const cutoff = now.getTime() - 90 * 86_400_000;
  const memberCount = new Map<string, number>();
  for (const m of members)
    if (m.status === "active") memberCount.set(m.group_id, (memberCount.get(m.group_id) ?? 0) + 1);
  const presentByMeeting = new Map<string, number>();
  const recorded = new Set<string>();
  for (const a of attendance) {
    recorded.add(a.meeting_id);
    if (a.present)
      presentByMeeting.set(a.meeting_id, (presentByMeeting.get(a.meeting_id) ?? 0) + 1);
  }
  return groups
    .map((g): GroupHealthRow => {
      const mine = meetings
        .filter((m) => m.group_id === g.id && new Date(m.meets_at).getTime() <= now.getTime())
        .sort((a, b) => a.meets_at.localeCompare(b.meets_at));
      const recent = mine.filter((m) => new Date(m.meets_at).getTime() >= cutoff);
      let cadence: number | null = null;
      if (recent.length >= 2) {
        const span =
          new Date(recent[recent.length - 1].meets_at).getTime() -
          new Date(recent[0].meets_at).getTime();
        cadence = Math.round(span / 86_400_000 / (recent.length - 1));
      }
      const withAtt = recent.filter((m) => recorded.has(m.id));
      const avgPresent = withAtt.length
        ? Math.round(
            (withAtt.reduce((s, m) => s + (presentByMeeting.get(m.id) ?? 0), 0) / withAtt.length) *
              10,
          ) / 10
        : null;
      const size = memberCount.get(g.id) ?? 0;
      const pct =
        avgPresent != null && size > 0
          ? Math.min(100, Math.round((avgPresent / size) * 100))
          : null;
      const last = mine.length ? mine[mine.length - 1].meets_at : null;
      let health: GroupHealthRow["health"] = "healthy";
      if (recent.length === 0) health = "inactive";
      else if (size < 3 || (pct != null && pct < 50)) health = "watch";
      return {
        id: g.id,
        name: g.name,
        group_type: g.group_type,
        members: size,
        meetings_90d: recent.length,
        cadence_days: cadence,
        avg_present: avgPresent,
        attendance_pct: pct,
        last_met: last,
        health,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// New-people funnel
// ---------------------------------------------------------------------------
export interface FunnelStage {
  stage: string;
  count: number;
  /** Percent of the first stage. */
  pct: number;
}
export interface FunnelMonthRow {
  month: string;
  new_contacts: number;
  connect_cards: number;
  app_signups: number;
}

/**
 * Of the people first recorded in the last `months` months: how many came
 * through a connect card, how many created an app login, how many are now
 * attending regularly (guest) and how many became members.
 */
export function newPeopleFunnel(
  contacts: ContactRow[],
  profiles: ProfileRow[],
  months = 12,
  now = new Date(),
): { stages: FunnelStage[]; by_month: FunnelMonthRow[] } {
  const keys = lastMonths(months, now);
  const index = new Map(keys.map((k, i) => [k, i]));
  const byMonth: FunnelMonthRow[] = keys.map((month) => ({
    month,
    new_contacts: 0,
    connect_cards: 0,
    app_signups: 0,
  }));
  const profileByEmail = new Map<string, ProfileRow>();
  for (const p of profiles) if (p.email) profileByEmail.set(p.email.toLowerCase(), p);
  let total = 0;
  let cards = 0;
  let logins = 0;
  let regulars = 0;
  let members = 0;
  for (const c of contacts) {
    const i = index.get(monthKey(c.created_at));
    if (i == null) continue;
    total++;
    byMonth[i].new_contacts++;
    if (c.source === "connect_card") {
      cards++;
      byMonth[i].connect_cards++;
    }
    const p = c.email ? profileByEmail.get(c.email.toLowerCase()) : undefined;
    if (p) {
      logins++;
      byMonth[i].app_signups++;
    }
    const aff = p?.affiliation ?? null;
    if (c.contact_type === "member" || aff === "member") members++;
    else if (c.contact_type === "guest" || aff === "attendee") regulars++;
  }
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const stages: FunnelStage[] = [
    { stage: "New people", count: total, pct: 100 },
    { stage: "Came via connect card", count: cards, pct: pct(cards) },
    { stage: "Created an app login", count: logins, pct: pct(logins) },
    { stage: "Attending regularly", count: regulars + members, pct: pct(regulars + members) },
    { stage: "Became members", count: members, pct: pct(members) },
  ];
  return { stages, by_month: byMonth };
}

// ---------------------------------------------------------------------------
// Volunteer coverage
// ---------------------------------------------------------------------------
export interface CoverageRow {
  id: string;
  title: string;
  role: string | null;
  starts_at: string;
  capacity: number | null;
  signed_up: number;
  /** capacity - signed_up, never negative; null when no capacity is set. */
  open: number | null;
  pct: number | null;
  status: "full" | "short" | "empty" | "uncapped";
}

/** Upcoming slots within `days` days and how full each one is, soonest first. */
export function volunteerCoverage(
  opps: OpportunityRow[],
  counts: SignupCountRow[],
  days = 60,
  now = new Date(),
): { rows: CoverageRow[]; open_total: number; short_count: number } {
  const to = now.getTime() + days * 86_400_000;
  const c = new Map(counts.map((r) => [r.opportunity_id, Number(r.signup_count)]));
  const rows = opps
    .filter((o) => {
      const t = new Date(o.starts_at).getTime();
      return t >= now.getTime() && t <= to;
    })
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .map((o): CoverageRow => {
      const signed = c.get(o.id) ?? 0;
      const open = o.capacity == null ? null : Math.max(0, o.capacity - signed);
      const pct =
        o.capacity == null || o.capacity === 0
          ? null
          : Math.min(100, Math.round((signed / o.capacity) * 100));
      let status: CoverageRow["status"] = "uncapped";
      if (o.capacity != null)
        status = signed === 0 ? "empty" : signed >= o.capacity ? "full" : "short";
      return {
        id: o.id,
        title: o.title,
        role: o.role,
        starts_at: o.starts_at,
        capacity: o.capacity,
        signed_up: signed,
        open,
        pct,
        status,
      };
    });
  return {
    rows,
    open_total: rows.reduce((s, r) => s + (r.open ?? 0), 0),
    short_count: rows.filter((r) => r.status === "short" || r.status === "empty").length,
  };
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------
export type CsvValue = string | number | boolean | null | undefined;

export function csvEscape(v: CsvValue): string {
  if (v == null) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Rows to CSV text with a header row; `columns` fixes the order and headers. */
export function toCsv<T extends object>(
  rows: T[],
  columns: { key: keyof T & string; header: string }[],
): string {
  const head = columns.map((c) => csvEscape(c.header)).join(",");
  const body = rows.map((r) =>
    columns.map((c) => csvEscape((r as Record<string, CsvValue>)[c.key])).join(","),
  );
  return [head, ...body].join("\n") + "\n";
}

export function dollars(cents: number): string {
  return (cents / 100).toFixed(2);
}
