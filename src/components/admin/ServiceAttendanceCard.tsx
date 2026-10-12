import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  attendanceCsvRows,
  attendanceSeries,
  summarizeAttendance,
  totalAttendance,
  type AttendanceRow,
} from "@/lib/service-attendance";
import { useCampus } from "@/hooks/useCampus";
import { deleteAttendance, listAttendance, saveAttendance } from "@/utils/attendance.functions";

function toCsv(rows: string[][]): string {
  return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
}

/**
 * Admin → Reports → Service attendance.
 *
 * The entry form comes FIRST and is deliberately big-fingered: the person using
 * it is standing at the back of a room on a Sunday morning holding a phone, and
 * a form that is fiddly on a phone simply does not get filled in.
 */
export function ServiceAttendanceCard() {
  const queryClient = useQueryClient();
  const campus = useCampus();
  const save = useServerFn(saveAttendance);
  const remove = useServerFn(deleteAttendance);

  const q = useQuery({
    queryKey: ["admin", "attendance"],
    queryFn: () => listAttendance({ data: { weeks: 26 } }),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "attendance"] });

  const all: AttendanceRow[] = q.data?.rows ?? [];
  const rows = campus.filter(all);
  const points = attendanceSeries(rows, q.data?.checkinByDate ?? {});
  const summary = summarizeAttendance(points);

  function exportCsv() {
    const blob = new Blob([toCsv(attendanceCsvRows(points))], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "service-attendance.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <EntryForm
        defaultDate={q.data?.today ?? new Date().toISOString().slice(0, 10)}
        defaultCampusId={campus.defaultCampusId}
        onSaved={refresh}
      />

      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-xl text-primary">
              <Users className="h-5 w-5" /> Attendance
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Averages count only the Sundays somebody actually counted — a forgotten count is
              missing data, not an empty church.
            </p>
          </div>
          <Button variant="outline" onClick={exportCsv} disabled={points.length === 0}>
            <Download className="mr-1 h-4 w-4" /> CSV
          </Button>
        </div>

        {q.isPending ? (
          <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
        ) : points.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Nothing counted yet. Use the form above after this Sunday.
          </p>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <Stat label="Sundays counted" value={String(summary.sundays)} />
              <Stat label="Average in person" value={String(summary.averageInPerson)} />
              <Stat label="Average online" value={String(summary.averageOnline)} />
              <Stat label="Average total" value={String(summary.averageTotal)} />
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="p-2 font-medium">Date</th>
                    <th className="p-2 font-medium">Adults</th>
                    <th className="p-2 font-medium">Youth</th>
                    <th className="p-2 font-medium">Children</th>
                    <th className="p-2 font-medium">In person</th>
                    <th className="p-2 font-medium">Online</th>
                    <th className="p-2 font-medium">Total</th>
                    <th className="p-2 font-medium" title="Kept as its own line, not folded in">
                      Children checked in
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...points].reverse().map((p) => (
                    <tr key={p.date} className="border-b border-border">
                      <td className="p-2">{p.date}</td>
                      <td className="p-2">{p.adults}</td>
                      <td className="p-2">{p.youth}</td>
                      <td className="p-2">{p.children}</td>
                      <td className="p-2">{p.inPerson}</td>
                      <td className="p-2">{p.online}</td>
                      <td className="p-2 font-medium">{p.total}</td>
                      <td className="p-2 text-muted-foreground">
                        {p.checkedInChildren}
                        {p.services === 0 && (
                          <span className="ml-1 text-xs">(nobody counted the room)</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {rows.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-6">
          <h3 className="font-display text-lg text-primary">Counts you have entered</h3>
          <ul className="mt-3 space-y-2">
            {[...rows]
              .sort((a, b) => b.service_date.localeCompare(a.service_date))
              .slice(0, 20)
              .map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"
                >
                  <div>
                    <span className="font-medium">{r.service_date}</span>
                    <span className="ml-2 text-muted-foreground">{r.service_name}</span>
                    <span className="ml-2 text-muted-foreground">{totalAttendance(r)} people</span>
                    {r.notes && (
                      <div className="mt-0.5 text-xs text-muted-foreground">{r.notes}</div>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      if (!window.confirm(`Delete the count for ${r.service_date}?`)) return;
                      try {
                        await remove({ data: { id: r.id } });
                        refresh();
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : "Could not delete");
                      }
                    }}
                  >
                    Delete
                  </Button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl text-primary">{value}</div>
    </div>
  );
}

function EntryForm({
  defaultDate,
  defaultCampusId,
  onSaved,
}: {
  defaultDate: string;
  defaultCampusId: string | null;
  onSaved: () => void;
}) {
  const save = useServerFn(saveAttendance);
  const [form, setForm] = useState({
    service_date: defaultDate,
    service_name: "Sunday Service",
    adults: "",
    youth: "",
    children: "",
    online: "",
    children_from_checkin: false,
    notes: "",
  });
  const [saving, setSaving] = useState(false);

  const num = (v: string) => Math.max(0, Math.round(Number(v) || 0));

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="font-display text-xl text-primary">Count this Sunday</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Whoever counts, on a phone, at the back of the room. Leave anything you did not count blank.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="att-date">Date</Label>
          <Input
            id="att-date"
            type="date"
            value={form.service_date}
            onChange={(e) => setForm((p) => ({ ...p, service_date: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="att-service">Service</Label>
          <Input
            id="att-service"
            value={form.service_name}
            onChange={(e) => setForm((p) => ({ ...p, service_name: e.target.value }))}
            placeholder="9am, 11am, Youth…"
          />
        </div>
      </div>

      {/* Big number fields: these are tapped, not typed carefully. */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <NumberField
          id="att-adults"
          label="Adults"
          value={form.adults}
          onChange={(v) => setForm((p) => ({ ...p, adults: v }))}
        />
        <NumberField
          id="att-youth"
          label="Youth"
          value={form.youth}
          onChange={(v) => setForm((p) => ({ ...p, youth: v }))}
        />
        <NumberField
          id="att-children"
          label="Children"
          value={form.children}
          onChange={(v) => setForm((p) => ({ ...p, children: v }))}
          disabled={form.children_from_checkin}
        />
        <NumberField
          id="att-online"
          label="Online"
          value={form.online}
          onChange={(v) => setForm((p) => ({ ...p, online: v }))}
        />
      </div>

      <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-border p-3">
        <div>
          <Label htmlFor="att-from-checkin">Use the children&apos;s check-in count</Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            If you already check children in, take the number from there instead of counting twice —
            the two can then never disagree on a report.
          </p>
        </div>
        <Switch
          id="att-from-checkin"
          checked={form.children_from_checkin}
          onCheckedChange={(v) => setForm((p) => ({ ...p, children_from_checkin: v }))}
        />
      </div>

      <div className="mt-3 space-y-1.5">
        <Label htmlFor="att-notes">Notes (optional)</Label>
        <Textarea
          id="att-notes"
          rows={2}
          value={form.notes}
          onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
          placeholder="Snow, guest speaker, baptism Sunday…"
        />
      </div>

      <Button
        className="mt-4 w-full sm:w-auto"
        disabled={saving || !form.service_date}
        onClick={async () => {
          setSaving(true);
          try {
            await save({
              data: {
                id: null,
                service_date: form.service_date,
                service_name: form.service_name.trim() || "Sunday Service",
                campus_id: defaultCampusId,
                adults: num(form.adults),
                youth: num(form.youth),
                children: num(form.children),
                online: num(form.online),
                children_from_checkin: form.children_from_checkin,
                notes: form.notes.trim() || null,
              },
            });
            toast.success("Counted. Thank you.");
            setForm((p) => ({ ...p, adults: "", youth: "", children: "", online: "", notes: "" }));
            onSaved();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not save that count");
          } finally {
            setSaving(false);
          }
        }}
      >
        {saving ? "Saving…" : "Save the count"}
      </Button>
    </div>
  );
}

function NumberField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        className="h-12 text-lg"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder="0"
      />
    </div>
  );
}
