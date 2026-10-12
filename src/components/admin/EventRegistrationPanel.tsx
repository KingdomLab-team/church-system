import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Download, Plus, Ticket, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import {
  formatCents,
  REGISTRATION_STATUS_LABELS,
  type RegistrationStatus,
} from "@/lib/registrations";
import {
  cancelRegistrationAdmin,
  getEventRegistrationAdmin,
  recordRegistrationPayment,
  registerManually,
  savePromoCode,
  saveRegistrationSettings,
  saveTicketType,
} from "@/utils/registrations.functions";

/** Dollars in the form, cents in the database. Nothing else ever sees dollars. */
function dollarsToCents(value: string): number {
  const n = Number(value.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
function centsToDollars(cents: number | null | undefined): string {
  return cents == null ? "" : (cents / 100).toFixed(2);
}

function toCsv(rows: string[][]): string {
  return rows
    .map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
}

/**
 * Admin → Events → Registration, for one event. Settings, ticket types, promo
 * codes, the roster with payment status, manual registration, and cancel or
 * refund.
 */
export function EventRegistrationPanel({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<{ id: string; name: string; paid: number } | null>(
    null,
  );

  const q = useQuery({
    queryKey: ["admin", "event-registration", eventId],
    queryFn: () => getEventRegistrationAdmin({ data: { event_id: eventId } }),
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["admin", "event-registration", eventId] });

  const saveSettings = useServerFn(saveRegistrationSettings);
  const recordPayment = useServerFn(recordRegistrationPayment);

  const filtered = useMemo(() => {
    if (!q.data?.enabled) return [];
    const needle = search.trim().toLowerCase();
    if (!needle) return q.data.registrations;
    return q.data.registrations.filter((r) =>
      [r.contact_name, r.contact_email ?? "", r.contact_phone ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [q.data, search]);

  if (q.isPending) return <p className="text-sm text-muted-foreground">Loading registration…</p>;
  if (q.isError) {
    return (
      <p className="text-sm text-destructive">
        {q.error instanceof Error ? q.error.message : "Could not load registration."}
      </p>
    );
  }

  if (!q.data.enabled) {
    return (
      <div className="rounded-xl border border-dashed border-border p-6">
        <h3 className="font-display text-lg text-primary">Registration is off for this event</h3>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Turn it on to take sign-ups here instead of sending people to Eventbrite or a Google Form.
          You can add a capacity, a waitlist, ticket prices and promo codes afterwards.
        </p>
        <Button
          className="mt-4"
          onClick={async () => {
            try {
              await saveSettings({
                data: {
                  event_id: eventId,
                  is_open: true,
                  opens_at: null,
                  closes_at: null,
                  capacity: null,
                  waitlist_enabled: true,
                  audience: "public",
                  audience_group_id: null,
                  registration_mode: "person",
                  max_per_registration: 10,
                  form_id: null,
                  requires_payment: false,
                  confirmation_message: null,
                  cancellation_policy: null,
                  allow_self_cancel: true,
                },
              });
              toast.success("Registration turned on");
              refresh();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not turn registration on");
            }
          }}
        >
          <Ticket className="mr-1 h-4 w-4" /> Take registrations for this event
        </Button>
      </div>
    );
  }

  const { settings, tickets, promos, totals, seatsTaken } = q.data;
  const capacityLabel =
    settings.capacity == null
      ? `${totals.confirmedSeats} registered (no limit)`
      : `${totals.confirmedSeats} of ${settings.capacity} places taken${
          seatsTaken > totals.confirmedSeats
            ? ` · ${seatsTaken - totals.confirmedSeats} checking out now`
            : ""
        }`;

  function exportCsv() {
    const rows: string[][] = [
      [
        "Name",
        "Email",
        "Phone",
        "How many",
        "Status",
        "Waitlist position",
        "Owed",
        "Paid",
        "Refunded",
        "Checked in",
        "Registered",
      ],
      ...filtered.map((r) => [
        r.contact_name,
        r.contact_email ?? "",
        r.contact_phone ?? "",
        String(r.quantity),
        REGISTRATION_STATUS_LABELS[r.status as RegistrationStatus] ?? r.status,
        r.waitlist_position ? String(r.waitlist_position) : "",
        formatCents(r.amount_due_cents),
        formatCents(r.amount_paid_cents),
        formatCents(r.refunded_cents),
        r.checked_in_at ? new Date(r.checked_in_at).toLocaleString() : "",
        new Date(r.created_at).toLocaleString(),
      ]),
    ];
    const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `registrations-${eventId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      {/* Counts first: this is what staff open the page to see. */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Registered" value={String(totals.confirmed)} help={capacityLabel} />
        <Stat
          label="Waiting"
          value={String(totals.waitlisted)}
          help={`${totals.waitlistedSeats} place(s) wanted`}
        />
        <Stat
          label="Collected"
          value={formatCents(totals.collectedCents)}
          help={
            totals.refundedCents > 0
              ? `${formatCents(totals.refundedCents)} refunded`
              : "net of refunds"
          }
        />
        <Stat
          label="Still owed"
          value={formatCents(totals.outstandingCents)}
          help="on confirmed registrations"
        />
      </div>

      <SettingsForm settings={settings} onSaved={refresh} />

      <TicketTypes settingsId={settings.id} tickets={tickets} onChanged={refresh} />

      <PromoCodes settingsId={settings.id} promos={promos} onChanged={refresh} />

      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-lg text-primary">
            Who has registered ({filtered.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email or phone"
              className="w-[240px]"
            />
            <Button variant="outline" onClick={() => setAdding(true)}>
              <UserPlus className="mr-1 h-4 w-4" /> Add by hand
            </Button>
            <Button variant="outline" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download className="mr-1 h-4 w-4" /> CSV
            </Button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {search ? "Nobody matches that search." : "Nobody has registered yet."}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="p-2 font-medium">Name</th>
                  <th className="p-2 font-medium">How many</th>
                  <th className="p-2 font-medium">Status</th>
                  <th className="p-2 font-medium">Paid</th>
                  <th className="p-2 font-medium">Checked in</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const balance = Math.max(0, r.amount_due_cents - r.amount_paid_cents);
                  return (
                    <tr key={r.id} className="border-b border-border">
                      <td className="p-2">
                        <div>{r.contact_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.contact_email ?? r.contact_phone ?? ""}
                        </div>
                      </td>
                      <td className="p-2">{r.quantity}</td>
                      <td className="p-2">
                        {REGISTRATION_STATUS_LABELS[r.status as RegistrationStatus] ?? r.status}
                        {r.status === "waitlisted" && r.waitlist_position
                          ? ` #${r.waitlist_position}`
                          : ""}
                        {r.cancellation_reason && (
                          <div className="text-xs text-muted-foreground">
                            {r.cancellation_reason}
                          </div>
                        )}
                      </td>
                      <td className="p-2">
                        {formatCents(r.amount_paid_cents)}
                        {balance > 0 && (
                          <div className="text-xs text-amber-600">
                            {formatCents(balance)} still owed
                            {r.is_deposit ? " (deposit paid)" : ""}
                          </div>
                        )}
                        {r.refunded_cents > 0 && (
                          <div className="text-xs text-muted-foreground">
                            {formatCents(r.refunded_cents)} refunded
                          </div>
                        )}
                      </td>
                      <td className="p-2 text-xs text-muted-foreground">
                        {r.checked_in_at ? new Date(r.checked_in_at).toLocaleString() : "—"}
                      </td>
                      <td className="p-2 text-right">
                        {balance > 0 && r.status !== "cancelled" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              const entered = window.prompt(
                                `How much did they pay? (still owed: ${formatCents(balance)})`,
                                centsToDollars(balance),
                              );
                              if (!entered) return;
                              const cents = dollarsToCents(entered);
                              if (cents <= 0) return;
                              try {
                                await recordPayment({
                                  data: { id: r.id, amount_cents: cents },
                                });
                                toast.success("Payment recorded");
                                refresh();
                              } catch (e) {
                                toast.error(
                                  e instanceof Error ? e.message : "Could not record that",
                                );
                              }
                            }}
                          >
                            Record payment
                          </Button>
                        )}
                        {r.status !== "cancelled" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setCancelling({
                                id: r.id,
                                name: r.contact_name,
                                paid: r.amount_paid_cents - r.refunded_cents,
                              })
                            }
                          >
                            Cancel
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adding && (
        <ManualRegistrationDialog
          eventId={eventId}
          tickets={tickets}
          onClose={() => setAdding(false)}
          onSaved={refresh}
        />
      )}
      {cancelling && (
        <CancelDialog
          registration={cancelling}
          onClose={() => setCancelling(null)}
          onSaved={refresh}
        />
      )}
    </div>
  );
}

function Stat({ label, value, help }: { label: string; value: string; help: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-2xl text-primary">{value}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{help}</div>
    </div>
  );
}

type Settings = NonNullable<
  Extract<Awaited<ReturnType<typeof getEventRegistrationAdmin>>, { enabled: true }>
>["settings"];

function SettingsForm({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const save = useServerFn(saveRegistrationSettings);
  const [form, setForm] = useState({
    is_open: settings.is_open,
    capacity: settings.capacity?.toString() ?? "",
    waitlist_enabled: settings.waitlist_enabled,
    audience: settings.audience as "public" | "members" | "group",
    max_per_registration: settings.max_per_registration.toString(),
    requires_payment: settings.requires_payment,
    allow_self_cancel: settings.allow_self_cancel,
    confirmation_message: settings.confirmation_message ?? "",
    cancellation_policy: settings.cancellation_policy ?? "",
  });
  const [saving, setSaving] = useState(false);

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h3 className="font-display text-lg text-primary">Registration settings</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Toggle
          id="reg-open"
          label="Open for registration"
          help="Turn off to stop new sign-ups without losing anybody."
          checked={form.is_open}
          onChange={(v) => setForm((p) => ({ ...p, is_open: v }))}
        />
        <div className="space-y-1.5">
          <Label htmlFor="reg-capacity">Capacity</Label>
          <Input
            id="reg-capacity"
            type="number"
            min={1}
            value={form.capacity}
            onChange={(e) => setForm((p) => ({ ...p, capacity: e.target.value }))}
            placeholder="Leave empty for no limit"
          />
        </div>
        <Toggle
          id="reg-waitlist"
          label="Waitlist when full"
          help="People join a queue and are promoted automatically when a place frees up."
          checked={form.waitlist_enabled}
          onChange={(v) => setForm((p) => ({ ...p, waitlist_enabled: v }))}
        />
        <div className="space-y-1.5">
          <Label>Who may register</Label>
          <Select
            value={form.audience}
            onValueChange={(v) =>
              setForm((p) => ({ ...p, audience: v as "public" | "members" | "group" }))
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="public">Anyone</SelectItem>
              <SelectItem value="members">People with an account</SelectItem>
              <SelectItem value="group">A particular group</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reg-max">Most people per registration</Label>
          <Input
            id="reg-max"
            type="number"
            min={1}
            max={50}
            value={form.max_per_registration}
            onChange={(e) => setForm((p) => ({ ...p, max_per_registration: e.target.value }))}
          />
        </div>
        <Toggle
          id="reg-paid"
          label="Charge for this event"
          help="Uses your own Stripe account. Add ticket types below."
          checked={form.requires_payment}
          onChange={(v) => setForm((p) => ({ ...p, requires_payment: v }))}
        />
        <Toggle
          id="reg-selfcancel"
          label="People may cancel themselves"
          help="Cancelling never refunds automatically — you decide."
          checked={form.allow_self_cancel}
          onChange={(v) => setForm((p) => ({ ...p, allow_self_cancel: v }))}
        />
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="reg-confirm">Confirmation message</Label>
          <Textarea
            id="reg-confirm"
            rows={2}
            value={form.confirmation_message}
            onChange={(e) => setForm((p) => ({ ...p, confirmation_message: e.target.value }))}
            placeholder="What to bring, where to park…"
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="reg-policy">Cancellation policy</Label>
          <Textarea
            id="reg-policy"
            rows={2}
            value={form.cancellation_policy}
            onChange={(e) => setForm((p) => ({ ...p, cancellation_policy: e.target.value }))}
            placeholder="Refunds up to two weeks before…"
          />
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await save({
                data: {
                  event_id: settings.event_id,
                  is_open: form.is_open,
                  opens_at: settings.opens_at,
                  closes_at: settings.closes_at,
                  capacity: form.capacity.trim() ? Number(form.capacity) : null,
                  waitlist_enabled: form.waitlist_enabled,
                  audience: form.audience,
                  audience_group_id: settings.audience_group_id,
                  registration_mode: settings.registration_mode as "person" | "household",
                  max_per_registration: Number(form.max_per_registration) || 10,
                  form_id: settings.form_id,
                  requires_payment: form.requires_payment,
                  confirmation_message: form.confirmation_message.trim() || null,
                  cancellation_policy: form.cancellation_policy.trim() || null,
                  allow_self_cancel: form.allow_self_cancel,
                },
              });
              toast.success("Registration settings saved");
              onSaved();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not save");
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? "Saving…" : "Save settings"}
        </Button>
      </div>
    </div>
  );
}

function Toggle({
  id,
  label,
  help,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
      <div className="min-w-0">
        <Label htmlFor={id}>{label}</Label>
        <p className="mt-0.5 text-xs text-muted-foreground">{help}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

type Tickets = Extract<
  Awaited<ReturnType<typeof getEventRegistrationAdmin>>,
  { enabled: true }
>["tickets"];

function TicketTypes({
  settingsId,
  tickets,
  onChanged,
}: {
  settingsId: string;
  tickets: Tickets;
  onChanged: () => void;
}) {
  const save = useServerFn(saveTicketType);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [deposit, setDeposit] = useState("");

  return (
    <div>
      <h3 className="font-display text-lg text-primary">Ticket types</h3>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        One line per price: Adult, Child, Early bird. Leave the deposit blank unless people may pay
        in two parts — a deposit is charged per person, so a family of four pays four deposits.
      </p>
      {tickets.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          No ticket types yet. Without one, registration is free.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {tickets.map((t) => (
            <li
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"
            >
              <div>
                <span className="font-medium">{t.name}</span>
                <span className="ml-2 text-muted-foreground">{formatCents(t.price_cents)}</span>
                {t.deposit_cents != null && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    deposit {formatCents(t.deposit_cents)}
                  </span>
                )}
                {!t.is_active && <span className="ml-2 text-xs text-amber-600">off</span>}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  try {
                    await save({
                      data: {
                        id: t.id,
                        settings_id: settingsId,
                        name: t.name,
                        description: t.description,
                        price_cents: t.price_cents,
                        deposit_cents: t.deposit_cents,
                        capacity: t.capacity,
                        available_from: t.available_from,
                        available_until: t.available_until,
                        sort_order: t.sort_order,
                        is_active: !t.is_active,
                      },
                    });
                    onChanged();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Could not update");
                  }
                }}
              >
                {t.is_active ? "Turn off" : "Turn on"}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2 rounded-md border border-dashed border-border p-3">
        <div className="space-y-1.5">
          <Label>Name</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Adult"
            className="w-[160px]"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Price</Label>
          <Input
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="45.00"
            className="w-[110px]"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Deposit (optional)</Label>
          <Input
            value={deposit}
            onChange={(e) => setDeposit(e.target.value)}
            placeholder="50.00"
            className="w-[130px]"
          />
        </div>
        <Button
          variant="outline"
          disabled={!name.trim()}
          onClick={async () => {
            const priceCents = dollarsToCents(price);
            const depositCents = deposit.trim() ? dollarsToCents(deposit) : null;
            if (depositCents != null && depositCents > priceCents) {
              toast.error("A deposit cannot be more than the ticket price.");
              return;
            }
            try {
              await save({
                data: {
                  id: null,
                  settings_id: settingsId,
                  name: name.trim(),
                  description: null,
                  price_cents: priceCents,
                  deposit_cents: depositCents,
                  capacity: null,
                  available_from: null,
                  available_until: null,
                  sort_order: tickets.length,
                  is_active: true,
                },
              });
              setName("");
              setPrice("");
              setDeposit("");
              onChanged();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not add the ticket type");
            }
          }}
        >
          <Plus className="mr-1 h-4 w-4" /> Add
        </Button>
      </div>
    </div>
  );
}

type Promos = Extract<
  Awaited<ReturnType<typeof getEventRegistrationAdmin>>,
  { enabled: true }
>["promos"];

function PromoCodes({
  settingsId,
  promos,
  onChanged,
}: {
  settingsId: string;
  promos: Promos;
  onChanged: () => void;
}) {
  const save = useServerFn(savePromoCode);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "amount" | "scholarship">("percent");
  const [value, setValue] = useState("");

  return (
    <div>
      <h3 className="font-display text-lg text-primary">Promo &amp; scholarship codes</h3>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        A scholarship code makes a registration free. Codes are never listed publicly — somebody has
        to be given one.
      </p>
      {promos.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No codes yet.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {promos.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"
            >
              <div>
                <span className="font-mono font-medium">{p.code}</span>
                <span className="ml-2 text-muted-foreground">
                  {p.kind === "scholarship"
                    ? "free"
                    : p.kind === "percent"
                      ? `${p.value}% off`
                      : `${formatCents(p.value)} off`}
                </span>
                <span className="ml-2 text-xs text-muted-foreground">
                  used {p.times_used}
                  {p.max_uses ? ` of ${p.max_uses}` : ""}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  try {
                    await save({
                      data: {
                        id: p.id,
                        settings_id: settingsId,
                        code: p.code,
                        kind: p.kind as "percent",
                        value: p.value,
                        max_uses: p.max_uses,
                        expires_at: p.expires_at,
                        is_active: !p.is_active,
                      },
                    });
                    onChanged();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Could not update");
                  }
                }}
              >
                {p.is_active ? "Turn off" : "Turn on"}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2 rounded-md border border-dashed border-border p-3">
        <div className="space-y-1.5">
          <Label>Code</Label>
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="EARLYBIRD"
            className="w-[160px]"
          />
        </div>
        <div className="space-y-1.5">
          <Label>Kind</Label>
          <Select value={kind} onValueChange={(v) => setKind(v as "percent")}>
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="percent">Percentage off</SelectItem>
              <SelectItem value="amount">Amount off</SelectItem>
              <SelectItem value="scholarship">Scholarship (free)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {kind !== "scholarship" && (
          <div className="space-y-1.5">
            <Label>{kind === "percent" ? "Percent" : "Amount"}</Label>
            <Input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={kind === "percent" ? "10" : "5.00"}
              className="w-[110px]"
            />
          </div>
        )}
        <Button
          variant="outline"
          disabled={!code.trim()}
          onClick={async () => {
            const v =
              kind === "scholarship"
                ? 0
                : kind === "percent"
                  ? Math.round(Number(value) || 0)
                  : dollarsToCents(value);
            if (kind === "percent" && v > 100) {
              toast.error("A percentage discount cannot be more than 100.");
              return;
            }
            try {
              await save({
                data: {
                  id: null,
                  settings_id: settingsId,
                  code: code.trim(),
                  kind,
                  value: v,
                  max_uses: null,
                  expires_at: null,
                  is_active: true,
                },
              });
              setCode("");
              setValue("");
              onChanged();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not add the code");
            }
          }}
        >
          <Plus className="mr-1 h-4 w-4" /> Add
        </Button>
      </div>
    </div>
  );
}

function ManualRegistrationDialog({
  eventId,
  tickets,
  onClose,
  onSaved,
}: {
  eventId: string;
  tickets: Tickets;
  onClose: () => void;
  onSaved: () => void;
}) {
  const register = useServerFn(registerManually);
  const [form, setForm] = useState({
    contact_name: "",
    contact_email: "",
    contact_phone: "",
    quantity: "1",
    ticket_type_id: "",
    amount_paid: "",
    status: "confirmed" as "confirmed" | "waitlisted",
    notes: "",
  });
  const [saving, setSaving] = useState(false);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Register somebody by hand</DialogTitle>
          <DialogDescription>
            For the person who telephoned the office. Record what they have paid, if anything.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Name</Label>
            <Input
              value={form.contact_name}
              onChange={(e) => setForm((p) => ({ ...p, contact_name: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input
              type="email"
              value={form.contact_email}
              onChange={(e) => setForm((p) => ({ ...p, contact_email: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Phone</Label>
            <Input
              value={form.contact_phone}
              onChange={(e) => setForm((p) => ({ ...p, contact_phone: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>How many</Label>
            <Input
              type="number"
              min={1}
              value={form.quantity}
              onChange={(e) => setForm((p) => ({ ...p, quantity: e.target.value }))}
            />
          </div>
          {tickets.length > 0 && (
            <div className="space-y-1.5">
              <Label>Ticket</Label>
              <Select
                value={form.ticket_type_id}
                onValueChange={(v) => setForm((p) => ({ ...p, ticket_type_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent>
                  {tickets.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} · {formatCents(t.price_cents)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Paid so far</Label>
            <Input
              value={form.amount_paid}
              onChange={(e) => setForm((p) => ({ ...p, amount_paid: e.target.value }))}
              placeholder="0.00"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select
              value={form.status}
              onValueChange={(v) => setForm((p) => ({ ...p, status: v as "confirmed" }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="confirmed">Registered</SelectItem>
                <SelectItem value="waitlisted">On the waitlist</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={saving || !form.contact_name.trim()}
            onClick={async () => {
              setSaving(true);
              try {
                await register({
                  data: {
                    event_id: eventId,
                    ticket_type_id: form.ticket_type_id || null,
                    contact_name: form.contact_name.trim(),
                    contact_email: form.contact_email.trim() || null,
                    contact_phone: form.contact_phone.trim() || null,
                    quantity: Number(form.quantity) || 1,
                    person_id: null,
                    amount_paid_cents: form.amount_paid.trim()
                      ? dollarsToCents(form.amount_paid)
                      : 0,
                    status: form.status,
                    notes: form.notes.trim() || null,
                  },
                });
                toast.success("Registered");
                onSaved();
                onClose();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not register them");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Saving…" : "Register"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({
  registration,
  onClose,
  onSaved,
}: {
  registration: { id: string; name: string; paid: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const cancel = useServerFn(cancelRegistrationAdmin);
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState(false);
  const [saving, setSaving] = useState(false);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel {registration.name}&apos;s registration</DialogTitle>
          <DialogDescription>
            The registration is kept and marked cancelled, never deleted — you will want to be able
            to answer questions about it later.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason">Reason (optional)</Label>
            <Textarea
              id="cancel-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          {registration.paid > 0 && (
            <div className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
              <div>
                <Label htmlFor="cancel-refund">
                  Refund {formatCents(registration.paid)} to their card
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Sent through Stripe. Pressing this twice cannot refund twice.
                </p>
              </div>
              <Switch id="cancel-refund" checked={refund} onCheckedChange={setRefund} />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Keep it
          </Button>
          <Button
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                const r = await cancel({
                  data: {
                    id: registration.id,
                    reason: reason.trim() || null,
                    refund,
                    refund_cents: null,
                  },
                });
                if (r.refundError) toast.warning(r.refundError);
                else if (r.refundedCents > 0) {
                  toast.success(`Cancelled and refunded ${formatCents(r.refundedCents)}`);
                } else toast.success("Cancelled");
                onSaved();
                onClose();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not cancel");
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Cancelling…" : refund ? "Cancel & refund" : "Cancel registration"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
