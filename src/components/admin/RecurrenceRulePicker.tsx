// Shared recurrence picker. Edits a RecurrenceRule | null (null = does not repeat).
// Used by events, programs, volunteer opportunities, and facility reservations.

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  describeRule,
  WEEKDAYS,
  WEEKDAY_LABEL,
  type Frequency,
  type MonthlyMode,
  type RecurrenceRule,
  type Weekday,
} from "@/utils/recurrence";

interface Props {
  value: RecurrenceRule | null;
  onChange: (v: RecurrenceRule | null) => void;
  /** Reference start date — used for sensible defaults. */
  start?: Date | null;
}

const FREQ_LABEL: Record<"none" | Frequency, string> = {
  none: "Does not repeat",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};

const NTH_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: "1st" },
  { value: 2, label: "2nd" },
  { value: 3, label: "3rd" },
  { value: 4, label: "4th" },
  { value: 5, label: "5th" },
  { value: -1, label: "last" },
];

const DOW_TO_WK: Weekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function defaultRule(freq: Frequency, start?: Date | null): RecurrenceRule {
  const s = start ?? new Date();
  if (freq === "weekly") {
    return { freq, interval: 1, byweekday: [DOW_TO_WK[s.getDay()]], end: { type: "never" } };
  }
  if (freq === "monthly") {
    return {
      freq,
      interval: 1,
      monthlyMode: "nth_weekday",
      weekday: DOW_TO_WK[s.getDay()],
      nth: Math.min(5, Math.floor((s.getDate() - 1) / 7) + 1),
      bymonthday: s.getDate(),
      end: { type: "never" },
    };
  }
  if (freq === "yearly") {
    return {
      freq,
      interval: 1,
      bymonth: s.getMonth() + 1,
      bymonthday2: s.getDate(),
      end: { type: "never" },
    };
  }
  return { freq: "daily", interval: 1, end: { type: "never" } };
}

export function RecurrenceRulePicker({ value, onChange, start }: Props) {
  const rule = value;
  const freqValue: "none" | Frequency = rule?.freq ?? "none";
  const update = (patch: Partial<RecurrenceRule>) => {
    if (!rule) return;
    onChange({ ...rule, ...patch });
  };

  const toggleWeekday = (w: Weekday) => {
    if (!rule || rule.freq !== "weekly") return;
    const cur = new Set(rule.byweekday ?? []);
    if (cur.has(w)) cur.delete(w);
    else cur.add(w);
    update({ byweekday: WEEKDAYS.filter((d) => cur.has(d)) });
  };

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>Repeats</Label>
          <Select
            value={freqValue}
            onValueChange={(v) => {
              if (v === "none") onChange(null);
              else onChange(defaultRule(v as Frequency, start));
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["none", "daily", "weekly", "monthly", "yearly"] as const).map((k) => (
                <SelectItem key={k} value={k}>
                  {FREQ_LABEL[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {rule && (
          <div>
            <Label>Every</Label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                value={rule.interval}
                onChange={(e) => update({ interval: Math.max(1, Number(e.target.value) || 1) })}
              />
              <span className="text-sm text-muted-foreground">
                {rule.freq === "daily"
                  ? "day(s)"
                  : rule.freq === "weekly"
                    ? "week(s)"
                    : rule.freq === "monthly"
                      ? "month(s)"
                      : "year(s)"}
              </span>
            </div>
          </div>
        )}
      </div>

      {rule?.freq === "weekly" && (
        <div>
          <Label>On these days</Label>
          <div className="mt-1 flex flex-wrap gap-1">
            {WEEKDAYS.map((w) => {
              const active = (rule.byweekday ?? []).includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => toggleWeekday(w)}
                  className={`rounded-md border px-2.5 py-1 text-xs ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-accent"}`}
                >
                  {WEEKDAY_LABEL[w]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {rule?.freq === "monthly" && (
        <div className="space-y-2">
          <Label>Monthly pattern</Label>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                checked={rule.monthlyMode !== "nth_weekday"}
                onChange={() => update({ monthlyMode: "day_of_month" satisfies MonthlyMode })}
              />
              On day
              <Input
                type="number"
                min={1}
                max={31}
                className="h-8 w-16"
                value={rule.bymonthday ?? start?.getDate() ?? 1}
                onChange={(e) =>
                  update({
                    monthlyMode: "day_of_month",
                    bymonthday: Math.max(1, Math.min(31, Number(e.target.value) || 1)),
                  })
                }
              />
              of the month
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                checked={rule.monthlyMode === "nth_weekday"}
                onChange={() => update({ monthlyMode: "nth_weekday" })}
              />
              On the
              <Select
                value={String(rule.nth ?? 1)}
                onValueChange={(v) => update({ monthlyMode: "nth_weekday", nth: Number(v) })}
              >
                <SelectTrigger className="h-8 w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NTH_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={String(o.value)}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={rule.weekday ?? (start ? DOW_TO_WK[start.getDay()] : "MO")}
                onValueChange={(v) => update({ monthlyMode: "nth_weekday", weekday: v as Weekday })}
              >
                <SelectTrigger className="h-8 w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WEEKDAYS.map((w) => (
                    <SelectItem key={w} value={w}>
                      {WEEKDAY_LABEL[w]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>
        </div>
      )}

      {rule?.freq === "yearly" && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Month</Label>
            <Select
              value={String(rule.bymonth ?? (start ? start.getMonth() + 1 : 1))}
              onValueChange={(v) => update({ bymonth: Number(v) })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {new Date(2000, m - 1, 1).toLocaleString(undefined, { month: "long" })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Day</Label>
            <Input
              type="number"
              min={1}
              max={31}
              value={rule.bymonthday2 ?? start?.getDate() ?? 1}
              onChange={(e) =>
                update({ bymonthday2: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })
              }
            />
          </div>
        </div>
      )}

      {rule && (
        <div className="space-y-2">
          <Label>Ends</Label>
          <div className="flex flex-col gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                checked={rule.end.type === "never"}
                onChange={() => update({ end: { type: "never" } })}
              />
              Never
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                checked={rule.end.type === "until"}
                onChange={() =>
                  update({
                    end: {
                      type: "until",
                      date:
                        rule.end.type === "until"
                          ? rule.end.date
                          : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
                              .toISOString()
                              .slice(0, 10),
                    },
                  })
                }
              />
              On
              <Input
                type="date"
                className="h-8 w-44"
                value={rule.end.type === "until" ? rule.end.date : ""}
                onChange={(e) => update({ end: { type: "until", date: e.target.value } })}
                disabled={rule.end.type !== "until"}
              />
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                checked={rule.end.type === "count"}
                onChange={() =>
                  update({ end: { type: "count", n: rule.end.type === "count" ? rule.end.n : 10 } })
                }
              />
              After
              <Input
                type="number"
                min={1}
                className="h-8 w-20"
                value={rule.end.type === "count" ? rule.end.n : ""}
                onChange={(e) =>
                  update({ end: { type: "count", n: Math.max(1, Number(e.target.value) || 1) } })
                }
                disabled={rule.end.type !== "count"}
              />
              times
            </label>
          </div>
        </div>
      )}

      <div className="rounded bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground">
        {describeRule(rule, start ?? undefined)}
      </div>
    </div>
  );
}
