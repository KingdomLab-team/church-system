import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Baby, QrCode, Clock, CheckCircle2, X } from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import {
  getMobileCheckinContext,
  createPendingCheckin,
  cancelPendingCheckin,
} from "@/utils/checkin-mobile.functions";
import { ageLabel, suggestRoomId } from "@/lib/checkin";
import { AppPage, EmptyState, ListSkeleton } from "@/components/app/AppPage";
import { SignInGate } from "@/components/app/SignInGate";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

// Mobile pre-check-in: pick children, get a QR + short code, show it at the
// kiosk. The check-in is only completed when staff scan or enter the code.
export const Route = createFileRoute("/app/checkin")({
  head: () => ({ meta: [{ title: "Check-in" }] }),
  component: () => (
    <AppPage title="Check-in" back="/app">
      <SignInGate message="Sign in to pre-check-in your children.">
        <CheckinScreen />
      </SignInGate>
    </AppPage>
  ),
});

const KEY = ["app", "checkin", "context"] as const;

function CheckinScreen() {
  const queryClient = useQueryClient();
  const ctx = useQuery({
    queryKey: KEY,
    queryFn: () => getMobileCheckinContext(),
    staleTime: 30_000,
  });
  const [picks, setPicks] = useState<Record<string, { selected: boolean; roomId: string }>>({});

  useEffect(() => {
    if (!ctx.data) return;
    setPicks((prev) => {
      const next: typeof prev = {};
      for (const c of ctx.data.children) {
        next[c.id] = prev[c.id] ?? {
          selected: true,
          roomId: suggestRoomId(c.date_of_birth, ctx.data.rooms) ?? "",
        };
      }
      return next;
    });
  }, [ctx.data]);

  const create = useMutation({
    mutationFn: () => {
      const child_ids = Object.entries(picks)
        .filter(([, v]) => v.selected && v.roomId)
        .map(([id]) => id);
      const room_assignments: Record<string, string> = {};
      for (const id of child_ids) room_assignments[id] = picks[id].roomId;
      return createPendingCheckin({ data: { child_ids, room_assignments } });
    },
    onSuccess: (r) => {
      if (!r.ok) {
        const msg =
          r.reason === "not_service_day"
            ? "Mobile check-in is only open on service days."
            : r.reason === "not_eligible"
              ? "One of those children isn't linked to your account."
              : r.reason === "no_room"
                ? "Pick a room for each child."
                : String(r.reason);
        return toast.error(msg);
      }
      toast.success("Show this code at the check-in desk");
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not start check-in"),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => cancelPendingCheckin({ data: { pending_id: id } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: KEY }),
  });

  if (ctx.isPending) return <ListSkeleton rows={3} height="h-24" />;
  if (!ctx.data) return null;
  const { children, rooms, pending, checkedIn, isServiceDay, windowMinutes } = ctx.data;
  const active = pending[0];
  const selectedCount = Object.values(picks).filter((p) => p.selected && p.roomId).length;

  if (children.length === 0) {
    return (
      <EmptyState
        icon={Baby}
        title="No children linked yet"
        body="Add your children under My children so they show up here on service days."
        action={
          <Button asChild variant="outline" className="h-11">
            <Link to="/app/children">Go to My children</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {checkedIn.length > 0 && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
          <div className="flex items-center gap-2 font-medium text-emerald-700">
            <CheckCircle2 className="h-5 w-5" /> Checked in today
          </div>
          <ul className="mt-2 space-y-1 text-sm">
            {checkedIn.map((s) => {
              const c = children.find((k) => k.id === s.child_id);
              const room = rooms.find((r) => r.id === s.room_id);
              return (
                <li key={s.child_id} className="flex items-center justify-between">
                  <span>
                    {c?.first_name} · {room?.name ?? "Room"}
                  </span>
                  <span className="font-mono font-semibold tracking-widest">{s.security_code}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Show the security code at pickup.</p>
        </div>
      )}

      {active ? (
        <PendingCard
          code={active.code}
          qrUrl={active.qr_url}
          expiresAt={active.expires_at}
          childNames={active.child_ids.map(
            (id) => children.find((c) => c.id === id)?.first_name ?? "Child",
          )}
          onCancel={() => cancel.mutate(active.id)}
        />
      ) : (
        <>
          {!isServiceDay && (
            <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
              <Clock className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                Mobile check-in opens on service days. You can still check in at the desk any time
                the children&apos;s ministry is open.
              </p>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            Pick who&apos;s coming, tap check in, then show the code at the desk. The code is good
            for{" "}
            {Math.round(windowMinutes / 60) >= 1
              ? `${Math.round(windowMinutes / 60)} hour${windowMinutes >= 120 ? "s" : ""}`
              : `${windowMinutes} minutes`}
            .
          </p>
          <ul className="space-y-2">
            {children.map((c) => {
              const p = picks[c.id];
              return (
                <li key={c.id} className="rounded-2xl border border-border bg-card p-3">
                  <label className="flex items-center gap-3">
                    <Checkbox
                      checked={p?.selected ?? false}
                      onCheckedChange={(v) =>
                        setPicks((prev) => ({ ...prev, [c.id]: { ...prev[c.id], selected: !!v } }))
                      }
                      className="h-6 w-6"
                    />
                    {c.photo_url ? (
                      <img
                        src={c.photo_url}
                        alt=""
                        className="h-11 w-11 rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                        {c.first_name?.[0] ?? "?"}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">
                        {c.first_name} {c.last_name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {ageLabel(c.date_of_birth)}
                      </span>
                    </span>
                  </label>
                  <select
                    aria-label={`Room for ${c.first_name ?? "child"}`}
                    value={p?.roomId ?? ""}
                    onChange={(e) =>
                      setPicks((prev) => ({
                        ...prev,
                        [c.id]: { ...prev[c.id], roomId: e.target.value },
                      }))
                    }
                    className="mt-2 h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                  >
                    <option value="">Select a room…</option>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </li>
              );
            })}
          </ul>
          <Button
            className="h-12 w-full text-base"
            variant="hero"
            disabled={!isServiceDay || selectedCount === 0 || create.isPending}
            onClick={() => create.mutate()}
          >
            <QrCode className="mr-2 h-5 w-5" /> Check in{" "}
            {selectedCount > 0 ? `(${selectedCount})` : ""}
          </Button>
        </>
      )}
    </div>
  );
}

function PendingCard({
  code,
  qrUrl,
  expiresAt,
  childNames,
  onCancel,
}: {
  code: string;
  qrUrl: string;
  expiresAt: string;
  childNames: string[];
  onCancel: () => void;
}) {
  const [img, setImg] = useState("");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    void QRCode.toDataURL(qrUrl, { width: 512, margin: 1, errorCorrectionLevel: "M" }).then(setImg);
  }, [qrUrl]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const minutesLeft = useMemo(
    () => Math.max(0, Math.round((new Date(expiresAt).getTime() - now) / 60_000)),
    [expiresAt, now],
  );

  return (
    <div className="rounded-2xl border border-border bg-card p-5 text-center">
      <div className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
        Show this at the desk
      </div>
      <div className="mt-1 text-sm text-muted-foreground">{childNames.join(", ")}</div>
      {img ? (
        <img src={img} alt="Check-in QR code" className="mx-auto mt-4 w-56 max-w-full rounded-xl" />
      ) : (
        <div className="mx-auto mt-4 h-56 w-56 rounded-xl bg-muted" />
      )}
      <div className="mt-4 text-xs uppercase tracking-wider text-muted-foreground">
        Or tell them the code
      </div>
      <div className="mt-1 font-mono text-4xl font-bold tracking-[0.3em] text-primary">{code}</div>
      <div className="mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground">
        <Clock className="h-3.5 w-3.5" />
        {minutesLeft > 0 ? `Expires in ${minutesLeft} min` : "Expired"}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Your children are checked in once staff scan this. You&apos;ll get the security code for
        pickup then.
      </p>
      <Button variant="ghost" size="sm" className="mt-3" onClick={onCancel}>
        <X className="mr-1 h-4 w-4" /> Cancel
      </Button>
    </div>
  );
}
