import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarDays, Copy, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AdminPlaceholder } from "@/components/admin/AdminPlaceholder";
import { SchedulingMatrix } from "@/components/admin/services/SchedulingMatrix";
import { TeamsAndPositions } from "@/components/admin/services/TeamsAndPositions";
import { CcliUsageReport } from "@/components/admin/services/CcliUsageReport";
import { useFeatures } from "@/hooks/useFeatures";
import { assignmentTally, type AssignmentStatus } from "@/lib/services";
import { copyServicePlan, listServicePlans, saveServicePlan } from "@/utils/services.functions";

export const Route = createFileRoute("/admin/services/")({
  head: () => ({ meta: [{ title: "Services · Admin" }] }),
  component: ServicesPage,
});

function ServicesPage() {
  const { services } = useFeatures();

  if (!services) {
    return (
      <AdminPlaceholder
        eyebrow="Worship"
        title="Services"
        description="Worship service planning is switched off for this church. An owner can turn it on under Settings → Modules & Plan."
      />
    );
  }

  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Worship</div>
      <h1 className="mt-2 font-display text-4xl text-primary">Services</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Plan the order of service, schedule the teams, and let people accept or decline from their
        phone. The matrix is where the holes show up.
      </p>

      <Tabs defaultValue="plans" className="mt-8">
        <TabsList>
          <TabsTrigger value="plans">Plans</TabsTrigger>
          <TabsTrigger value="matrix">Scheduling matrix</TabsTrigger>
          <TabsTrigger value="teams">Teams &amp; positions</TabsTrigger>
          <TabsTrigger value="ccli">CCLI report</TabsTrigger>
        </TabsList>

        <TabsContent value="plans" className="mt-6">
          <PlansTab />
        </TabsContent>
        <TabsContent value="matrix" className="mt-6">
          <SchedulingMatrix />
        </TabsContent>
        <TabsContent value="teams" className="mt-6">
          <TeamsAndPositions />
        </TabsContent>
        <TabsContent value="ccli" className="mt-6">
          <CcliUsageReport />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PlansTab() {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [startingFrom, setStartingFrom] = useState<{ id: string; title: string } | null>(null);

  const q = useQuery({ queryKey: ["admin", "service-plans"], queryFn: () => listServicePlans({}) });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["admin", "service-plans"] });

  const plans = q.data?.plans ?? [];
  const templates = q.data?.templates ?? [];
  const assignments = q.data?.assignments ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl text-primary">Upcoming services</h2>
        <Button onClick={() => setCreating(true)}>
          <Plus className="mr-1 h-4 w-4" /> New plan
        </Button>
      </div>

      {q.isPending ? (
        <p className="text-sm text-muted-foreground">Loading plans…</p>
      ) : q.isError ? (
        <p className="text-sm text-destructive">
          {q.error instanceof Error ? q.error.message : "Could not load plans."}
        </p>
      ) : plans.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <CalendarDays className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">
            No service plans yet. Create one, or start from a template below.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {plans.map((plan) => {
            const mine = assignments.filter((a) => a.plan_id === plan.id);
            const tally = assignmentTally(
              mine.map((a) => ({ status: a.status as AssignmentStatus })),
            );
            return (
              <li
                key={plan.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
              >
                <div>
                  <Link
                    to="/admin/services/$planId"
                    params={{ planId: plan.id }}
                    className="font-display text-lg text-primary hover:underline"
                  >
                    {plan.title}
                  </Link>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {plan.service_date}
                    {plan.status === "draft" && " · draft"}
                    {tally.total > 0 &&
                      ` · ${tally.accepted} accepted, ${tally.pending} awaiting reply${
                        tally.declined > 0 ? `, ${tally.declined} declined` : ""
                      }`}
                    {tally.total === 0 && " · nobody scheduled yet"}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setStartingFrom({ id: plan.id, title: plan.title })}
                  >
                    <Copy className="mr-1 h-3.5 w-3.5" /> Copy
                  </Button>
                  <Link to="/admin/services/$planId" params={{ planId: plan.id }}>
                    <Button size="sm">Open</Button>
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div>
        <h2 className="font-display text-xl text-primary">Templates</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          A template is a saved order of service with no date. Churches repeat the same order every
          week, and retyping it is the single most common reason people stay in Planning Center.
        </p>
        {templates.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No templates yet. Open a plan and use “Save as template”.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {templates.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
              >
                <Link
                  to="/admin/services/$planId"
                  params={{ planId: t.id }}
                  className="font-medium text-primary hover:underline"
                >
                  {t.title}
                </Link>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setStartingFrom({ id: t.id, title: t.title })}
                >
                  Start a plan from this
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {creating && <NewPlanDialog onClose={() => setCreating(false)} onSaved={refresh} />}
      {startingFrom && (
        <CopyPlanDialog
          source={startingFrom}
          onClose={() => setStartingFrom(null)}
          onSaved={refresh}
        />
      )}
    </div>
  );
}

function NewPlanDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const save = useServerFn(saveServicePlan);
  const [title, setTitle] = useState("Sunday Morning");
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New service plan</DialogTitle>
          <DialogDescription>
            Give it a name and a date. You can build the order of service next.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={saving || !title.trim() || !date}
            onClick={async () => {
              setSaving(true);
              try {
                await save({
                  data: {
                    id: null,
                    plan: {
                      service_type_id: null,
                      event_id: null,
                      title: title.trim(),
                      service_date: date,
                      starts_at: null,
                      is_template: false,
                      notes: null,
                      status: "draft",
                    },
                  },
                });
                toast.success("Plan created");
                onSaved();
                onClose();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not create the plan");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Creating…" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CopyPlanDialog({
  source,
  onClose,
  onSaved,
}: {
  source: { id: string; title: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const copy = useServerFn(copyServicePlan);
  const [title, setTitle] = useState(source.title);
  const [date, setDate] = useState("");
  const [asTemplate, setAsTemplate] = useState(false);
  const [saving, setSaving] = useState(false);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Copy “{source.title}”</DialogTitle>
          <DialogDescription>
            The order of service is copied. Who was scheduled is not — last month&apos;s volunteers
            have not agreed to serve again.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={asTemplate}
              onChange={(e) => setAsTemplate(e.target.checked)}
            />
            Save as a template instead of a dated plan
          </label>
          {!asTemplate && (
            <div className="space-y-1.5">
              <Label>Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={saving || !title.trim() || (!asTemplate && !date)}
            onClick={async () => {
              setSaving(true);
              try {
                const r = await copy({
                  data: {
                    source_id: source.id,
                    title: title.trim(),
                    as_template: asTemplate,
                    service_date: asTemplate ? null : date,
                    starts_at: null,
                  },
                });
                toast.success(`Copied with ${r.itemsCopied} item(s)`);
                onSaved();
                onClose();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not copy the plan");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Copying…" : "Copy"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
