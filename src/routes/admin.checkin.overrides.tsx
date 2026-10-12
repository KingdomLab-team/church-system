import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listOverrideLog } from "@/utils/checkin-override.functions";
import { ArrowLeft, ShieldAlert } from "lucide-react";

export const Route = createFileRoute("/admin/checkin/overrides")({
  head: () => ({ meta: [{ title: "Override Log · Check-In · Admin" }] }),
  component: OverrideLogPage,
});

function OverrideLogPage() {
  const fetchLog = useServerFn(listOverrideLog);
  const [data, setData] = useState<Awaited<ReturnType<typeof listOverrideLog>> | null>(null);
  useEffect(() => {
    void fetchLog().then(setData);
  }, []);

  const childName = (id: string) => {
    const c = data?.children?.find((x) => x.id === id);
    return c ? `${c.first_name} ${c.last_name}` : "—";
  };
  const staffName = (id: string) => {
    const s = data?.staff?.find((x) => x.id === id);
    return s ? `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim() || s.email || "—" : "—";
  };

  return (
    <div className="p-6 md:p-10">
      <Link
        to="/admin/checkin"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Check-In
      </Link>
      <div className="mt-2 flex items-center gap-2">
        <ShieldAlert className="h-6 w-6 text-gold" />
        <h1 className="font-display text-4xl text-primary">Override Check-Out Log</h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Audit trail of every staff override checkout (released without a security code, co-signed by
        a second staff member).
      </p>

      <div className="mt-6 overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">When</th>
              <th className="px-3 py-2 text-left">Child</th>
              <th className="px-3 py-2 text-left">Released to</th>
              <th className="px-3 py-2 text-left">Reason</th>
              <th className="px-3 py-2 text-left">Performed by</th>
              <th className="px-3 py-2 text-left">Co-signed by</th>
            </tr>
          </thead>
          <tbody>
            {(data?.entries ?? []).map((e) => (
              <tr key={e.id} className="border-t border-border">
                <td className="px-3 py-2 whitespace-nowrap">
                  {new Date(e.created_at).toLocaleString()}
                </td>
                <td className="px-3 py-2">{childName(e.child_id)}</td>
                <td className="px-3 py-2">
                  {e.released_to_name}
                  {e.released_to_relationship ? ` (${e.released_to_relationship})` : ""}
                </td>
                <td className="px-3 py-2">{e.reason}</td>
                <td className="px-3 py-2">{staffName(e.performed_by)}</td>
                <td className="px-3 py-2">{staffName(e.co_signed_by)}</td>
              </tr>
            ))}
            {data && data.entries.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted-foreground">
                  No overrides recorded.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
