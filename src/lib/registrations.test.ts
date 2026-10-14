import { describe, expect, it } from "vitest";
import {
  applyPromo,
  availableTickets,
  canSelfCancel,
  capacityState,
  checkEligibility,
  checkinQrUrl,
  decideRefund,
  decideRegistration,
  formatCents,
  nextWaitlistPosition,
  normalizePromoCode,
  priceRegistration,
  promoteFromWaitlist,
  registrationTotals,
  registrationWindow,
  renumberWaitlist,
  sortWaitlist,
  ticketIsAvailable,
  type PromoCode,
  type TicketType,
  type WaitlistEntry,
  chooseTicket,
} from "./registrations";

const now = new Date("2026-06-01T12:00:00Z");

// ---------------------------------------------------------------------------
// Capacity
// ---------------------------------------------------------------------------
describe("capacityState", () => {
  it("counts holds against capacity, so the last seat cannot sell twice", () => {
    const s = capacityState({ capacity: 10, confirmed: 7, held: 2 });
    expect(s.taken).toBe(9);
    expect(s.remaining).toBe(1);
    expect(s.isFull).toBe(false);
  });

  it("is full once holds fill it, before any of them have paid", () => {
    const s = capacityState({ capacity: 10, confirmed: 8, held: 2 });
    expect(s.isFull).toBe(true);
    expect(s.remaining).toBe(0);
  });

  it("treats a missing capacity as unlimited, never as zero", () => {
    const s = capacityState({ capacity: null, confirmed: 500, held: 3 });
    expect(s.unlimited).toBe(true);
    expect(s.isFull).toBe(false);
    expect(s.remaining).toBe(Infinity);
  });

  it("never reports negative seats when an event is oversold", () => {
    // A church lowers capacity from 50 to 20 after 30 people registered.
    const s = capacityState({ capacity: 20, confirmed: 30, held: 0 });
    expect(s.remaining).toBe(0);
    expect(s.isFull).toBe(true);
    expect(s.taken).toBe(30);
  });

  it("ignores nonsense negative counts", () => {
    expect(capacityState({ capacity: 10, confirmed: -5, held: -2 }).taken).toBe(0);
  });
});

describe("decideRegistration", () => {
  const room = capacityState({ capacity: 10, confirmed: 6, held: 0 }); // 4 left
  const full = capacityState({ capacity: 10, confirmed: 10, held: 0 });

  it("confirms a party that fits", () => {
    expect(decideRegistration(room, 4, true)).toEqual({ kind: "confirmed" });
    expect(decideRegistration(room, 1, true)).toEqual({ kind: "confirmed" });
  });

  it("NEVER splits a party across the capacity line", () => {
    // Three seats left, a family of four asks. They wait together.
    const three = capacityState({ capacity: 10, confirmed: 7, held: 0 });
    expect(decideRegistration(three, 4, true)).toEqual({ kind: "waitlisted" });
  });

  it("waitlists when full, if a waitlist is offered", () => {
    expect(decideRegistration(full, 1, true)).toEqual({ kind: "waitlisted" });
  });

  it("refuses when full and no waitlist is offered", () => {
    expect(decideRegistration(full, 1, false)).toEqual({ kind: "refused", reason: "full" });
    const three = capacityState({ capacity: 10, confirmed: 7, held: 0 });
    expect(decideRegistration(three, 4, false)).toEqual({
      kind: "refused",
      reason: "not-enough-room",
    });
  });

  it("always confirms against unlimited capacity", () => {
    const unlimited = capacityState({ capacity: null, confirmed: 999, held: 9 });
    expect(decideRegistration(unlimited, 40, false)).toEqual({ kind: "confirmed" });
  });

  it("refuses a party of nobody", () => {
    expect(decideRegistration(room, 0, true)).toEqual({
      kind: "refused",
      reason: "not-enough-room",
    });
  });
});

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------
describe("registrationWindow", () => {
  it("is open inside the window", () => {
    expect(
      registrationWindow(
        { isOpen: true, opensAt: "2026-05-01T00:00:00Z", closesAt: "2026-07-01T00:00:00Z" },
        now,
      ),
    ).toEqual({ open: true });
  });

  it("is closed before it opens and after it closes", () => {
    expect(
      registrationWindow({ isOpen: true, opensAt: "2026-07-01T00:00:00Z", closesAt: null }, now),
    ).toEqual({ open: false, reason: "not-yet-open" });
    expect(
      registrationWindow({ isOpen: true, opensAt: null, closesAt: "2026-05-01T00:00:00Z" }, now),
    ).toEqual({ open: false, reason: "past" });
  });

  it("respects the switch regardless of dates", () => {
    expect(registrationWindow({ isOpen: false, opensAt: null, closesAt: null }, now)).toEqual({
      open: false,
      reason: "closed",
    });
  });

  it("is open with no dates set at all", () => {
    expect(registrationWindow({ isOpen: true, opensAt: null, closesAt: null }, now)).toEqual({
      open: true,
    });
  });
});

// ---------------------------------------------------------------------------
// Tickets
// ---------------------------------------------------------------------------
function ticket(over: Partial<TicketType> = {}): TicketType {
  return {
    id: "t1",
    name: "Adult",
    price_cents: 4500,
    deposit_cents: null,
    capacity: null,
    available_from: null,
    available_until: null,
    is_active: true,
    sort_order: 0,
    ...over,
  };
}

describe("ticket availability", () => {
  it("hides an inactive ticket", () => {
    expect(ticketIsAvailable(ticket({ is_active: false }), now)).toBe(false);
  });

  it("expires early-bird pricing on its own date, with nobody remembering to", () => {
    const earlyBird = ticket({ available_until: "2026-05-01T00:00:00Z" });
    expect(ticketIsAvailable(earlyBird, now)).toBe(false);
    expect(ticketIsAvailable(earlyBird, new Date("2026-04-01T00:00:00Z"))).toBe(true);
  });

  it("holds a ticket back until its start date", () => {
    expect(ticketIsAvailable(ticket({ available_from: "2026-07-01T00:00:00Z" }), now)).toBe(false);
  });

  it("orders available tickets by sort order, then price", () => {
    const list = [
      ticket({ id: "c", sort_order: 1, price_cents: 100 }),
      ticket({ id: "a", sort_order: 0, price_cents: 900 }),
      ticket({ id: "b", sort_order: 0, price_cents: 100 }),
      ticket({ id: "gone", is_active: false }),
    ];
    expect(availableTickets(list, now).map((t) => t.id)).toEqual(["b", "a", "c"]);
  });
});

// ---------------------------------------------------------------------------
// Promo codes
// ---------------------------------------------------------------------------
function promo(over: Partial<PromoCode> = {}): PromoCode {
  return {
    code: "EARLY",
    kind: "percent",
    value: 10,
    max_uses: null,
    times_used: 0,
    expires_at: null,
    is_active: true,
    ...over,
  };
}

describe("applyPromo", () => {
  it("takes a percentage off, rounded to the nearest cent", () => {
    expect(applyPromo(4500, promo({ value: 10 }), now)).toEqual({
      ok: true,
      code: "EARLY",
      discountCents: 450,
    });
    // 33% of $10.01 is 330.33 cents.
    expect(applyPromo(1001, promo({ value: 33 }), now)).toMatchObject({ discountCents: 330 });
  });

  it("takes a flat amount off", () => {
    expect(applyPromo(4500, promo({ kind: "amount", value: 1000 }), now)).toMatchObject({
      discountCents: 1000,
    });
  });

  it("makes a scholarship free", () => {
    expect(applyPromo(4500, promo({ kind: "scholarship" }), now)).toMatchObject({
      discountCents: 4500,
    });
  });

  it("never discounts more than the subtotal — no negative charge reaches Stripe", () => {
    expect(applyPromo(2000, promo({ kind: "amount", value: 5000 }), now)).toMatchObject({
      discountCents: 2000,
    });
    expect(applyPromo(2000, promo({ kind: "percent", value: 100 }), now)).toMatchObject({
      discountCents: 2000,
    });
  });

  it("refuses a code that is unknown, off, expired, or used up", () => {
    expect(applyPromo(4500, null, now)).toEqual({ ok: false, reason: "unknown" });
    expect(applyPromo(4500, promo({ is_active: false }), now)).toEqual({
      ok: false,
      reason: "inactive",
    });
    expect(applyPromo(4500, promo({ expires_at: "2026-05-01T00:00:00Z" }), now)).toEqual({
      ok: false,
      reason: "expired",
    });
    expect(applyPromo(4500, promo({ max_uses: 5, times_used: 5 }), now)).toEqual({
      ok: false,
      reason: "used-up",
    });
  });

  it("still honours a code on its last use", () => {
    expect(applyPromo(4500, promo({ max_uses: 5, times_used: 4 }), now).ok).toBe(true);
  });

  it("normalizes what people actually type", () => {
    expect(normalizePromoCode("  ear ly  ")).toBe("EARLY");
    expect(normalizePromoCode("Early")).toBe("EARLY");
  });
});

// ---------------------------------------------------------------------------
// Pricing — the part that must never be wrong
// ---------------------------------------------------------------------------
describe("priceRegistration", () => {
  it("multiplies by the number of people", () => {
    const p = priceRegistration({ ticket: ticket(), quantity: 4, now });
    expect(p.subtotalCents).toBe(18000);
    expect(p.totalCents).toBe(18000);
    expect(p.dueNowCents).toBe(18000);
    expect(p.balanceCents).toBe(0);
    expect(p.isFree).toBe(false);
  });

  it("applies a discount to the whole party, not per person", () => {
    const p = priceRegistration({
      ticket: ticket(),
      quantity: 4,
      promo: promo({ kind: "amount", value: 1000 }),
      now,
    });
    expect(p.discountCents).toBe(1000);
    expect(p.totalCents).toBe(17000);
  });

  it("charges the deposit PER TICKET, so a family of four pays four deposits", () => {
    const p = priceRegistration({
      ticket: ticket({ price_cents: 30000, deposit_cents: 5000 }),
      quantity: 4,
      payDepositOnly: true,
      now,
    });
    expect(p.totalCents).toBe(120000);
    expect(p.dueNowCents).toBe(20000);
    expect(p.balanceCents).toBe(100000);
    expect(p.isDeposit).toBe(true);
  });

  it("charges the full amount when the deposit option is not taken", () => {
    const p = priceRegistration({
      ticket: ticket({ price_cents: 30000, deposit_cents: 5000 }),
      quantity: 1,
      payDepositOnly: false,
      now,
    });
    expect(p.dueNowCents).toBe(30000);
    expect(p.balanceCents).toBe(0);
    expect(p.isDeposit).toBe(false);
  });

  it("ignores a deposit request on a ticket that has no deposit", () => {
    const p = priceRegistration({
      ticket: ticket({ price_cents: 4500, deposit_cents: null }),
      quantity: 1,
      payDepositOnly: true,
      now,
    });
    expect(p.dueNowCents).toBe(4500);
    expect(p.isDeposit).toBe(false);
  });

  it("a scholarship on a deposit event means nothing now AND nothing later", () => {
    // The failure this guards: charging a deposit and leaving a credit behind.
    const p = priceRegistration({
      ticket: ticket({ price_cents: 30000, deposit_cents: 5000 }),
      quantity: 2,
      payDepositOnly: true,
      promo: promo({ kind: "scholarship" }),
      now,
    });
    expect(p.totalCents).toBe(0);
    expect(p.dueNowCents).toBe(0);
    expect(p.balanceCents).toBe(0);
    expect(p.isDeposit).toBe(false);
    expect(p.isFree).toBe(true);
  });

  it("never asks for a deposit larger than what is left after a discount", () => {
    const p = priceRegistration({
      ticket: ticket({ price_cents: 10000, deposit_cents: 8000 }),
      quantity: 1,
      payDepositOnly: true,
      promo: promo({ kind: "amount", value: 5000 }),
      now,
    });
    expect(p.totalCents).toBe(5000);
    expect(p.dueNowCents).toBe(5000); // not 8000
    expect(p.balanceCents).toBe(0);
  });

  it("marks a free registration so the Stripe call is skipped entirely", () => {
    expect(priceRegistration({ ticket: ticket({ price_cents: 0 }), quantity: 3, now }).isFree).toBe(
      true,
    );
  });

  it("reports why a promo code was refused instead of silently ignoring it", () => {
    const p = priceRegistration({
      ticket: ticket(),
      quantity: 1,
      promo: promo({ expires_at: "2026-01-01T00:00:00Z" }),
      now,
    });
    expect(p.discountCents).toBe(0);
    expect(p.promoCode).toBeNull();
    expect(p.promoError).toBe("expired");
  });

  it("handles a zero or fractional quantity without producing odd money", () => {
    expect(priceRegistration({ ticket: ticket(), quantity: 0, now }).totalCents).toBe(0);
    expect(priceRegistration({ ticket: ticket(), quantity: 2.7, now }).quantity).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Waitlist
// ---------------------------------------------------------------------------
function entry(
  id: string,
  quantity: number,
  position: number | null,
  created: string,
): WaitlistEntry {
  return { id, quantity, waitlist_position: position, created_at: created };
}

describe("waitlist ordering", () => {
  it("orders by position, then by when they asked", () => {
    const list = [
      entry("c", 1, 3, "2026-01-03T00:00:00Z"),
      entry("a", 1, 1, "2026-01-01T00:00:00Z"),
      entry("b", 1, 2, "2026-01-02T00:00:00Z"),
    ];
    expect(sortWaitlist(list).map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("falls back to arrival order when positions are missing", () => {
    const list = [
      entry("late", 1, null, "2026-01-05T00:00:00Z"),
      entry("early", 1, null, "2026-01-01T00:00:00Z"),
    ];
    expect(sortWaitlist(list).map((e) => e.id)).toEqual(["early", "late"]);
  });

  it("hands out the next position without colliding", () => {
    expect(nextWaitlistPosition([])).toBe(1);
    expect(nextWaitlistPosition([{ waitlist_position: 1 }, { waitlist_position: 4 }])).toBe(5);
    expect(nextWaitlistPosition([{ waitlist_position: null }])).toBe(1);
  });

  it("renumbers 1..n after somebody leaves", () => {
    const list = [entry("a", 1, 2, "t1"), entry("b", 1, 5, "t2"), entry("c", 1, 9, "t3")];
    expect(renumberWaitlist(list).map((e) => [e.id, e.waitlist_position])).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);
  });
});

describe("promoteFromWaitlist", () => {
  it("promotes in order while seats last", () => {
    const list = [entry("a", 1, 1, "t1"), entry("b", 1, 2, "t2"), entry("c", 1, 3, "t3")];
    const r = promoteFromWaitlist(list, 2);
    expect(r.promote.map((e) => e.id)).toEqual(["a", "b"]);
    expect(r.seatsLeft).toBe(0);
    expect(r.blockedBy?.id).toBe("c");
  });

  it("STOPS at a party too big for the seats, rather than skipping them", () => {
    // Three seats free. The front of the queue needs four. Nobody behind them
    // jumps the queue just because their family is smaller.
    const list = [entry("family", 4, 1, "t1"), entry("single", 1, 2, "t2")];
    const r = promoteFromWaitlist(list, 3);
    expect(r.promote).toEqual([]);
    expect(r.blockedBy?.id).toBe("family");
    expect(r.seatsLeft).toBe(3);
  });

  it("promotes a whole family when the seats are there", () => {
    const list = [entry("family", 4, 1, "t1"), entry("single", 1, 2, "t2")];
    const r = promoteFromWaitlist(list, 5);
    expect(r.promote.map((e) => e.id)).toEqual(["family", "single"]);
    expect(r.seatsLeft).toBe(0);
  });

  it("promotes nobody when no seats freed", () => {
    expect(promoteFromWaitlist([entry("a", 1, 1, "t1")], 0).promote).toEqual([]);
    expect(promoteFromWaitlist([entry("a", 1, 1, "t1")], -3).promote).toEqual([]);
  });

  it("empties a waitlist that fits entirely", () => {
    const list = [entry("a", 2, 1, "t1"), entry("b", 1, 2, "t2")];
    const r = promoteFromWaitlist(list, 10);
    expect(r.promote).toHaveLength(2);
    expect(r.blockedBy).toBeNull();
    expect(r.seatsLeft).toBe(7);
  });

  it("treats a zero quantity as one seat rather than promoting for free", () => {
    expect(promoteFromWaitlist([entry("odd", 0, 1, "t1")], 1).promote).toHaveLength(1);
    expect(promoteFromWaitlist([entry("odd", 0, 1, "t1")], 0).promote).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------
describe("decideRefund", () => {
  it("refunds everything collected by default", () => {
    expect(decideRefund({ amountPaidCents: 4500, alreadyRefundedCents: 0 })).toEqual({
      ok: true,
      refundCents: 4500,
      totalRefundedCents: 4500,
    });
  });

  it("refuses a SECOND full refund — the money must not go back twice", () => {
    expect(decideRefund({ amountPaidCents: 4500, alreadyRefundedCents: 4500 })).toEqual({
      ok: false,
      reason: "already-refunded",
    });
  });

  it("allows a partial refund and then only the remainder", () => {
    expect(
      decideRefund({ amountPaidCents: 4500, alreadyRefundedCents: 0, requestedCents: 2000 }),
    ).toMatchObject({ ok: true, refundCents: 2000, totalRefundedCents: 2000 });
    expect(
      decideRefund({ amountPaidCents: 4500, alreadyRefundedCents: 2000, requestedCents: 2500 }),
    ).toMatchObject({ ok: true, totalRefundedCents: 4500 });
    expect(
      decideRefund({ amountPaidCents: 4500, alreadyRefundedCents: 2000, requestedCents: 3000 }),
    ).toEqual({ ok: false, reason: "exceeds-paid" });
  });

  it("refuses to refund a registration that never paid", () => {
    expect(decideRefund({ amountPaidCents: 0, alreadyRefundedCents: 0 })).toEqual({
      ok: false,
      reason: "nothing-paid",
    });
  });
});

describe("canSelfCancel", () => {
  const settings = { allow_self_cancel: true };
  it("lets somebody cancel their own registration", () => {
    expect(canSelfCancel({ person_id: "me", status: "confirmed" }, settings, "me")).toEqual({
      ok: true,
    });
  });
  it("refuses somebody else's", () => {
    expect(canSelfCancel({ person_id: "them", status: "confirmed" }, settings, "me")).toEqual({
      ok: false,
      reason: "not-yours",
    });
  });
  it("refuses when the church has turned self-cancel off", () => {
    expect(
      canSelfCancel({ person_id: "me", status: "confirmed" }, { allow_self_cancel: false }, "me"),
    ).toEqual({ ok: false, reason: "not-allowed" });
  });
  it("refuses to cancel twice", () => {
    expect(canSelfCancel({ person_id: "me", status: "cancelled" }, settings, "me")).toEqual({
      ok: false,
      reason: "already-cancelled",
    });
  });
});

// ---------------------------------------------------------------------------
// Eligibility
// ---------------------------------------------------------------------------
describe("checkEligibility", () => {
  it("lets anyone register for a public event", () => {
    expect(
      checkEligibility({
        audience: "public",
        audienceGroupId: null,
        signedIn: false,
        groupIds: [],
      }),
    ).toEqual({ ok: true });
  });
  it("requires a sign-in for a members-only event", () => {
    expect(
      checkEligibility({
        audience: "members",
        audienceGroupId: null,
        signedIn: false,
        groupIds: [],
      }),
    ).toEqual({ ok: false, reason: "sign-in-required" });
    expect(
      checkEligibility({
        audience: "members",
        audienceGroupId: null,
        signedIn: true,
        groupIds: [],
      }),
    ).toEqual({ ok: true });
  });
  it("checks group membership for a group-only event", () => {
    const input = { audience: "group" as const, audienceGroupId: "g1", signedIn: true };
    expect(checkEligibility({ ...input, groupIds: ["g1"] })).toEqual({ ok: true });
    expect(checkEligibility({ ...input, groupIds: ["g2"] })).toEqual({
      ok: false,
      reason: "group-only",
    });
  });
});

// ---------------------------------------------------------------------------
// Totals
// ---------------------------------------------------------------------------
describe("registrationTotals", () => {
  const rows = [
    {
      status: "confirmed" as const,
      quantity: 2,
      amount_due_cents: 9000,
      amount_paid_cents: 9000,
      refunded_cents: 0,
    },
    {
      status: "confirmed" as const,
      quantity: 4,
      amount_due_cents: 120000,
      amount_paid_cents: 20000, // deposit only
      refunded_cents: 0,
    },
    {
      status: "waitlisted" as const,
      quantity: 3,
      amount_due_cents: 0,
      amount_paid_cents: 0,
      refunded_cents: 0,
    },
    {
      status: "cancelled" as const,
      quantity: 1,
      amount_due_cents: 4500,
      amount_paid_cents: 4500,
      refunded_cents: 4500,
    },
  ];

  it("counts people and seats separately, because one registration can be a family", () => {
    const t = registrationTotals(rows);
    expect(t.confirmed).toBe(2);
    expect(t.confirmedSeats).toBe(6);
    expect(t.waitlisted).toBe(1);
    expect(t.waitlistedSeats).toBe(3);
    expect(t.cancelled).toBe(1);
  });

  it("reports outstanding balances on confirmed registrations", () => {
    expect(registrationTotals(rows).outstandingCents).toBe(100000);
  });

  it("nets refunds out of what was collected", () => {
    const t = registrationTotals(rows);
    // 9000 + 20000 + 0 + (4500 - 4500)
    expect(t.collectedCents).toBe(29000);
    expect(t.refundedCents).toBe(4500);
  });

  it("totals an empty event as all zeroes", () => {
    expect(registrationTotals([])).toMatchObject({
      confirmed: 0,
      collectedCents: 0,
      outstandingCents: 0,
    });
  });
});

describe("formatCents", () => {
  it("formats money the way a receipt does", () => {
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(4500)).toBe("$45.00");
    expect(formatCents(4505)).toBe("$45.05");
    expect(formatCents(120000)).toBe("$1200.00");
    expect(formatCents(-500)).toBe("-$5.00");
  });
});

describe("checkinQrUrl", () => {
  it("encodes the token, not the registration id", () => {
    expect(checkinQrUrl("https://church.org/", "abc123")).toBe(
      "https://church.org/admin/events?checkin=abc123",
    );
  });
});

// ---------------------------------------------------------------------------
// PAY-01. ticket_type_id is nullable and the price comes from the ticket, so
// omitting it priced a paid registration at zero and the handler took the free
// branch: a confirmed place at a paid camp with nothing owed and nothing paid.
// ---------------------------------------------------------------------------
describe("chooseTicket", () => {
  const live = {
    id: "11111111-1111-4111-8111-111111111111",
    is_active: true,
    available_from: null,
    available_until: null,
  };
  const now = new Date("2026-06-01T12:00:00Z");

  it("refuses a paid event with no ticket chosen — the whole bug", () => {
    const r = chooseTicket({
      requiresPayment: true,
      ticketTypeId: null,
      ticket: null,
      now,
    });
    expect(r).toEqual({ ok: false, reason: "ticket-required" });
  });

  it("allows a free event with no ticket", () => {
    expect(chooseTicket({ requiresPayment: false, ticketTypeId: null, ticket: null, now })).toEqual(
      { ok: true, ticketId: null },
    );
  });

  it("allows a real ticket on a paid event", () => {
    expect(
      chooseTicket({ requiresPayment: true, ticketTypeId: live.id, ticket: live, now }),
    ).toEqual({ ok: true, ticketId: live.id });
  });

  it("refuses a ticket id that resolved to nothing", () => {
    expect(
      chooseTicket({ requiresPayment: true, ticketTypeId: live.id, ticket: null, now }),
    ).toEqual({ ok: false, reason: "bad-ticket" });
  });

  // The old lookup matched the id and the event and nothing else, so these two
  // still priced a registration.
  it("refuses an archived ticket type", () => {
    expect(
      chooseTicket({
        requiresPayment: true,
        ticketTypeId: live.id,
        ticket: { ...live, is_active: false },
        now,
      }),
    ).toEqual({ ok: false, reason: "bad-ticket" });
  });

  it("refuses an early-bird price that has lapsed", () => {
    expect(
      chooseTicket({
        requiresPayment: true,
        ticketTypeId: live.id,
        ticket: { ...live, available_until: "2026-05-01T00:00:00Z" },
        now,
      }),
    ).toEqual({ ok: false, reason: "bad-ticket" });
  });

  it("refuses a ticket that has not opened yet", () => {
    expect(
      chooseTicket({
        requiresPayment: true,
        ticketTypeId: live.id,
        ticket: { ...live, available_from: "2026-07-01T00:00:00Z" },
        now,
      }),
    ).toEqual({ ok: false, reason: "bad-ticket" });
  });

  // A church genuinely does offer free places at a paid event. The rule is that
  // it must be declared as a zero-priced ticket, which this still allows.
  it("allows a declared free ticket on a paid event", () => {
    expect(
      chooseTicket({ requiresPayment: true, ticketTypeId: live.id, ticket: live, now }),
    ).toEqual({ ok: true, ticketId: live.id });
  });
});
