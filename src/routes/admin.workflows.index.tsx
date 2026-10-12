import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Workflow, AlertTriangle, BellRing } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { listWorkflows, saveWorkflow, sendWorkflowReminders } from "@/utils/workflows.functions";
import {
  WORKFLOW_TRIGGERS,
  WORKFLOW_TRIGGER_LABELS,
  isOverdue,
  type WorkflowTrigger,
} from "@/lib/workflows";
import { WorkflowCardRow } from "@/components/admin/WorkflowCardRow";

export const Route = createFileRoute("/admin/workflows/")({
  head: () => ({ meta: [{ title: "Workflows · Admin" }] }),
  component: WorkflowsPage,
});

function WorkflowsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useServerFn(saveWorkflow);
  const remind = useServerFn(sendWorkflowReminders);
  const q = useQuery({ queryKey: ["admin", "workflows"], queryFn: () => listWorkflows() });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState<WorkflowTrigger>("new_contact");
  const [busy, setBusy] = useState(false);

  async function onCreate() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const { id } = await create({
        data: { name: name.trim(), trigger_type: trigger, active: true },
      });
      setOpen(false);
      setName("");
      void navigate({ to: "/admin/workflows/$workflowId", params: { workflowId: id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create workflow");
    } finally {
      setBusy(false);
    }
  }

  const workflows = q.data?.workflows ?? [];
  const myCards = q.data?.myCards ?? [];
  const now = new Date();
  const overdueMine = myCards.filter((c) => isOverdue(c, now)).length;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "workflows"] });

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
            Follow-up
          </div>
          <h1 className="mt-2 font-display text-4xl text-primary">Workflows</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">
            Make sure nobody falls through the cracks. A workflow is a short list of steps with an
            owner and a due date; people enter it automatically from a connect card, a form, a first
            check-in, or a membership request.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              try {
                const r = await remind();
                toast.success(`Sent ${r.assigned} assignment and ${r.overdue} overdue reminder(s)`);
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not send reminders");
              }
            }}
          >
            <BellRing className="mr-1 h-4 w-4" /> Send reminders now
          </Button>
          <Button variant="hero" onClick={() => setOpen(true)}>
            <Plus className="mr-1 h-4 w-4" /> New workflow
          </Button>
        </div>
      </div>

      <section className="mt-8 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg text-primary">My cards</h2>
          {overdueMine > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
              <AlertTriangle className="h-3 w-3" /> {overdueMine} overdue
            </span>
          )}
        </div>
        {q.isLoading ? (
          <div className="mt-3 text-sm text-muted-foreground">Loading…</div>
        ) : myCards.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nothing assigned to you right now.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {myCards.map((c) => (
              <WorkflowCardRow key={c.id} card={c} showWorkflow onChanged={refresh} />
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
        {q.isLoading ? (
          <div className="p-12 text-center text-muted-foreground">Loading…</div>
        ) : workflows.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground">
            <Workflow className="mx-auto mb-3 h-8 w-8 text-gold" />
            No workflows yet. Start with &quot;New visitor follow-up&quot;: call within 2 days,
            invite to a group within a week.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Workflow</th>
                <th className="px-5 py-3">Starts when</th>
                <th className="px-5 py-3">Steps</th>
                <th className="px-5 py-3">Open</th>
                <th className="px-5 py-3">Overdue</th>
              </tr>
            </thead>
            <tbody>
              {workflows.map((w) => (
                <tr
                  key={w.id}
                  onClick={() =>
                    navigate({ to: "/admin/workflows/$workflowId", params: { workflowId: w.id } })
                  }
                  className="cursor-pointer border-t border-border hover:bg-accent/30"
                >
                  <td className="px-5 py-3">
                    <div className="font-medium text-foreground">
                      {w.name}
                      {!w.active && (
                        <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[10px] uppercase text-muted-foreground">
                          paused
                        </span>
                      )}
                    </div>
                    {w.description && (
                      <div className="text-xs text-muted-foreground">{w.description}</div>
                    )}
                  </td>
                  <td className="px-5 py-3 text-muted-foreground">
                    {WORKFLOW_TRIGGER_LABELS[w.trigger_type].label}
                  </td>
                  <td className="px-5 py-3">{w.stepCount}</td>
                  <td className="px-5 py-3">{w.openCount}</td>
                  <td className="px-5 py-3">
                    {w.overdueCount > 0 ? (
                      <span className="font-medium text-destructive">{w.overdueCount}</span>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Overdue and assignment reminders go out by email and staff push when the scheduler runs, or
        with &quot;Send reminders now&quot;. See{" "}
        <Link to="/admin/settings" className="underline">
          Settings → Notifications
        </Link>
        .
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New workflow</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="wf-name">Name</Label>
              <Input
                id="wf-name"
                className="mt-1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="New visitor follow-up"
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="wf-trigger">Starts when</Label>
              <select
                id="wf-trigger"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={trigger}
                onChange={(e) => setTrigger(e.target.value as WorkflowTrigger)}
              >
                {WORKFLOW_TRIGGERS.map((t) => (
                  <option key={t} value={t}>
                    {WORKFLOW_TRIGGER_LABELS[t].label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                {WORKFLOW_TRIGGER_LABELS[trigger].help}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="hero" onClick={onCreate} disabled={busy || !name.trim()}>
              {busy ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
