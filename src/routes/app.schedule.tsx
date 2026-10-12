import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarOff, CalendarPlus, Check, Music, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { AppPageTitle, EmptyState, ListSkeleton, SectionTitle } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { useAuth } from "@/hooks/useAuth";
import { useFeatures } from "@/hooks/useFeatures";
import { PlanSetList } from "@/components/app/PlanSetList";
import type { AssignmentStatus } from "@/lib/services";
import {
  deleteBlockout,
  getMySchedule,
  respondToMyAssignment,
  saveBlockout,
} from "@/utils/services.functions";

// My Schedule: the member side of worship service planning. Accept or decline
// in one tap, see the plan and set list for a service you are on, and tell the
// church which dates you are away.
export const Route = createFileRoute("/app/schedule")({
  head: () => ({ meta: [{ title: "My schedule" }] }),
  component: SchedulePage,
});

function SchedulePage() {
  const { user } = useAuth();
  const { services } = useFeatures();
  const queryClient = useQueryClient();
  const [declining, setDeclining] = useState<{ id: string; title: string } | null>(null);
  const [openPlan, setOpenPlan] = useState<string | null>(null);

  const respond = useServerFn(respondToMyAssignment);

  const q = useQuery({
    queryKey: ["app", "schedule", user?.id ?? null],
    queryFn: () => getMySchedule(),
    enabled: Boolean(user) && services,
    staleTime: 60_000,
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["app", "schedule"] });

  const planById = useMemo(() => new Map((q.data?.plans ?? []).map((p) => [p.id, p])), [q.data]);
  const positionById = useMemo(
    () => new Map((q.data?.positions ?? []).map((p) => [p.id, p])),
    [q.data],
  );
  const teamById = useMemo(() => new Map((q.data?.teams ?? []).map((t) => [t.id, t])), [q.data]);

  if (!services) {
    return (
      <div className="px-4 py-6">
        <AppPageTitle title="My schedule" />
        <EmptyState
          icon={Music}
          title="Not switched on"
          body="This church does not use the worship scheduling features."
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="px-4 py-6">
        <AppPageTitle title="My schedule" />
        <SignInGate
          title="Sign in to see your schedule"
          message="Your serving dates, the plan for each service, and the dates you are away all live behind your account."
        >
          {null}
        </SignInGate>
      </div>
    );
  }

  const assignments = q.data?.assignments ?? [];
  const pending = assignments.filter((a) => a.status === "pending");
  const answered = assignments.filter((a) => a.status !== "pending");

  async function answer(id: string, status: AssignmentStatus, reason?: string) {
    try {
      await respond({ data: { id, status, decline_reason: reason ?? null } });
      toast.success(
        status === "accepted" ? "Thank you for serving!" : "Thanks for letting us know",
      );
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save your answer");
    }
  }

  return (
    <div className="px-4 py-6">
      <AppPageTitle title="My schedule" />

      {q.isPending ? (
        <ListSkeleton />
      ) : q.isError ? (
        <p className="text-sm text-destructive">
          {q.error instanceof Error ? q.error.message : "Could not load your schedule."}
        </p>
      ) : (
        <>
          {pending.length > 0 && (
            <>
              <SectionTitle>Can you serve?</SectionTitle>
              <ul className="space-y-3">
                {pending.map((a) => {
                  const plan = planById.get(a.plan_id);
                  const position = positionById.get(a.position_id);
                  const team = position ? teamById.get(position.team_id) : undefined;
                  return (
                    <li key={a.id} className="rounded-xl border border-border bg-card p-4">
                      <div className="font-medium">{plan?.title ?? "A service"}</div>
                      <div className="mt-0.5 text-sm text-muted-foreground">
                        {plan?.service_date}
                        {position && ` · ${position.name}`}
                        {team && ` (${team.name})`}
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Button className="flex-1" onClick={() => void answer(a.id, "accepted")}>
                          <Check className="mr-1 h-4 w-4" /> Yes, I can
                        </Button>
                        <Button
                          variant="outline"
                          className="flex-1"
                          onClick={() =>
                            setDeclining({ id: a.id, title: plan?.title ?? "this service" })
                          }
                        >
                          <X className="mr-1 h-4 w-4" /> Not this time
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <SectionTitle>Coming up</SectionTitle>
          {answered.length === 0 && pending.length === 0 ? (
            <EmptyState
              icon={Music}
              title="Nothing scheduled"
              body="When somebody schedules you to serve, it will show up here and you can accept or decline in one tap."
            />
          ) : (
            <ul className="space-y-3">
              {answered.map((a) => {
                const plan = planById.get(a.plan_id);
                const position = positionById.get(a.position_id);
                const team = position ? teamById.get(position.team_id) : undefined;
                return (
                  <li key={a.id} className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium">{plan?.title ?? "A service"}</div>
                        <div className="mt-0.5 text-sm text-muted-foreground">
                          {plan?.service_date}
                          {position && ` · ${position.name}`}
                          {team && ` (${team.name})`}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                          a.status === "accepted"
                            ? "bg-primary/10 text-primary"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {a.status === "accepted" ? "Accepted" : "Declined"}
                      </span>
                    </div>

                    {a.status === "accepted" && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setOpenPlan(openPlan === a.plan_id ? null : a.plan_id)}
                        >
                          {openPlan === a.plan_id ? "Hide the plan" : "See the plan & set list"}
                        </Button>
                        {plan?.service_date && (
                          <AddToCalendarButton
                            title={plan.title}
                            date={plan.service_date}
                            startsAt={plan.starts_at}
                            position={position?.name ?? null}
                          />
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setDeclining({ id: a.id, title: plan?.title ?? "this service" })
                          }
                        >
                          I can no longer serve
                        </Button>
                      </div>
                    )}

                    {openPlan === a.plan_id && <PlanSetList planId={a.plan_id} />}
                  </li>
                );
              })}
            </ul>
          )}

          <MyBlockouts blockouts={q.data?.blockouts ?? []} onChanged={refresh} />
        </>
      )}

      {declining && (
        <DeclineDrawer
          title={declining.title}
          onClose={() => setDeclining(null)}
          onConfirm={async (reason) => {
            await answer(declining.id, "declined", reason);
            setDeclining(null);
          }}
        />
      )}
    </div>
  );
}

function DeclineDrawer({
  title,
  onClose,
  onConfirm,
}: {
  title: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Drawer open onOpenChange={(o) => !o && onClose()}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Not able to serve at {title}?</DrawerTitle>
          <DrawerDescription>
            That is completely fine — telling us early is what helps most. A reason is optional.
          </DrawerDescription>
        </DrawerHeader>
        <div className="px-4 pb-6">
          <Label htmlFor="decline-reason">Anything you want to add (optional)</Label>
          <Textarea
            id="decline-reason"
            rows={3}
            className="mt-1.5"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Away that weekend"
          />
          <div className="mt-4 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button
              className="flex-1"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await onConfirm(reason);
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? "Sending…" : "Let them know"}
            </Button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

/**
 * A calendar file the phone can open. Built inline rather than fetched: a
 * volunteer tapping this on a bad signal at church should still get the event.
 */
function AddToCalendarButton({
  title,
  date,
  startsAt,
  position,
}: {
  title: string;
  date: string;
  startsAt: string | null;
  position: string | null;
}) {
  function download() {
    const start = startsAt ? new Date(startsAt) : new Date(`${date.slice(0, 10)}T09:00:00`);
    const end = new Date(start.getTime() + 2 * 3_600_000);
    const stamp = (d: Date) =>
      d
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, "");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Church//Service Schedule//EN",
      "BEGIN:VEVENT",
      `UID:${date}-${title.replace(/\s/g, "")}@church`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${title}${position ? ` — ${position}` : ""}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Button variant="outline" size="sm" onClick={download}>
      <CalendarPlus className="mr-1 h-4 w-4" /> Add to calendar
    </Button>
  );
}

function MyBlockouts({
  blockouts,
  onChanged,
}: {
  blockouts: { id: string; starts_on: string; ends_on: string; reason: string | null }[];
  onChanged: () => void;
}) {
  const save = useServerFn(saveBlockout);
  const remove = useServerFn(deleteBlockout);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <>
      <SectionTitle>Dates I am away</SectionTitle>
      <p className="-mt-2 mb-3 text-sm text-muted-foreground">
        Tell the church when you are unavailable and they will see it before scheduling you.
      </p>

      {blockouts.length === 0 ? (
        <EmptyState
          icon={CalendarOff}
          title="No dates blocked out"
          body="Add the weekends you are away and nobody will schedule you by accident."
        />
      ) : (
        <ul className="space-y-2">
          {blockouts.map((b) => (
            <li
              key={b.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-sm"
            >
              <div>
                <div>
                  {b.starts_on}
                  {b.ends_on !== b.starts_on && ` to ${b.ends_on}`}
                </div>
                {b.reason && <div className="text-xs text-muted-foreground">{b.reason}</div>}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  try {
                    await remove({ data: { id: b.id } });
                    onChanged();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Could not remove that");
                  }
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 rounded-xl border border-dashed border-border p-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="blockout-from">First day away</Label>
            <Input
              id="blockout-from"
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                if (!to || to < e.target.value) setTo(e.target.value);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="blockout-to">Last day away</Label>
            <Input
              id="blockout-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="blockout-reason">Reason (optional)</Label>
            <Input
              id="blockout-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Family holiday"
            />
          </div>
        </div>
        <Button
          className="mt-3 w-full"
          variant="outline"
          disabled={saving || !from || !to || to < from}
          onClick={async () => {
            setSaving(true);
            try {
              await save({ data: { starts_on: from, ends_on: to, reason: reason || null } });
              setFrom("");
              setTo("");
              setReason("");
              onChanged();
              toast.success("Saved. The church will see this when scheduling.");
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not save those dates");
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? "Saving…" : "Block out these dates"}
        </Button>
      </div>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        <Link to="/app/serve" className="underline">
          Looking for one-off volunteer slots instead?
        </Link>
      </p>
    </>
  );
}
