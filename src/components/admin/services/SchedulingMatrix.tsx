import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, Check, Clock, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { blockoutConflict, buildMatrix, type AssignmentStatus } from "@/lib/services";
import {
  getSchedulingMatrix,
  scheduleAssignment,
  unscheduleAssignment,
} from "@/utils/services.functions";

/**
 * Positions down, upcoming dates across. This is the screen a worship pastor
 * lives in, and its only real job is to make the EMPTY cells obvious.
 */
export function SchedulingMatrix() {
  const queryClient = useQueryClient();
  const [weeks, setWeeks] = useState(8);
  const [filling, setFilling] = useState<{ planId: string; positionId: string } | null>(null);

  const q = useQuery({
    queryKey: ["admin", "service-matrix", weeks],
    queryFn: () => getSchedulingMatrix({ data: { weeks } }),
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["admin", "service-matrix"] });
  const unschedule = useServerFn(unscheduleAssignment);

  const matrix = useMemo(
    () =>
      buildMatrix(
        q.data?.plans ?? [],
        q.data?.positions ?? [],
        (q.data?.assignments ?? []).map((a) => ({
          plan_id: a.plan_id,
          position_id: a.position_id,
          person_id: a.person_id,
          status: a.status as AssignmentStatus,
        })),
      ),
    [q.data],
  );

  const nameOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of q.data?.people ?? []) {
      map.set(p.id, [p.first_name, p.last_name].filter(Boolean).join(" ") || "Someone");
    }
    return map;
  }, [q.data]);
  const teamName = useMemo(
    () => new Map((q.data?.teams ?? []).map((t) => [t.id, t.name])),
    [q.data],
  );
  const assignmentId = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of q.data?.assignments ?? []) {
      map.set(`${a.plan_id}|${a.position_id}|${a.person_id}`, a.id);
    }
    return map;
  }, [q.data]);

  if (q.isPending) return <p className="text-sm text-muted-foreground">Loading the matrix…</p>;
  if (q.isError) {
    return (
      <p className="text-sm text-destructive">
        {q.error instanceof Error ? q.error.message : "Could not load the matrix."}
      </p>
    );
  }
  if (matrix.plans.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No service plans in the next {weeks} weeks. Create one on the Plans tab.
      </p>
    );
  }
  if (matrix.positions.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No positions defined yet. Set up your teams and positions first.
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div
          className={`rounded-md border px-3 py-2 text-sm ${
            matrix.holes === 0
              ? "border-primary/30 bg-primary/5 text-primary"
              : "border-amber-500/40 bg-amber-500/5 text-amber-900 dark:text-amber-200"
          }`}
        >
          {matrix.holes === 0
            ? "Every position is covered."
            : `${matrix.holes} position${matrix.holes === 1 ? "" : "s"} still to fill.`}
        </div>
        <div className="space-y-1.5">
          <Label>Looking ahead</Label>
          <Select value={String(weeks)} onValueChange={(v) => setWeeks(Number(v))}>
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[4, 8, 12, 26].map((w) => (
                <SelectItem key={w} value={String(w)}>
                  {w} weeks
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Tables are the one thing allowed to scroll sideways. */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-background p-2 text-left font-medium">
                Position
              </th>
              {matrix.plans.map((p) => (
                <th key={p.id} className="p-2 text-left font-medium">
                  <div>{p.service_date}</div>
                  <div className="text-xs font-normal text-muted-foreground">{p.title}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.positions.map((position, row) => (
              <tr key={position.id} className="border-t border-border">
                <th className="sticky left-0 z-10 bg-background p-2 text-left font-normal">
                  <div>{position.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {teamName.get(position.team_id)}
                  </div>
                </th>
                {matrix.rows[row].map((cell) => (
                  <td key={cell.planId} className="p-1 align-top">
                    <div
                      className={`min-h-[52px] rounded-md border p-1.5 ${
                        cell.needsAttention
                          ? "border-destructive/40 bg-destructive/5"
                          : cell.isHole
                            ? "border-dashed border-border"
                            : "border-border bg-card"
                      }`}
                    >
                      {cell.assignments.map((a) => (
                        <div
                          key={`${a.person_id}-${a.status}`}
                          className="group flex items-center gap-1 text-xs"
                        >
                          <StatusIcon status={a.status} />
                          <span
                            className={a.status === "declined" ? "line-through opacity-60" : ""}
                          >
                            {nameOf.get(a.person_id) ?? "Someone"}
                          </span>
                          <button
                            className="ml-auto opacity-0 transition-opacity group-hover:opacity-100"
                            title="Remove from this position"
                            onClick={async () => {
                              const id = assignmentId.get(
                                `${cell.planId}|${cell.positionId}|${a.person_id}`,
                              );
                              if (!id) return;
                              try {
                                await unschedule({ data: { id } });
                                refresh();
                              } catch (e) {
                                toast.error(e instanceof Error ? e.message : "Could not remove");
                              }
                            }}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      <button
                        className="mt-1 flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                        onClick={() =>
                          setFilling({ planId: cell.planId, positionId: cell.positionId })
                        }
                      >
                        <Plus className="h-3 w-3" /> Schedule
                      </button>
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        <Check className="mr-1 inline h-3 w-3" /> accepted ·{" "}
        <Clock className="mr-1 inline h-3 w-3" /> awaiting a reply ·{" "}
        <X className="mr-1 inline h-3 w-3" /> declined. A red cell means somebody declined and
        nobody has replaced them.
      </p>

      {filling && (
        <ScheduleDialog
          planId={filling.planId}
          positionId={filling.positionId}
          people={q.data?.people ?? []}
          planDate={matrix.plans.find((p) => p.id === filling.planId)?.service_date ?? null}
          blockouts={q.data?.blockouts ?? []}
          onClose={() => setFilling(null)}
          onSaved={refresh}
        />
      )}
    </div>
  );
}

function StatusIcon({ status }: { status: AssignmentStatus }) {
  if (status === "accepted") return <Check className="h-3 w-3 shrink-0 text-primary" />;
  if (status === "declined") return <X className="h-3 w-3 shrink-0 text-destructive" />;
  return <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />;
}

function ScheduleDialog({
  planId,
  positionId,
  people,
  planDate,
  blockouts,
  onClose,
  onSaved,
}: {
  planId: string;
  positionId: string;
  people: { id: string; first_name: string | null; last_name: string | null }[];
  planDate: string | null;
  blockouts: { person_id: string; starts_on: string; ends_on: string; reason: string | null }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const schedule = useServerFn(scheduleAssignment);
  const [personId, setPersonId] = useState("");
  const [saving, setSaving] = useState(false);

  // The warning is shown BEFORE the scheduler commits, because finding out
  // afterwards is how people get scheduled while they are on holiday.
  const conflict =
    personId && planDate ? blockoutConflict(blockouts, personId, planDate.slice(0, 10)) : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Schedule someone</DialogTitle>
          <DialogDescription>
            They get a notification and can accept or decline in one tap.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label>Person</Label>
          <Select value={personId} onValueChange={setPersonId}>
            <SelectTrigger>
              <SelectValue placeholder="Choose someone" />
            </SelectTrigger>
            <SelectContent>
              {people.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {[p.first_name, p.last_name].filter(Boolean).join(" ") || p.id.slice(0, 8)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {conflict && (
          <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              They have blocked out {conflict.starts_on} to {conflict.ends_on}
              {conflict.reason ? ` (${conflict.reason})` : ""}. You can still schedule them, but
              check with them first.
            </span>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={saving || !personId}
            onClick={async () => {
              setSaving(true);
              try {
                await schedule({
                  data: { plan_id: planId, position_id: positionId, person_id: personId },
                });
                toast.success("Scheduled. They have been asked to accept or decline.");
                onSaved();
                onClose();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not schedule");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Scheduling…" : conflict ? "Schedule anyway" : "Schedule"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
