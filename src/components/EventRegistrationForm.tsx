import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Ticket, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import {
  formatCents,
  PROMO_REFUSAL_MESSAGES,
  priceRegistration,
  type PromoRefusal,
} from "@/lib/registrations";
import {
  checkPromoCode,
  getEventRegistration,
  startRegistration,
} from "@/utils/registrations.functions";

/**
 * The registration form, shared by the public event page and the church app.
 *
 * The price shown here is a PREVIEW. The server re-prices everything from the
 * database before it charges anybody, so a tampered form cannot buy a camp for
 * a dollar. That is why nothing here posts an amount.
 */
export function EventRegistrationForm({ eventId }: { eventId: string }) {
  const { user } = useAuth();
  const register = useServerFn(startRegistration);
  const checkCode = useServerFn(checkPromoCode);

  const [ticketId, setTicketId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [attendees, setAttendees] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<{ code: string; discountCents: number } | null>(null);
  const [payDeposit, setPayDeposit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ status: string; position: number | null } | null>(null);

  const q = useQuery({
    queryKey: ["event-registration", eventId],
    queryFn: () => getEventRegistration({ data: { event_id: eventId } }),
  });

  // Memoized so the empty-array fallback is not a fresh value every render,
  // which would make every downstream memo recompute.
  const tickets = useMemo(() => (q.data?.enabled ? q.data.tickets : []), [q.data]);
  const selected = useMemo(
    () => tickets.find((t) => t.id === ticketId) ?? tickets[0] ?? null,
    [tickets, ticketId],
  );

  // A local preview only. The server prices it again for real.
  const preview = useMemo(
    () =>
      priceRegistration({
        ticket: {
          price_cents: selected?.price_cents ?? 0,
          deposit_cents: selected?.deposit_cents ?? null,
        },
        quantity,
        payDepositOnly: payDeposit,
        now: new Date(),
      }),
    [selected, quantity, payDeposit],
  );
  const previewTotal = Math.max(0, preview.totalCents - (promo?.discountCents ?? 0));
  const previewDueNow = Math.min(preview.dueNowCents, previewTotal);

  if (q.isPending) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (q.isError || !q.data?.enabled) return null;

  // Deliberately NOT called `window`: that would shadow the global, and the
  // redirect to Stripe below needs the real one.
  const { settings, capacity, window: openWindow } = q.data;

  if (done) {
    return (
      <div className="rounded-xl border border-primary/30 bg-primary/5 p-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <h3 className="font-display text-lg text-primary">
              {done.status === "waitlisted" ? "You are on the waitlist" : "You are registered"}
            </h3>
            <p className="mt-1 text-sm">
              {done.status === "waitlisted"
                ? `There was not a place free, so you are number ${done.position ?? "—"} in the queue. We will let you know the moment one opens up — you do not need to do anything.`
                : "Check your email for the confirmation and your check-in code."}
            </p>
            {settings.confirmation_message && done.status !== "waitlisted" && (
              <p className="mt-2 text-sm text-muted-foreground">{settings.confirmation_message}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!openWindow.open) {
    return (
      <div className="rounded-xl border border-border bg-muted/40 p-5 text-sm text-muted-foreground">
        {openWindow.reason === "not-yet-open"
          ? `Registration opens ${settings.opens_at ? new Date(settings.opens_at).toLocaleString() : "soon"}.`
          : openWindow.reason === "past"
            ? "Registration for this event has closed."
            : "Registration is not open."}
      </div>
    );
  }

  // Members-only and group events need a signed-in member. Say so up front
  // rather than letting a visitor fill in the whole form only to be refused
  // when they submit it. The server enforces this regardless (PAY-01a).
  if (settings.audience !== "public" && !user) {
    const here = typeof window !== "undefined" ? window.location.pathname : "/events";
    return (
      <div className="rounded-xl border border-border bg-card p-5 text-sm">
        <h3 className="font-display text-xl text-primary">Register</h3>
        <p className="mt-1 text-muted-foreground">
          {settings.audience === "group"
            ? "This event is for members of a group. Sign in to register."
            : "This event is for church members. Sign in to register."}
        </p>
        <Button asChild className="mt-3">
          <Link to="/login" search={{ redirect: here }}>
            Sign in to register
          </Link>
        </Button>
      </div>
    );
  }

  const full = capacity.isFull;
  const canWaitlist = full && settings.waitlist_enabled;

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-xl text-primary">
          {full ? (canWaitlist ? "Join the waitlist" : "This event is full") : "Register"}
        </h3>
        {!capacity.unlimited && capacity.remaining != null && !full && (
          <span className="text-sm text-muted-foreground">
            {capacity.remaining} place{capacity.remaining === 1 ? "" : "s"} left
          </span>
        )}
      </div>

      {full && !canWaitlist ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Every place has been taken. Please contact the church office to ask about cancellations.
        </p>
      ) : (
        <>
          {canWaitlist && (
            <p className="mt-2 text-sm text-muted-foreground">
              Every place is taken, but you can join the waitlist. You will not be charged anything
              now, and we will contact you if a place opens up.
            </p>
          )}

          {tickets.length > 0 && (
            <div className="mt-4">
              <Label>Ticket</Label>
              <ul className="mt-1.5 space-y-2">
                {tickets.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setTicketId(t.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left text-sm transition-colors ${
                        (selected?.id ?? "") === t.id
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/40"
                      }`}
                    >
                      <span>
                        <span className="font-medium">{t.name}</span>
                        {t.description && (
                          <span className="block text-xs text-muted-foreground">
                            {t.description}
                          </span>
                        )}
                        {t.deposit_cents != null && (
                          <span className="block text-xs text-muted-foreground">
                            Deposit of {formatCents(t.deposit_cents)} accepted
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 font-medium">{formatCents(t.price_cents)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reg-name">Your name</Label>
              <Input id="reg-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-email">Email</Label>
              <Input
                id="reg-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="So we can send your confirmation"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-phone">Phone (optional)</Label>
              <Input id="reg-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reg-qty">How many people</Label>
              <Input
                id="reg-qty"
                type="number"
                min={1}
                max={settings.max_per_registration}
                value={quantity}
                onChange={(e) => {
                  const next = Math.max(
                    1,
                    Math.min(settings.max_per_registration, Number(e.target.value) || 1),
                  );
                  setQuantity(next);
                  setAttendees((prev) => {
                    const list = [...prev];
                    list.length = Math.max(0, next - 1);
                    return list.map((v) => v ?? "");
                  });
                }}
              />
            </div>
          </div>

          {quantity > 1 && (
            <div className="mt-4">
              <Label className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" /> Who else is coming
              </Label>
              <div className="mt-1.5 space-y-2">
                {Array.from({ length: quantity - 1 }).map((_, i) => (
                  <Input
                    key={i}
                    value={attendees[i] ?? ""}
                    onChange={(e) =>
                      setAttendees((prev) => {
                        const list = [...prev];
                        list[i] = e.target.value;
                        return list;
                      })
                    }
                    placeholder={`Person ${i + 2}`}
                  />
                ))}
              </div>
            </div>
          )}

          {settings.requires_payment && !canWaitlist && (
            <>
              <div className="mt-4 flex flex-wrap items-end gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-promo">Promo or scholarship code</Label>
                  <Input
                    id="reg-promo"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    className="w-[180px]"
                  />
                </div>
                <Button
                  variant="outline"
                  disabled={!promoInput.trim()}
                  onClick={async () => {
                    try {
                      const r = await checkCode({
                        data: {
                          event_id: eventId,
                          code: promoInput,
                          ticket_type_id: selected?.id ?? null,
                          quantity,
                        },
                      });
                      if (r.ok) {
                        setPromo({ code: r.code, discountCents: r.discountCents });
                        toast.success(`${r.discountLabel} off`);
                      } else {
                        setPromo(null);
                        toast.error(PROMO_REFUSAL_MESSAGES[r.reason as PromoRefusal]);
                      }
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : "Could not check that code");
                    }
                  }}
                >
                  Apply
                </Button>
              </div>

              {selected?.deposit_cents != null && previewTotal > 0 && (
                <label className="mt-3 flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={payDeposit}
                    onChange={(e) => setPayDeposit(e.target.checked)}
                  />
                  Pay the deposit now ({formatCents(selected.deposit_cents * quantity)}) and the
                  rest later
                </label>
              )}
            </>
          )}

          <div className="mt-4 space-y-1.5">
            <Label htmlFor="reg-notes">Anything we should know? (optional)</Label>
            <Textarea
              id="reg-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Allergies, accessibility, who you would like to be with…"
            />
          </div>

          {settings.requires_payment && !canWaitlist && previewTotal > 0 && (
            <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <div className="flex justify-between">
                <span>
                  {quantity} × {selected?.name ?? "place"}
                </span>
                <span>{formatCents(preview.subtotalCents)}</span>
              </div>
              {promo && (
                <div className="mt-1 flex justify-between text-primary">
                  <span>Code {promo.code}</span>
                  <span>-{formatCents(promo.discountCents)}</span>
                </div>
              )}
              <div className="mt-2 flex justify-between border-t border-border pt-2 font-medium">
                <span>{previewDueNow < previewTotal ? "Due now (deposit)" : "Total"}</span>
                <span>{formatCents(previewDueNow)}</span>
              </div>
              {previewDueNow < previewTotal && (
                <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                  <span>Balance to pay later</span>
                  <span>{formatCents(previewTotal - previewDueNow)}</span>
                </div>
              )}
            </div>
          )}

          {settings.cancellation_policy && (
            <p className="mt-3 text-xs text-muted-foreground">
              <strong>If you need to cancel:</strong> {settings.cancellation_policy}
            </p>
          )}

          <Button
            className="mt-4 w-full"
            disabled={submitting || !name.trim() || (settings.audience !== "public" && !user)}
            onClick={async () => {
              setSubmitting(true);
              try {
                const result = await register({
                  data: {
                    event_id: eventId,
                    ticket_type_id: selected?.id ?? null,
                    quantity,
                    contact_name: name.trim(),
                    contact_email: email.trim() || null,
                    contact_phone: phone.trim() || null,
                    attendees: attendees
                      .filter((a) => a && a.trim())
                      .map((a) => ({ name: a.trim(), person_id: null, ticket_type_id: null })),
                    promo_code: promo?.code ?? null,
                    pay_deposit: payDeposit,
                    notes: notes.trim() || null,
                  },
                });
                if (result.kind === "checkout") {
                  window.location.href = result.url;
                  return;
                }
                if (result.kind === "refused") {
                  toast.error(result.message);
                  return;
                }
                setDone({ status: result.status, position: result.waitlistPosition });
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not register you");
              } finally {
                setSubmitting(false);
              }
            }}
          >
            {submitting ? (
              <>
                <Loader2 className="mr-1 h-4 w-4 animate-spin" /> Working…
              </>
            ) : canWaitlist ? (
              "Join the waitlist"
            ) : settings.requires_payment && previewDueNow > 0 ? (
              <>
                <Ticket className="mr-1 h-4 w-4" /> Register &amp; pay {formatCents(previewDueNow)}
              </>
            ) : (
              "Register"
            )}
          </Button>

          {settings.audience !== "public" && !user && (
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Please sign in to register for this event.
            </p>
          )}
        </>
      )}
    </div>
  );
}
