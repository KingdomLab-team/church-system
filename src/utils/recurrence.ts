// Custom recurrence rule engine. Supports daily/weekly/monthly/yearly with
// flexible byweekday, day-of-month, nth-weekday, and end rules (never / until / count).
//
// Used by events, programs, volunteer opportunities, and facility reservations.

export type Weekday = "SU" | "MO" | "TU" | "WE" | "TH" | "FR" | "SA";

export const WEEKDAYS: Weekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
export const WEEKDAY_LABEL: Record<Weekday, string> = {
  SU: "Sun",
  MO: "Mon",
  TU: "Tue",
  WE: "Wed",
  TH: "Thu",
  FR: "Fri",
  SA: "Sat",
};
const DOW_TO_WK: Weekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export type Frequency = "daily" | "weekly" | "monthly" | "yearly";
export type MonthlyMode = "day_of_month" | "nth_weekday";

export type EndRule =
  | { type: "never" }
  | { type: "until"; date: string } // YYYY-MM-DD
  | { type: "count"; n: number };

export interface RecurrenceRule {
  freq: Frequency;
  interval: number; // >=1
  byweekday?: Weekday[]; // weekly only
  monthlyMode?: MonthlyMode; // monthly only
  bymonthday?: number; // monthly + day_of_month (1-31)
  nth?: number; // monthly + nth_weekday (1..5 or -1 for last)
  weekday?: Weekday; // monthly + nth_weekday
  bymonth?: number; // yearly (1-12)
  bymonthday2?: number; // yearly day-of-month
  end: EndRule;
}

const HARD_LIMIT = 5000;

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function nthWeekdayOfMonth(
  year: number,
  month0: number,
  weekdayIdx: number,
  n: number,
): Date | null {
  if (n === -1) {
    // last weekday of month
    const last = new Date(year, month0 + 1, 0);
    const offset = (last.getDay() - weekdayIdx + 7) % 7;
    return new Date(year, month0, last.getDate() - offset);
  }
  const first = new Date(year, month0, 1);
  const offset = (weekdayIdx - first.getDay() + 7) % 7;
  const day = 1 + offset + (n - 1) * 7;
  const lastOfMonth = new Date(year, month0 + 1, 0).getDate();
  if (day > lastOfMonth) return null;
  return new Date(year, month0, day);
}

function withTime(d: Date, ref: Date): Date {
  const out = new Date(d);
  out.setHours(ref.getHours(), ref.getMinutes(), ref.getSeconds(), 0);
  return out;
}

/**
 * Expand a rule starting at `start` and return concrete occurrence Dates that
 * fall within [from, to]. Honors interval, byweekday, monthly modes, and end rule.
 */
export function expandRule(rule: RecurrenceRule, start: Date, from: Date, to: Date): Date[] {
  const out: Date[] = [];
  const interval = Math.max(1, rule.interval || 1);
  const untilDate = rule.end.type === "until" ? new Date(rule.end.date + "T23:59:59") : null;
  const countLimit = rule.end.type === "count" ? Math.max(1, rule.end.n) : HARD_LIMIT;

  let produced = 0;

  const tryPush = (d: Date): "ok" | "stop" | "skip" => {
    if (produced >= countLimit) return "stop";
    if (untilDate && d > untilDate) return "stop";
    produced++;
    if (d > to) return "stop";
    if (d < from) return "skip";
    out.push(new Date(d));
    return "ok";
  };

  if (rule.freq === "daily") {
    const cur = new Date(start);
    while (cur <= to) {
      const r = tryPush(new Date(cur));
      if (r === "stop") break;
      cur.setDate(cur.getDate() + interval);
    }
  } else if (rule.freq === "weekly") {
    const days =
      rule.byweekday && rule.byweekday.length > 0
        ? rule.byweekday.map((w) => DOW_TO_WK.indexOf(w))
        : [start.getDay()];
    days.sort((a, b) => a - b);
    // Anchor on the Sunday of the start's week
    const weekStart = new Date(start);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay());
    weekStart.setHours(0, 0, 0, 0);
    let stopped = false;
    for (let w = 0; !stopped && w < HARD_LIMIT; w++) {
      const baseWeek = new Date(weekStart);
      baseWeek.setDate(baseWeek.getDate() + w * 7 * interval);
      if (baseWeek > to && baseWeek > (untilDate ?? to)) break;
      for (const dow of days) {
        const d = new Date(baseWeek);
        d.setDate(d.getDate() + dow);
        const dt = withTime(d, start);
        if (dt < start) continue;
        const r = tryPush(dt);
        if (r === "stop") {
          stopped = true;
          break;
        }
      }
    }
  } else if (rule.freq === "monthly") {
    let y = start.getFullYear();
    let m = start.getMonth();
    let stepIdx = 0;
    while (stepIdx < HARD_LIMIT) {
      let d: Date | null = null;
      if (rule.monthlyMode === "nth_weekday" && rule.weekday && rule.nth != null) {
        d = nthWeekdayOfMonth(y, m, DOW_TO_WK.indexOf(rule.weekday), rule.nth);
      } else {
        const dom = rule.bymonthday ?? start.getDate();
        const lastOfMonth = new Date(y, m + 1, 0).getDate();
        if (dom <= lastOfMonth) d = new Date(y, m, dom);
      }
      if (d) {
        const dt = withTime(d, start);
        if (dt >= start) {
          const r = tryPush(dt);
          if (r === "stop") break;
        }
      }
      stepIdx++;
      m += interval;
      while (m > 11) {
        m -= 12;
        y++;
      }
      if (new Date(y, m, 1) > to && (!untilDate || new Date(y, m, 1) > untilDate)) break;
    }
  } else if (rule.freq === "yearly") {
    const month0 = (rule.bymonth ?? start.getMonth() + 1) - 1;
    const dom = rule.bymonthday2 ?? start.getDate();
    let y = start.getFullYear();
    while (y < start.getFullYear() + 200) {
      const lastOfMonth = new Date(y, month0 + 1, 0).getDate();
      if (dom <= lastOfMonth) {
        const dt = withTime(new Date(y, month0, dom), start);
        if (dt >= start) {
          const r = tryPush(dt);
          if (r === "stop") break;
        }
      }
      y += interval;
      if (new Date(y, 0, 1) > to && (!untilDate || new Date(y, 0, 1) > untilDate)) break;
    }
  }

  return out;
}

/** Build a human-readable summary like "Weekly on Mon, Wed until Dec 31, 2026". */
export function describeRule(rule: RecurrenceRule | null | undefined, start?: Date): string {
  if (!rule) return "Does not repeat";
  const i = rule.interval || 1;
  const ord = (n: number) => {
    if (n === -1) return "last";
    return ["1st", "2nd", "3rd", "4th", "5th"][n - 1] ?? `${n}th`;
  };
  let body = "";
  if (rule.freq === "daily") body = i === 1 ? "Daily" : `Every ${i} days`;
  else if (rule.freq === "weekly") {
    const days = rule.byweekday?.length
      ? rule.byweekday.map((d) => WEEKDAY_LABEL[d]).join(", ")
      : start
        ? WEEKDAY_LABEL[DOW_TO_WK[start.getDay()]]
        : "";
    body = (i === 1 ? "Weekly" : `Every ${i} weeks`) + (days ? ` on ${days}` : "");
  } else if (rule.freq === "monthly") {
    const every = i === 1 ? "Monthly" : `Every ${i} months`;
    if (rule.monthlyMode === "nth_weekday" && rule.weekday && rule.nth != null) {
      body = `${every} on the ${ord(rule.nth)} ${WEEKDAY_LABEL[rule.weekday]}`;
    } else {
      body = `${every} on day ${rule.bymonthday ?? start?.getDate() ?? ""}`;
    }
  } else if (rule.freq === "yearly") {
    const m = rule.bymonth ?? (start ? start.getMonth() + 1 : 1);
    const d = rule.bymonthday2 ?? start?.getDate() ?? 1;
    const dt = new Date(2000, m - 1, d);
    body =
      (i === 1 ? "Yearly" : `Every ${i} years`) +
      ` on ${dt.toLocaleString(undefined, { month: "long", day: "numeric" })}`;
  }
  if (rule.end.type === "until")
    body += ` until ${new Date(rule.end.date + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
  else if (rule.end.type === "count") body += `, ${rule.end.n} times`;
  return body;
}

/** Convert legacy enum-based recurrence to a new rule. */
export function legacyToRule(
  recurrence: "none" | "daily" | "weekly" | "monthly_nth_weekday",
  start: Date,
  until: string | null,
  count: number | null,
): RecurrenceRule | null {
  if (recurrence === "none") return null;
  const end: EndRule = until
    ? { type: "until", date: until }
    : count
      ? { type: "count", n: count }
      : { type: "never" };
  if (recurrence === "daily") return { freq: "daily", interval: 1, end };
  if (recurrence === "weekly")
    return { freq: "weekly", interval: 1, byweekday: [DOW_TO_WK[start.getDay()]], end };
  // monthly_nth_weekday
  const nth = Math.floor((start.getDate() - 1) / 7) + 1;
  return {
    freq: "monthly",
    interval: 1,
    monthlyMode: "nth_weekday",
    weekday: DOW_TO_WK[start.getDay()],
    nth,
    end,
  };
}
