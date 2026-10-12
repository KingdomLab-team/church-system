import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarCheck, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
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
import {
  formatCents,
  REGISTRATION_STATUS_LABELS,
  type RegistrationStatus,
} from "@/lib/registrations";
import { cancelMyRegistration, getMyRegistrations } from "@/utils/registrations.functions";

// My registrations: what I have signed up for, what I still owe, and the code
// I get checked in with at the door.
export const Route = createFileRoute("/app/registrations")({
  head: () => ({ meta: [{ title: "My registrations" }] }),
  component: MyRegistrationsPage,
});

function MyRegistrationsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const cancel = useServerFn(cancelMyRegistration);
  const [cancelling, setCancelling] = useState<{ id: string; title: string; paid: boolean } | null>(
    null,
  );
  const [showCode, setShowCode] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["app", "my-registrations", user?.id ?? null],
    queryFn: () => getMyRegistrations(),
    enabled: Boolean(user),
    staleTime: 60_000,
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["app", "my-registrations"] });

  const eventById = useMemo(() => new Map((q.data?.events ?? []).map((e) => [e.id, e])), [q.data]);
  const settingsById = useMemo(
    () => new Map((q.data?.settings ?? []).map((s) => [s.id, s])),
    [q.data],
  );

  if (!user) {
    return (
      <div className="px-4 py-6">
        <AppPageTitle title="My registrations" />
        <SignInGate
          title="Sign in to see your registrations"
          message="What you have signed up for, what you still owe, and your check-in code."
        >
          {null}
        </SignInGate>
      </div>
    );
  }

  const registrations = q.data?.registrations ?? [];
  const live = registrations.filter((r) => r.status !== "cancelled");
  const past = registrations.filter((r) => r.status === "cancelled");

  return (
    <div className="px-4 py-6">
      <AppPageTitle title="My registrations" />

      {q.isPending ? (
        <ListSkeleton />
      ) : q.isError ? (
        <p className="text-sm text-destructive">
          {q.error instanceof Error ? q.error.message : "Could not load your registrations."}
        </p>
      ) : live.length === 0 && past.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="Nothing yet"
          body="When you register for an event, it will show up here with your check-in code."
        />
      ) : (
        <>
          {live.map((r) => {
            const event = eventById.get(r.event_id);
            const settings = settingsById.get(r.settings_id);
            const balance = Math.max(0, r.amount_due_cents - r.amount_paid_cents);
            return (
              <div key={r.id} className="mb-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">{event?.title ?? "An event"}</div>
                    <div className="mt-0.5 text-sm text-muted-foreground">
                      {event?.starts_at
                        ? new Date(event.starts_at).toLocaleString([], {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })
                        : ""}
                      {event?.location ? ` · ${event.location}` : ""}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {r.quantity} place{r.quantity === 1 ? "" : "s"}
                      {r.status === "waitlisted" && r.waitlist_position
                        ? ` · number ${r.waitlist_position} in the queue`
                        : ""}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                      r.status === "confirmed"
                        ? "bg-primary/10 text-primary"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {REGISTRATION_STATUS_LABELS[r.status as RegistrationStatus] ?? r.status}
                  </span>
                </div>

                {balance > 0 && (
                  <p className="mt-2 rounded-md bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                    {formatCents(balance)} still to pay
                    {r.is_deposit ? " — your deposit has been received." : "."} The church office
                    will let you know how.
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {r.status === "confirmed" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowCode(showCode === r.id ? null : r.id)}
                    >
                      <QrCode className="mr-1 h-3.5 w-3.5" />
                      {showCode === r.id ? "Hide code" : "Check-in code"}
                    </Button>
                  )}
                  {settings?.allow_self_cancel && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setCancelling({
                          id: r.id,
                          title: event?.title ?? "this event",
                          paid: r.amount_paid_cents > r.refunded_cents,
                        })
                      }
                    >
                      Cancel
                    </Button>
                  )}
                </div>

                {showCode === r.id && (
                  <div className="mt-3 rounded-lg border border-border bg-background p-3 text-center">
                    <div className="font-mono text-lg tracking-widest">
                      {r.checkin_token.slice(0, 8).toUpperCase()}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Show this at the door, or the QR code in your confirmation email.
                    </p>
                  </div>
                )}

                {settings?.confirmation_message && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {settings.confirmation_message}
                  </p>
                )}
              </div>
            );
          })}

          {past.length > 0 && (
            <>
              <SectionTitle>Cancelled</SectionTitle>
              <ul className="space-y-2">
                {past.map((r) => (
                  <li
                    key={r.id}
                    className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground"
                  >
                    {eventById.get(r.event_id)?.title ?? "An event"}
                    {r.refunded_cents > 0 && ` · ${formatCents(r.refunded_cents)} refunded`}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      <p className="mt-6 text-center text-xs text-muted-foreground">
        <Link to="/app/events" className="underline">
          Browse what else is coming up
        </Link>
      </p>

      {cancelling && (
        <Drawer open onOpenChange={(o) => !o && setCancelling(null)}>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>Cancel your place at {cancelling.title}?</DrawerTitle>
              <DrawerDescription>
                {cancelling.paid
                  ? "You have paid for this. Cancelling here does not refund you automatically — the church office will be in touch about their refund policy."
                  : "This frees your place for somebody else."}
              </DrawerDescription>
            </DrawerHeader>
            <CancelBody
              onClose={() => setCancelling(null)}
              onConfirm={async (reason) => {
                try {
                  await cancel({ data: { id: cancelling.id, reason: reason || null } });
                  toast.success("Cancelled. Thank you for letting us know.");
                  refresh();
                  setCancelling(null);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not cancel");
                }
              }}
            />
          </DrawerContent>
        </Drawer>
      )}
    </div>
  );
}

function CancelBody({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <div className="px-4 pb-6">
      <Label htmlFor="cancel-why">Anything you want to tell us? (optional)</Label>
      <Textarea
        id="cancel-why"
        rows={3}
        className="mt-1.5"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="mt-4 flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onClose}>
          Keep my place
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
          {saving ? "Cancelling…" : "Cancel my place"}
        </Button>
      </div>
    </div>
  );
}
