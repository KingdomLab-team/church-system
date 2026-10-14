// Event registration: capacity, waitlists and money.
//
// Everything here is pure, and it is tested harder than anything else in this
// codebase on purpose. A church that double-charges a family for camp, or tells
// two families they both got the last bunk, will not forgive it. The arithmetic
// lives here so it can be reasoned about and asserted, not spread through
// handlers where it can only be tested by charging somebody.
//
// All money is INTEGER CENTS. There is no floating-point money anywhere in this
// file, and nothing rounds except where a percentage discount forces it — see
// `applyPromo`.

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------
export type RegistrationStatus = "confirmed" | "waitlisted" | "cancelled";

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  confirmed: "Registered",
  waitlisted: "On the waitlist",
  cancelled: "Cancelled",
};

export type PromoKind = "percent" | "amount" | "scholarship";

export type Audience = "public" | "members" | "group";

/** How long a Stripe checkout holds a seat before the seat goes back. */
export const HOLD_MINUTES = 30;

// ---------------------------------------------------------------------------
// Capacity
// ---------------------------------------------------------------------------
export interface CapacityInput {
  /** NULL/undefined means unlimited. */
  capacity: number | null;
  /** Seats held by confirmed registrations. */
  confirmed: number;
  /** Seats held by in-flight checkouts that have not expired. */
  held: number;
}

export interface CapacityState {
  unlimited: boolean;
  capacity: number | null;
  taken: number;
  /** Never negative, even if a church lowers capacity below what is sold. */
  remaining: number;
  isFull: boolean;
}

/**
 * What is left. Holds count against capacity, which is what stops two families
 * checking out at the same instant from both taking the last bunk.
 *
 * `remaining` is clamped at zero: a church that lowers capacity from 50 to 20
 * after 30 people registered has an oversold event, not minus-ten seats.
 */
export function capacityState(input: CapacityInput): CapacityState {
  const taken = Math.max(0, input.confirmed) + Math.max(0, input.held);
  if (input.capacity == null) {
    return { unlimited: true, capacity: null, taken, remaining: Infinity, isFull: false };
  }
  const remaining = Math.max(0, input.capacity - taken);
  return {
    unlimited: false,
    capacity: input.capacity,
    taken,
    remaining,
    isFull: remaining <= 0,
  };
}

export type RegistrationOutcome =
  | { kind: "confirmed" }
  | { kind: "waitlisted" }
  | { kind: "refused"; reason: "full" | "not-enough-room" };

/**
 * Can this party of `quantity` register, and as what?
 *
 * A party is never split across the line: four people asking for four places
 * when three are left go on the waitlist together, because splitting a family
 * is worse than making them wait. That is the single most important rule here.
 */
export function decideRegistration(
  state: CapacityState,
  quantity: number,
  waitlistEnabled: boolean,
): RegistrationOutcome {
  if (quantity <= 0) return { kind: "refused", reason: "not-enough-room" };
  if (state.unlimited || state.remaining >= quantity) return { kind: "confirmed" };
  if (waitlistEnabled) return { kind: "waitlisted" };
  return { kind: "refused", reason: state.remaining <= 0 ? "full" : "not-enough-room" };
}

// ---------------------------------------------------------------------------
// Registration windows
// ---------------------------------------------------------------------------
export interface WindowInput {
  isOpen: boolean;
  opensAt: string | null;
  closesAt: string | null;
}

export type WindowState =
  | { open: true }
  | { open: false; reason: "closed" | "not-yet-open" | "past" };

/** Is registration open right now? Dates are inclusive of the open instant. */
export function registrationWindow(input: WindowInput, now: Date): WindowState {
  if (!input.isOpen) return { open: false, reason: "closed" };
  if (input.opensAt && new Date(input.opensAt).getTime() > now.getTime()) {
    return { open: false, reason: "not-yet-open" };
  }
  if (input.closesAt && new Date(input.closesAt).getTime() <= now.getTime()) {
    return { open: false, reason: "past" };
  }
  return { open: true };
}

// ---------------------------------------------------------------------------
// Ticket availability
// ---------------------------------------------------------------------------
export interface TicketType {
  id: string;
  name: string;
  description?: string | null;
  price_cents: number;
  deposit_cents: number | null;
  capacity: number | null;
  available_from: string | null;
  available_until: string | null;
  is_active: boolean;
  sort_order: number;
}

/**
 * Early-bird pricing is a ticket type with a window, so it disappears on its
 * own date rather than needing anybody to remember to switch it off.
 */
export function ticketIsAvailable(ticket: TicketType, now: Date): boolean {
  if (!ticket.is_active) return false;
  if (ticket.available_from && new Date(ticket.available_from).getTime() > now.getTime()) {
    return false;
  }
  if (ticket.available_until && new Date(ticket.available_until).getTime() <= now.getTime()) {
    return false;
  }
  return true;
}

export function availableTickets(tickets: TicketType[], now: Date): TicketType[] {
  return tickets
    .filter((t) => ticketIsAvailable(t, now))
    .sort((a, b) => a.sort_order - b.sort_order || a.price_cents - b.price_cents);
}

// ---------------------------------------------------------------------------
// Promo codes
// ---------------------------------------------------------------------------
export interface PromoCode {
  code: string;
  kind: PromoKind;
  value: number;
  max_uses: number | null;
  times_used: number;
  expires_at: string | null;
  is_active: boolean;
}

export type PromoRefusal = "unknown" | "inactive" | "expired" | "used-up";

export type PromoResult =
  | { ok: true; discountCents: number; code: string }
  | { ok: false; reason: PromoRefusal };

export const PROMO_REFUSAL_MESSAGES: Record<PromoRefusal, string> = {
  unknown: "We do not recognize that code.",
  inactive: "That code is no longer being accepted.",
  expired: "That code has expired.",
  "used-up": "That code has already been used the maximum number of times.",
};

/** Codes are matched case- and whitespace-insensitively; people type them badly. */
export function normalizePromoCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * What a code is worth against a subtotal.
 *
 * A percentage discount is rounded to the nearest cent, and a discount can
 * never exceed the subtotal — a 150% code or a $50-off code on a $20 ticket
 * makes the ticket free, never a negative charge Stripe would reject.
 */
export function applyPromo(subtotalCents: number, promo: PromoCode | null, now: Date): PromoResult {
  if (!promo) return { ok: false, reason: "unknown" };
  if (!promo.is_active) return { ok: false, reason: "inactive" };
  if (promo.expires_at && new Date(promo.expires_at).getTime() <= now.getTime()) {
    return { ok: false, reason: "expired" };
  }
  if (promo.max_uses != null && promo.times_used >= promo.max_uses) {
    return { ok: false, reason: "used-up" };
  }

  const subtotal = Math.max(0, subtotalCents);
  let discount: number;
  if (promo.kind === "scholarship") discount = subtotal;
  else if (promo.kind === "percent") discount = Math.round((subtotal * promo.value) / 100);
  else discount = promo.value;

  return {
    ok: true,
    code: normalizePromoCode(promo.code),
    discountCents: Math.min(subtotal, Math.max(0, discount)),
  };
}

// ---------------------------------------------------------------------------
// What to charge
// ---------------------------------------------------------------------------
export interface PriceInput {
  ticket: Pick<TicketType, "price_cents" | "deposit_cents">;
  quantity: number;
  promo?: PromoCode | null;
  /** Pay the deposit now rather than the full amount (camps). */
  payDepositOnly?: boolean;
  now?: Date;
}

export interface PriceBreakdown {
  quantity: number;
  unitCents: number;
  subtotalCents: number;
  discountCents: number;
  /** What the registration costs in total, after any discount. */
  totalCents: number;
  /** What is collected right now — the deposit, or the whole total. */
  dueNowCents: number;
  /** What is still owed after this payment. */
  balanceCents: number;
  isDeposit: boolean;
  promoCode: string | null;
  /** Why a code was refused, so the UI can say so rather than silently ignore it. */
  promoError: PromoRefusal | null;
  /** True when nothing is payable, so the Stripe call is skipped entirely. */
  isFree: boolean;
}

/**
 * The full breakdown for a registration.
 *
 * Deposit rules, which are the fiddly part:
 *   * the deposit is PER TICKET, so a family of four pays four deposits;
 *   * a discount comes off the TOTAL, and is applied to the amount due now
 *     first — a scholarship code on a deposit event means they pay nothing now
 *     and nothing later, not a deposit now and a credit later;
 *   * the balance is always total minus what was collected, never negative.
 */
export function priceRegistration(input: PriceInput): PriceBreakdown {
  const now = input.now ?? new Date();
  const quantity = Math.max(0, Math.trunc(input.quantity));
  const unitCents = Math.max(0, input.ticket.price_cents);
  const subtotalCents = unitCents * quantity;

  const promoResult = input.promo ? applyPromo(subtotalCents, input.promo, now) : null;
  const discountCents = promoResult?.ok ? promoResult.discountCents : 0;
  const totalCents = Math.max(0, subtotalCents - discountCents);

  const depositPerTicket = input.ticket.deposit_cents;
  const wantsDeposit = Boolean(input.payDepositOnly && depositPerTicket != null);
  // A deposit is only meaningful while there is still something left to owe.
  const depositTotal = wantsDeposit ? Math.max(0, (depositPerTicket ?? 0) * quantity) : 0;
  const dueNowCents = wantsDeposit ? Math.min(totalCents, depositTotal) : totalCents;
  const balanceCents = Math.max(0, totalCents - dueNowCents);

  return {
    quantity,
    unitCents,
    subtotalCents,
    discountCents,
    totalCents,
    dueNowCents,
    balanceCents,
    isDeposit: wantsDeposit && balanceCents > 0,
    promoCode: promoResult?.ok ? promoResult.code : null,
    promoError: promoResult && !promoResult.ok ? promoResult.reason : null,
    isFree: dueNowCents === 0,
  };
}

// ---------------------------------------------------------------------------
// Waitlist
// ---------------------------------------------------------------------------
export interface WaitlistEntry {
  id: string;
  quantity: number;
  waitlist_position: number | null;
  created_at: string;
}

/** Waitlist order: by explicit position, then by when they asked. */
export function sortWaitlist<T extends WaitlistEntry>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    const pa = a.waitlist_position ?? Number.MAX_SAFE_INTEGER;
    const pb = b.waitlist_position ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
  });
}

/** The next position to hand out, so two people joining at once do not collide. */
export function nextWaitlistPosition(entries: { waitlist_position: number | null }[]): number {
  const highest = entries.reduce((max, e) => Math.max(max, e.waitlist_position ?? 0), 0);
  return highest + 1;
}

/**
 * Who gets promoted when seats free up.
 *
 * Strictly in order, and a party is never split: if three seats free up and the
 * person at the front of the queue needs four, they are NOT skipped over in
 * favour of a party of three behind them. Being overtaken because your family
 * is bigger is exactly the unfairness a waitlist exists to prevent, and a
 * church would hear about it.
 */
export function promoteFromWaitlist<T extends WaitlistEntry>(
  waitlist: T[],
  seatsAvailable: number,
): { promote: T[]; seatsLeft: number; blockedBy: T | null } {
  const queue = sortWaitlist(waitlist);
  const promote: T[] = [];
  let seatsLeft = Math.max(0, seatsAvailable);

  for (const entry of queue) {
    const needed = Math.max(1, entry.quantity);
    if (needed > seatsLeft) {
      return { promote, seatsLeft, blockedBy: entry };
    }
    promote.push(entry);
    seatsLeft -= needed;
  }
  return { promote, seatsLeft, blockedBy: null };
}

/** Renumber a waitlist 1..n after somebody leaves it. */
export function renumberWaitlist<T extends WaitlistEntry>(entries: T[]): T[] {
  return sortWaitlist(entries).map((entry, i) => ({ ...entry, waitlist_position: i + 1 }));
}

// ---------------------------------------------------------------------------
// Cancellation and refunds
// ---------------------------------------------------------------------------
export interface RefundInput {
  amountPaidCents: number;
  alreadyRefundedCents: number;
  requestedCents?: number;
}

export type RefundDecision =
  | { ok: true; refundCents: number; totalRefundedCents: number }
  | { ok: false; reason: "nothing-paid" | "already-refunded" | "exceeds-paid" };

/**
 * How much may actually be refunded. Guards the case that matters: a church
 * clicking Refund twice must not return the money twice.
 */
export function decideRefund(input: RefundInput): RefundDecision {
  const paid = Math.max(0, input.amountPaidCents);
  const refunded = Math.max(0, input.alreadyRefundedCents);
  if (paid === 0) return { ok: false, reason: "nothing-paid" };
  const refundable = paid - refunded;
  if (refundable <= 0) return { ok: false, reason: "already-refunded" };

  const requested = input.requestedCents == null ? refundable : Math.max(0, input.requestedCents);
  if (requested > refundable) return { ok: false, reason: "exceeds-paid" };
  return { ok: true, refundCents: requested, totalRefundedCents: refunded + requested };
}

/** Can this person cancel themselves, and if not, why? */
export function canSelfCancel(
  registration: { person_id: string | null; status: RegistrationStatus },
  settings: { allow_self_cancel: boolean },
  actorId: string,
): { ok: true } | { ok: false; reason: "not-yours" | "not-allowed" | "already-cancelled" } {
  if (registration.person_id !== actorId) return { ok: false, reason: "not-yours" };
  if (registration.status === "cancelled") return { ok: false, reason: "already-cancelled" };
  if (!settings.allow_self_cancel) return { ok: false, reason: "not-allowed" };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Eligibility
// ---------------------------------------------------------------------------
export interface EligibilityInput {
  audience: Audience;
  audienceGroupId: string | null;
  signedIn: boolean;
  /** Group ids the person is an active member of. */
  groupIds: string[];
}

export type Eligibility =
  | { ok: true }
  | { ok: false; reason: "sign-in-required" | "members-only" | "group-only" };

export function checkEligibility(input: EligibilityInput): Eligibility {
  if (input.audience === "public") return { ok: true };
  if (!input.signedIn) return { ok: false, reason: "sign-in-required" };
  if (input.audience === "members") return { ok: true };
  if (input.audienceGroupId && input.groupIds.includes(input.audienceGroupId)) return { ok: true };
  return { ok: false, reason: "group-only" };
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------
export interface RegistrationRow {
  status: RegistrationStatus;
  quantity: number;
  amount_due_cents: number;
  amount_paid_cents: number;
  refunded_cents: number;
}

export interface RegistrationTotals {
  confirmed: number;
  confirmedSeats: number;
  waitlisted: number;
  waitlistedSeats: number;
  cancelled: number;
  /** Money actually collected, less refunds. Cancelled rows still count: the
   *  church did receive that money, and pretending otherwise breaks the books. */
  collectedCents: number;
  refundedCents: number;
  /** Outstanding balances on confirmed registrations only. */
  outstandingCents: number;
}

export function registrationTotals(rows: RegistrationRow[]): RegistrationTotals {
  const totals: RegistrationTotals = {
    confirmed: 0,
    confirmedSeats: 0,
    waitlisted: 0,
    waitlistedSeats: 0,
    cancelled: 0,
    collectedCents: 0,
    refundedCents: 0,
    outstandingCents: 0,
  };
  for (const row of rows) {
    const seats = Math.max(0, row.quantity);
    if (row.status === "confirmed") {
      totals.confirmed += 1;
      totals.confirmedSeats += seats;
      totals.outstandingCents += Math.max(0, row.amount_due_cents - row.amount_paid_cents);
    } else if (row.status === "waitlisted") {
      totals.waitlisted += 1;
      totals.waitlistedSeats += seats;
    } else {
      totals.cancelled += 1;
    }
    totals.collectedCents += Math.max(0, row.amount_paid_cents) - Math.max(0, row.refunded_cents);
    totals.refundedCents += Math.max(0, row.refunded_cents);
  }
  return totals;
}

/** "$45.00" from cents, for display and CSV. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** The absolute URL a check-in QR code encodes. */
export function checkinQrUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/admin/events?checkin=${encodeURIComponent(token)}`;
}

// ---------------------------------------------------------------------------
// PAY-01: a paid event must actually charge
// ---------------------------------------------------------------------------

export type TicketAvailability = {
  id: string;
  is_active: boolean;
  available_from: string | null;
  available_until: string | null;
};

export type TicketChoice =
  | { ok: true; ticketId: string | null }
  | { ok: false; reason: "ticket-required" | "bad-ticket" };

/**
 * Decide whether the ticket a registrant chose may be used.
 *
 * `ticket_type_id` is nullable, and the price falls out of the ticket. So on a
 * paid event, omitting the ticket priced the registration at zero and the
 * handler took the free branch: a confirmed place at a paid camp with nothing
 * owed and nothing paid. The posted price was never trusted, but the posted
 * ABSENCE of a ticket was.
 *
 * A free place on a paid event is a legitimate thing for a church to offer. It
 * just has to be declared: a ticket type priced at zero, not the lack of a
 * ticket. Promo codes still reduce a real ticket to nothing through
 * priceRegistration, which is unchanged.
 *
 * Availability is checked here too. The old lookup matched only the id and the
 * event, so an archived ticket type or a lapsed early-bird price still worked.
 */
export function chooseTicket(input: {
  requiresPayment: boolean;
  ticketTypeId: string | null;
  /** The ticket row, already confirmed to belong to this event, or null. */
  ticket: TicketAvailability | null;
  now: Date;
}): TicketChoice {
  if (!input.ticketTypeId) {
    // A free event needs no ticket. A paid one cannot be registered for
    // without naming what is being bought.
    return input.requiresPayment
      ? { ok: false, reason: "ticket-required" }
      : { ok: true, ticketId: null };
  }

  const t = input.ticket;
  if (!t || t.id !== input.ticketTypeId) return { ok: false, reason: "bad-ticket" };
  if (!t.is_active) return { ok: false, reason: "bad-ticket" };

  const at = input.now.getTime();
  if (t.available_from && new Date(t.available_from).getTime() > at) {
    return { ok: false, reason: "bad-ticket" };
  }
  if (t.available_until && new Date(t.available_until).getTime() <= at) {
    return { ok: false, reason: "bad-ticket" };
  }

  return { ok: true, ticketId: t.id };
}
