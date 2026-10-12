// Church-local time.
//
// Everything scheduled in this product is scheduled for a church's own morning,
// not the server's. The server runs in UTC (Vercel) or in whatever zone a
// self-hosted box happens to use, so "9am" has to be resolved against a real
// IANA zone before it becomes an instant.
//
// No new dependency: `Intl.DateTimeFormat` already knows every zone and every
// DST rule, and Node ships the full ICU data set. Everything below is built on
// it, and everything is pure so it can be unit-tested across DST boundaries.

/** The `app_settings` key holding the church's IANA zone. */
export const TIMEZONE_SETTING_KEY = "church.timezone";

/** Default zone for a fresh install. Churches change it in Settings → Church Info. */
export const DEFAULT_TIMEZONE = "America/New_York";

/**
 * IANA zones offered in the settings picker. Deliberately short: these cover
 * the United States plus the zones a church plant abroad is most likely to
 * need. A church in a zone that is not listed can still have any valid IANA
 * name stored (the resolver accepts anything `Intl` accepts).
 */
export const COMMON_TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "America/Puerto_Rico",
  "America/Toronto",
  "America/Vancouver",
  "America/Mexico_City",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Paris",
  "Europe/Kyiv",
  "Africa/Lagos",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Asia/Jerusalem",
  "Asia/Manila",
  "Asia/Seoul",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
  "UTC",
] as const;

/**
 * The settings picker's options. Labels name the region a church would
 * recognize, because "America/Phoenix" means nothing to a church secretary.
 */
export const TIMEZONE_OPTIONS: { value: string; label: string }[] = [
  { value: "America/New_York", label: "Eastern — New York, Atlanta, Nashville" },
  { value: "America/Chicago", label: "Central — Chicago, Dallas, Nashville (CT)" },
  { value: "America/Denver", label: "Mountain — Denver, Salt Lake City" },
  { value: "America/Phoenix", label: "Arizona — Phoenix (no daylight saving)" },
  { value: "America/Los_Angeles", label: "Pacific — Los Angeles, Seattle" },
  { value: "America/Anchorage", label: "Alaska — Anchorage" },
  { value: "Pacific/Honolulu", label: "Hawaii — Honolulu" },
  { value: "America/Puerto_Rico", label: "Atlantic — Puerto Rico" },
  { value: "America/Toronto", label: "Canada Eastern — Toronto" },
  { value: "America/Vancouver", label: "Canada Pacific — Vancouver" },
  { value: "America/Mexico_City", label: "Mexico — Mexico City" },
  { value: "America/Sao_Paulo", label: "Brazil — São Paulo" },
  { value: "Europe/London", label: "United Kingdom — London" },
  { value: "Europe/Dublin", label: "Ireland — Dublin" },
  { value: "Europe/Paris", label: "Central Europe — Paris, Berlin, Madrid" },
  { value: "Europe/Kyiv", label: "Eastern Europe — Kyiv" },
  { value: "Africa/Lagos", label: "West Africa — Lagos" },
  { value: "Africa/Nairobi", label: "East Africa — Nairobi" },
  { value: "Africa/Johannesburg", label: "South Africa — Johannesburg" },
  { value: "Asia/Jerusalem", label: "Israel — Jerusalem" },
  { value: "Asia/Manila", label: "Philippines — Manila" },
  { value: "Asia/Seoul", label: "Korea — Seoul" },
  { value: "Asia/Tokyo", label: "Japan — Tokyo" },
  { value: "Australia/Sydney", label: "Australia Eastern — Sydney" },
  { value: "Pacific/Auckland", label: "New Zealand — Auckland" },
  { value: "UTC", label: "UTC (no local offset)" },
];

/** True when `Intl` recognizes the zone. Used to validate what a church typed. */
export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Fall back to the default when a setting is blank or not a real zone. */
export function resolveTimeZone(value: string | null | undefined): string {
  const tz = (value ?? "").trim();
  return isValidTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
}

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number;
  second: number;
}

const PART_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = PART_FORMATTERS.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    PART_FORMATTERS.set(timeZone, f);
  }
  return f;
}

/** The wall-clock reading of `date` in `timeZone`. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = formatter(resolveTimeZone(timeZone)).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes): number => {
    const v = parts.find((p) => p.type === type)?.value ?? "0";
    return Number(v);
  };
  const hour = get("hour");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: hour === 24 ? 0 : hour, // some engines report midnight as 24
    minute: get("minute"),
    second: get("second"),
  };
}

/**
 * The zone's offset from UTC at `date`, in milliseconds (east of UTC positive).
 * Derived by reading the wall clock in the zone and diffing it against the same
 * reading interpreted as UTC — which is exactly what an offset is.
 */
export function timeZoneOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * The instant at which the wall clock in `timeZone` reads the given local time.
 *
 * Two passes: guess by treating the local time as UTC and subtracting the
 * offset there, then re-check the offset at the guessed instant and correct if
 * DST moved it. That second pass is what makes the spring-forward and
 * fall-back weekends come out right.
 *
 * Times that do not exist (the skipped hour on spring-forward) land on the
 * instant just after the jump; times that happen twice (fall-back) resolve to
 * the first occurrence, which is the conventional behavior.
 */
export function zonedTimeToUtc(
  local: { year: number; month: number; day: number; hour?: number; minute?: number },
  timeZone: string,
): Date {
  const tz = resolveTimeZone(timeZone);
  const naive = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour ?? 0,
    local.minute ?? 0,
    0,
  );
  const firstOffset = timeZoneOffsetMs(new Date(naive), tz);
  const firstGuess = naive - firstOffset;
  const secondOffset = timeZoneOffsetMs(new Date(firstGuess), tz);
  if (secondOffset === firstOffset) return new Date(firstGuess);
  return new Date(naive - secondOffset);
}

/** YYYY-MM-DD as the church would write it today. */
export function zonedDayKey(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Day of week in the church's zone (0 = Sunday), matching `Date.getDay()`. */
export function zonedDayOfWeek(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  // Date.UTC on the zone's wall-clock date gives that calendar date's weekday.
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}

/** "9:00 AM CST" style label for admin copy. */
export function formatInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: resolveTimeZone(timeZone),
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** "UTC-05:00" for the settings picker, so a church can sanity-check its choice. */
export function timeZoneOffsetLabel(timeZone: string, at: Date = new Date()): string {
  const ms = timeZoneOffsetMs(at, timeZone);
  const sign = ms < 0 ? "-" : "+";
  const total = Math.abs(Math.round(ms / 60_000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `UTC${sign}${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}
