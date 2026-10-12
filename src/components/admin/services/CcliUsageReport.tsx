import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ccliUsageCsvRows } from "@/lib/services";
import { getCcliUsage } from "@/utils/services.functions";

/** First and last day of the quarter containing `d`, as YYYY-MM-DD. */
function currentQuarter(d = new Date()): { from: string; to: string } {
  const year = d.getUTCFullYear();
  const startMonth = Math.floor(d.getUTCMonth() / 3) * 3;
  const from = new Date(Date.UTC(year, startMonth, 1));
  const to = new Date(Date.UTC(year, startMonth + 3, 0));
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

/** RFC 4180 quoting: a song title with a comma must not split a column. */
function toCsv(rows: string[][]): string {
  return rows
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
}

/**
 * Song usage over a date range, for the report a church is contractually
 * required to file with CCLI. Small feature, outsized goodwill: doing this by
 * hand means reading back through a quarter of service orders.
 */
export function CcliUsageReport() {
  const quarter = currentQuarter();
  const [from, setFrom] = useState(quarter.from);
  const [to, setTo] = useState(quarter.to);
  const [range, setRange] = useState(quarter);

  const q = useQuery({
    queryKey: ["admin", "ccli-usage", range.from, range.to],
    queryFn: () => getCcliUsage({ data: range }),
  });

  const rows = q.data?.rows ?? [];

  function download() {
    const csv = toCsv(ccliUsageCsvRows(rows));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ccli-usage-${range.from}-to-${range.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <h2 className="font-display text-xl text-primary">CCLI usage report</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Every song used in a dated service plan in this range, with its CCLI number and the dates it
        was sung. A song used twice in one service counts once for that date, which is what CCLI
        asks for. Templates and undated plans are not counted.
      </p>

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="ccli-from">From</Label>
          <Input
            id="ccli-from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-[170px]"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ccli-to">To</Label>
          <Input
            id="ccli-to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="w-[170px]"
          />
        </div>
        <Button variant="outline" disabled={!from || !to} onClick={() => setRange({ from, to })}>
          Run report
        </Button>
        <Button variant="outline" disabled={rows.length === 0} onClick={download}>
          <Download className="mr-1 h-4 w-4" /> Export CSV
        </Button>
      </div>

      {q.isPending ? (
        <p className="mt-6 text-sm text-muted-foreground">Working it out…</p>
      ) : q.isError ? (
        <p className="mt-6 text-sm text-destructive">
          {q.error instanceof Error ? q.error.message : "Could not run the report."}
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">
          No songs were used in a dated service plan between {range.from} and {range.to}.
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="p-2 font-medium">Song</th>
                <th className="p-2 font-medium">CCLI number</th>
                <th className="p-2 font-medium">Author</th>
                <th className="p-2 font-medium">Times used</th>
                <th className="p-2 font-medium">Dates</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.songId} className="border-b border-border">
                  <td className="p-2">{r.title}</td>
                  <td className="p-2">
                    {r.ccliNumber ?? (
                      <span className="text-amber-600">missing — add it to the song</span>
                    )}
                  </td>
                  <td className="p-2">{r.author ?? ""}</td>
                  <td className="p-2">{r.timesUsed}</td>
                  <td className="p-2 text-xs text-muted-foreground">{r.dates.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted-foreground">
            {rows.length} song(s) between {range.from} and {range.to}.
          </p>
        </div>
      )}
    </div>
  );
}
