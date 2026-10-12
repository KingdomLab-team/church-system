import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { Download, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { getReports } from "@/utils/reports.functions";
import { dollars, monthLabel, toCsv, type CsvValue } from "@/lib/reports";
import { fmtMoney } from "@/lib/giving";
import { attendanceCsvRows, summarizeAttendance } from "@/lib/service-attendance";
import { NOINDEX } from "@/lib/seo";

export const Route = createFileRoute("/admin/reports")({
  head: () => ({ meta: [{ title: "Reports" }, NOINDEX] }),
  component: ReportsPage,
});

const PALETTE = [
  "hsl(var(--primary))",
  "hsl(var(--gold))",
  "#2f855a",
  "#805ad5",
  "#dd6b20",
  "#3182ce",
  "#718096",
];

function downloadCsv(name: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function Section({
  title,
  help,
  onExport,
  children,
}: {
  title: string;
  help: string;
  onExport: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-primary">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{help}</p>
        </div>
        <Button size="sm" variant="outline" onClick={onExport}>
          <Download className="mr-1 h-3.5 w-3.5" /> CSV
        </Button>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Delta({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="text-xs text-muted-foreground">no prior period</span>;
  const up = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-sm font-medium ${up ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"}`}
    >
      {up ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
      {up ? "+" : ""}
      {pct}%
    </span>
  );
}

function ReportsPage() {
  const q = useQuery({
    queryKey: ["admin", "reports"],
    queryFn: () => getReports(),
    staleTime: 60_000,
  });
  const r = q.data;

  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Admin</div>
      <h1 className="mt-2 font-display text-4xl text-primary">Reports</h1>
      <p className="mt-2 text-muted-foreground">
        Giving, attendance, groups, new people and volunteer coverage. Every table exports to CSV.
        {r && (
          <span className="text-xs"> Generated {new Date(r.generated_at).toLocaleString()}.</span>
        )}
      </p>

      {q.isPending && (
        <div className="mt-8 text-sm text-muted-foreground">Crunching the numbers…</div>
      )}
      {q.isError && (
        <div className="mt-8 text-sm text-destructive">
          {q.error instanceof Error ? q.error.message : "Could not load reports"}
        </div>
      )}

      {r && (
        <div className="mt-8 grid gap-6">
          {r.isAdmin ? (
            <>
              <GivingByFund data={r.giving_by_fund} />
              <GivingYoy data={r.giving_yoy} />
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
              Giving reports are visible to admins only.
            </div>
          )}
          <Attendance data={r.attendance} points={r.attendance_points} />
          <Groups data={r.groups} />
          <Funnel data={r.funnel} />
          <Coverage data={r.coverage} />
        </div>
      )}
    </div>
  );
}

type Reports = NonNullable<Awaited<ReturnType<typeof getReports>>>;

function GivingByFund({ data }: { data: Reports["giving_by_fund"] }) {
  const config: ChartConfig = Object.fromEntries(
    data.funds.map((f, i) => [f, { label: f, color: PALETTE[i % PALETTE.length] }]),
  );
  const chart = data.rows.map((row) => ({
    month: monthLabel(row.month),
    ...Object.fromEntries(data.funds.map((f) => [f, (row.funds[f] ?? 0) / 100])),
  }));
  const total = data.rows.reduce((s, r) => s + r.total_cents, 0);
  return (
    <Section
      title="Giving by fund"
      help={`Last 12 months, ${fmtMoney(total)} in total across ${data.funds.length} fund${data.funds.length === 1 ? "" : "s"}.`}
      onExport={() =>
        downloadCsv(
          "giving-by-fund.csv",
          toCsv(
            data.rows.map(
              (row) =>
                ({
                  month: row.month,
                  ...Object.fromEntries(data.funds.map((f) => [f, dollars(row.funds[f] ?? 0)])),
                  total: dollars(row.total_cents),
                }) as Record<string, CsvValue>,
            ),
            [
              { key: "month", header: "Month" },
              ...data.funds.map((f) => ({ key: f, header: f })),
              { key: "total", header: "Total" },
            ],
          ),
        )
      }
    >
      {data.funds.length === 0 ? (
        <Empty>No gifts recorded in the last twelve months.</Empty>
      ) : (
        <ChartContainer config={config} className="h-72 w-full aspect-auto">
          <BarChart data={chart}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="month" tickLine={false} axisLine={false} />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
            />
            <ChartTooltip content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            {data.funds.map((f) => (
              <Bar key={f} dataKey={f} stackId="a" fill={`var(--color-${f})`} radius={0} />
            ))}
          </BarChart>
        </ChartContainer>
      )}
    </Section>
  );
}

function GivingYoy({ data }: { data: Reports["giving_yoy"] }) {
  const config: ChartConfig = {
    this_year: { label: "This year", color: PALETTE[0] },
    last_year: { label: "Last year", color: PALETTE[1] },
  };
  const chart = data.rows.map((r) => ({
    label: r.label,
    this_year: r.this_year_cents / 100,
    last_year: r.last_year_cents / 100,
  }));
  return (
    <Section
      title="Giving trend against last year"
      help={`${fmtMoney(data.this_year_total)} so far this year versus ${fmtMoney(data.last_year_total)} for all of last year.`}
      onExport={() =>
        downloadCsv(
          "giving-year-over-year.csv",
          toCsv(
            data.rows.map((r) => ({
              month: r.month,
              this_year: dollars(r.this_year_cents),
              last_year: dollars(r.last_year_cents),
            })),
            [
              { key: "month", header: "Month" },
              { key: "this_year", header: "This year" },
              { key: "last_year", header: "Last year" },
            ],
          ),
        )
      }
    >
      <div className="mb-3 text-sm">
        Year to date against the same months last year: <Delta pct={data.ytd_change_pct} />
      </div>
      <ChartContainer config={config} className="h-64 w-full aspect-auto">
        <LineChart data={chart}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
          />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Line
            type="monotone"
            dataKey="last_year"
            stroke="var(--color-last_year)"
            strokeWidth={2}
            dot={false}
            strokeDasharray="4 4"
          />
          <Line
            type="monotone"
            dataKey="this_year"
            stroke="var(--color-this_year)"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ChartContainer>
    </Section>
  );
}

function Attendance({
  data,
  points,
}: {
  data: Reports["attendance"];
  points: Reports["attendance_points"];
}) {
  // The children's check-in line stays exactly as it was. The congregation's
  // own headcount is added ALONGSIDE it — a church watching its children's
  // ministry still needs that line legible once the bigger number exists.
  const summary = summarizeAttendance(points);
  const counted = summary.sundays > 0;
  const config: ChartConfig = {
    in_person: { label: "In person", color: PALETTE[1] },
    online: { label: "Online", color: PALETTE[2] },
    checked_in: { label: "Children checked in", color: PALETTE[0] },
  };
  const label = (d: string) =>
    new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const chart = counted
    ? points.map((p) => ({
        date: label(p.date),
        in_person: p.inPerson,
        online: p.online,
        checked_in: p.checkedInChildren,
      }))
    : data.rows.map((r) => ({
        date: label(r.service_date),
        in_person: 0,
        online: 0,
        checked_in: r.checked_in,
      }));
  return (
    <Section
      title="Attendance trend"
      help={
        counted
          ? `Last 26 weeks. Average ${summary.averageInPerson} in person and ${summary.averageOnline} online across ${summary.sundays} counted Sunday${summary.sundays === 1 ? "" : "s"}; a Sunday nobody counted is left out rather than counted as zero.`
          : `Children's check-ins per service over the last 26 weeks. Average ${data.average} per service.`
      }
      onExport={() =>
        downloadCsv(
          "attendance.csv",
          counted
            ? attendanceCsvRows(points)
                .map((r) => r.join(","))
                .join("\n")
            : toCsv(data.rows, [
                { key: "service_date", header: "Service date" },
                { key: "checked_in", header: "Children checked in" },
              ]),
        )
      }
    >
      <div className="mb-3 text-sm">
        Children checked in, last four services against the four before:{" "}
        <Delta pct={data.trend_pct} />
      </div>
      {!counted && (
        <div className="mb-3 rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
          This is children&apos;s check-in only, so it misses most of the congregation. Record a
          Sunday headcount in{" "}
          <Link className="underline" to="/admin/attendance">
            Attendance
          </Link>{" "}
          and the whole church appears here.
        </div>
      )}
      {chart.length === 0 ? (
        <Empty>Nothing counted in the last 26 weeks.</Empty>
      ) : (
        <ChartContainer config={config} className="h-64 w-full aspect-auto">
          <LineChart data={chart}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
            <ChartTooltip content={<ChartTooltipContent />} />
            {counted && (
              <Line
                type="monotone"
                dataKey="in_person"
                stroke="var(--color-in_person)"
                strokeWidth={2}
                dot={false}
              />
            )}
            {counted && (
              <Line
                type="monotone"
                dataKey="online"
                stroke="var(--color-online)"
                strokeWidth={2}
                dot={false}
              />
            )}
            <Line
              type="monotone"
              dataKey="checked_in"
              stroke="var(--color-checked_in)"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ChartContainer>
      )}
    </Section>
  );
}

const HEALTH_LABEL = { healthy: "Healthy", watch: "Watch", inactive: "Inactive" } as const;
const HEALTH_CLASS = {
  healthy: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  watch: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  inactive: "bg-muted text-muted-foreground",
} as const;

function Groups({ data }: { data: Reports["groups"] }) {
  return (
    <Section
      title="Group health"
      help="Size, how often each group met in the last 90 days, and how many of its members show up. Watch means fewer than three members or under half attending."
      onExport={() =>
        downloadCsv(
          "group-health.csv",
          toCsv(
            data.map((g) => ({
              name: g.name,
              type: g.group_type,
              members: g.members,
              meetings_90d: g.meetings_90d,
              cadence_days: g.cadence_days,
              avg_present: g.avg_present,
              attendance_pct: g.attendance_pct,
              last_met: g.last_met ? g.last_met.slice(0, 10) : "",
              health: g.health,
            })),
            [
              { key: "name", header: "Group" },
              { key: "type", header: "Type" },
              { key: "members", header: "Members" },
              { key: "meetings_90d", header: "Meetings (90d)" },
              { key: "cadence_days", header: "Days between meetings" },
              { key: "avg_present", header: "Avg present" },
              { key: "attendance_pct", header: "Attendance %" },
              { key: "last_met", header: "Last met" },
              { key: "health", header: "Health" },
            ],
          ),
        )
      }
    >
      {data.length === 0 ? (
        <Empty>No groups yet.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-2 py-2 text-left">Group</th>
                <th className="px-2 py-2 text-right">Members</th>
                <th className="px-2 py-2 text-right">Meetings (90d)</th>
                <th className="px-2 py-2 text-right">Every</th>
                <th className="px-2 py-2 text-right">Avg present</th>
                <th className="px-2 py-2 text-right">Attendance</th>
                <th className="px-2 py-2 text-left">Last met</th>
                <th className="px-2 py-2 text-left">Health</th>
              </tr>
            </thead>
            <tbody>
              {data.map((g) => (
                <tr key={g.id} className="border-t border-border">
                  <td className="px-2 py-2">
                    <Link to="/admin/groups" className="hover:underline">
                      {g.name}
                    </Link>
                    {g.group_type && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {g.group_type.replace(/_/g, " ")}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right">{g.members}</td>
                  <td className="px-2 py-2 text-right">{g.meetings_90d}</td>
                  <td className="px-2 py-2 text-right">
                    {g.cadence_days != null ? `${g.cadence_days}d` : "·"}
                  </td>
                  <td className="px-2 py-2 text-right">{g.avg_present ?? "·"}</td>
                  <td className="px-2 py-2 text-right">
                    {g.attendance_pct != null ? `${g.attendance_pct}%` : "·"}
                  </td>
                  <td className="px-2 py-2">
                    {g.last_met ? new Date(g.last_met).toLocaleDateString() : "never"}
                  </td>
                  <td className="px-2 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${HEALTH_CLASS[g.health]}`}
                    >
                      {HEALTH_LABEL[g.health]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function Funnel({ data }: { data: Reports["funnel"] }) {
  const config: ChartConfig = {
    new_contacts: { label: "New people", color: PALETTE[0] },
    connect_cards: { label: "Connect cards", color: PALETTE[1] },
    app_signups: { label: "App logins", color: PALETTE[2] },
  };
  const chart = data.by_month.map((m) => ({ ...m, month: monthLabel(m.month) }));
  return (
    <Section
      title="New-people funnel"
      help="Everyone first recorded in the last twelve months, and how far they have come."
      onExport={() =>
        downloadCsv(
          "new-people-funnel.csv",
          toCsv(data.stages, [
            { key: "stage", header: "Stage" },
            { key: "count", header: "People" },
            { key: "pct", header: "% of new people" },
          ]) +
            "\n" +
            toCsv(data.by_month, [
              { key: "month", header: "Month" },
              { key: "new_contacts", header: "New people" },
              { key: "connect_cards", header: "Connect cards" },
              { key: "app_signups", header: "App logins" },
            ]),
        )
      }
    >
      <ol className="grid gap-2 sm:grid-cols-5">
        {data.stages.map((s) => (
          <li key={s.stage} className="rounded-lg border border-border p-3">
            <div className="text-2xl font-semibold text-primary">{s.count}</div>
            <div className="text-xs text-muted-foreground">{s.stage}</div>
            <div className="mt-2 h-1.5 w-full rounded bg-muted">
              <div className="h-1.5 rounded bg-gold" style={{ width: `${s.pct}%` }} />
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{s.pct}%</div>
          </li>
        ))}
      </ol>
      <ChartContainer config={config} className="mt-4 h-56 w-full aspect-auto">
        <BarChart data={chart}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="new_contacts" fill="var(--color-new_contacts)" radius={2} />
          <Bar dataKey="connect_cards" fill="var(--color-connect_cards)" radius={2} />
          <Bar dataKey="app_signups" fill="var(--color-app_signups)" radius={2} />
        </BarChart>
      </ChartContainer>
    </Section>
  );
}

const STATUS_CLASS = {
  full: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  short: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  empty: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  uncapped: "bg-muted text-muted-foreground",
} as const;

function Coverage({ data }: { data: Reports["coverage"] }) {
  return (
    <Section
      title="Volunteer coverage"
      help={`Slots in the next 60 days. ${data.open_total} open seat${data.open_total === 1 ? "" : "s"} across ${data.short_count} slot${data.short_count === 1 ? "" : "s"} that still need people.`}
      onExport={() =>
        downloadCsv(
          "volunteer-coverage.csv",
          toCsv(
            data.rows.map((r) => ({
              starts_at: r.starts_at,
              title: r.title,
              role: r.role,
              capacity: r.capacity,
              signed_up: r.signed_up,
              open: r.open,
              status: r.status,
            })),
            [
              { key: "starts_at", header: "Starts" },
              { key: "title", header: "Slot" },
              { key: "role", header: "Role" },
              { key: "capacity", header: "Capacity" },
              { key: "signed_up", header: "Signed up" },
              { key: "open", header: "Open" },
              { key: "status", header: "Status" },
            ],
          ),
        )
      }
    >
      {data.rows.length === 0 ? (
        <Empty>No upcoming volunteer slots in the next 60 days.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-2 py-2 text-left">When</th>
                <th className="px-2 py-2 text-left">Slot</th>
                <th className="px-2 py-2 text-right">Signed up</th>
                <th className="px-2 py-2 text-left">Fill</th>
                <th className="px-2 py-2 text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-2 py-2 whitespace-nowrap">
                    {new Date(r.starts_at).toLocaleString(undefined, {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="px-2 py-2">
                    <Link to="/admin/volunteer" className="hover:underline">
                      {r.title}
                    </Link>
                    {r.role && <span className="ml-2 text-xs text-muted-foreground">{r.role}</span>}
                  </td>
                  <td className="px-2 py-2 text-right">
                    {r.signed_up}
                    {r.capacity != null ? ` / ${r.capacity}` : ""}
                  </td>
                  <td className="px-2 py-2">
                    {r.pct != null && (
                      <div className="h-1.5 w-24 rounded bg-muted">
                        <div
                          className={`h-1.5 rounded ${r.pct >= 100 ? "bg-green-600" : "bg-gold"}`}
                          style={{ width: `${r.pct}%` }}
                        />
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[r.status]}`}
                    >
                      {r.status === "uncapped"
                        ? "No cap"
                        : r.status === "short"
                          ? `${r.open} open`
                          : r.status === "empty"
                            ? "Nobody yet"
                            : "Full"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}
