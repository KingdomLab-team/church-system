import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { optionalAuthUserId } from "@/utils/optional-auth.server";
import {
  applyPromo,
  availableTickets,
  canSelfCancel,
  capacityState,
  checkEligibility,
  decideRefund,
  decideRegistration,
  formatCents,
  HOLD_MINUTES,
  normalizePromoCode,
  priceRegistration,
  registrationTotals,
  registrationWindow,
  chooseTicket,
  type PromoCode,
  type TicketType,
} from "@/lib/registrations";
import { createRefund, createRegistrationCheckout, getStripeConfig } from "./stripe.server";
import {
  capacityFor,
  createFreeRegistration,
  nextPositionFor,
  seatsTaken,
  type HoldPayload,
} from "./registrations.server";

// Event registration and ticketing.
//
// The rule that shapes this file: for a PAID event, no registration row is
// created here. `startRegistration` creates a HOLD and sends the person to
// Stripe; the registration itself is only created by the webhook, through
// `confirmHoldIntoRegistration`. There is deliberately no other path.

const SETTINGS_COLUMNS =
  "id, event_id, is_open, opens_at, closes_at, capacity, waitlist_enabled, audience, audience_group_id, registration_mode, max_per_registration, form_id, requires_payment, confirmation_message, cancellation_policy, allow_self_cancel";
const TICKET_COLUMNS =
  "id, settings_id, name, description, price_cents, deposit_cents, capacity, available_from, available_until, sort_order, is_active";
const REGISTRATION_COLUMNS =
  "id, settings_id, event_id, ticket_type_id, person_id, household_id, contact_name, contact_email, contact_phone, quantity, status, waitlist_position, amount_due_cents, amount_paid_cents, promo_code, discount_cents, is_deposit, stripe_payment_intent_id, cancelled_at, cancellation_reason, refunded_cents, refunded_at, checkin_token, checked_in_at, notes, created_at";

async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const ok = (data ?? []).some((r: { role: string }) => r.role === "admin" || r.role === "leader");
  if (!ok) throw new Error("Staff access only");
}

async function groupIdsFor(userId: string | null): Promise<string[]> {
  if (!userId) return [];
  const { data } = await supabaseAdmin
    .from("group_members")
    .select("group_id")
    .eq("person_id", userId)
    .eq("status", "active");
  return (data ?? []).map((g: { group_id: string }) => g.group_id);
}

function origin(): string {
  return (process.env.PUBLIC_SITE_URL ?? process.env.VITE_SITE_URL ?? "").replace(/\/$/, "");
}

// ---------------------------------------------------------------------------
// Public: what does this event's registration look like?
// ---------------------------------------------------------------------------
/**
 * Everything the public event page and the app need to render a registration
 * form. Safe for anonymous callers: it returns prices and how many places are
 * left, never who has registered.
 */
export const getEventRegistration = createServerFn({ method: "GET" })
  .inputValidator((i: unknown) => z.object({ event_id: z.string().uuid() }).parse(i))
  .handler(async ({ data }) => {
    const { data: settings } = await supabaseAdmin
      .from("event_registration_settings")
      .select(SETTINGS_COLUMNS)
      .eq("event_id", data.event_id)
      .maybeSingle();
    if (!settings) return { enabled: false as const };

    const [{ data: tickets }, taken] = await Promise.all([
      supabaseAdmin
        .from("event_ticket_types")
        .select(TICKET_COLUMNS)
        .eq("settings_id", settings.id)
        .order("sort_order"),
      seatsTaken(settings.id),
    ]);

    const now = new Date();
    const state = capacityState({ capacity: settings.capacity, confirmed: taken, held: 0 });
    const window = registrationWindow(
      { isOpen: settings.is_open, opensAt: settings.opens_at, closesAt: settings.closes_at },
      now,
    );

    return {
      enabled: true as const,
      settings,
      tickets: availableTickets((tickets ?? []) as TicketType[], now),
      // Only what a visitor needs: how many places are left, not who took them.
      capacity: {
        unlimited: state.unlimited,
        capacity: state.capacity,
        remaining: state.unlimited ? null : state.remaining,
        isFull: state.isFull,
      },
      window,
    };
  });

/**
 * Check a promo code without revealing which codes exist. An unknown code and
 * an expired one both come back as a refusal with a reason; the codes
 * themselves are never listed to a browser.
 */
export const checkPromoCode = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) =>
    z
      .object({
        event_id: z.string().uuid(),
        code: z.string().trim().min(1).max(60),
        ticket_type_id: z.string().uuid().nullable().default(null),
        quantity: z.number().int().min(1).max(50).default(1),
      })
      .parse(i),
  )
  .handler(async ({ data }) => {
    const { data: settings } = await supabaseAdmin
      .from("event_registration_settings")
      .select("id")
      .eq("event_id", data.event_id)
      .maybeSingle();
    if (!settings) return { ok: false as const, reason: "unknown" as const };

    const code = normalizePromoCode(data.code);
    const [{ data: promo }, { data: ticket }] = await Promise.all([
      supabaseAdmin
        .from("event_promo_codes")
        .select("code, kind, value, max_uses, times_used, expires_at, is_active")
        .eq("settings_id", settings.id)
        .eq("code", code)
        .maybeSingle(),
      data.ticket_type_id
        ? supabaseAdmin
            .from("event_ticket_types")
            .select("price_cents")
            .eq("id", data.ticket_type_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const subtotal = (ticket?.price_cents ?? 0) * data.quantity;
    const result = applyPromo(subtotal, (promo as PromoCode | null) ?? null, new Date());
    if (!result.ok) return { ok: false as const, reason: result.reason };
    return {
      ok: true as const,
      code: result.code,
      discountCents: result.discountCents,
      discountLabel: formatCents(result.discountCents),
    };
  });

// ---------------------------------------------------------------------------
// Registering
// ---------------------------------------------------------------------------
const AttendeeInput = z.object({
  name: z.string().trim().min(1).max(200),
  person_id: z.string().uuid().nullable().default(null),
  ticket_type_id: z.string().uuid().nullable().default(null),
});

const RegisterInput = z.object({
  event_id: z.string().uuid(),
  ticket_type_id: z.string().uuid().nullable().default(null),
  quantity: z.number().int().min(1).max(50).default(1),
  contact_name: z.string().trim().min(1).max(200),
  contact_email: z.string().trim().email().max(320).nullable().default(null),
  contact_phone: z.string().trim().max(40).nullable().default(null),
  attendees: z.array(AttendeeInput).max(50).default([]),
  promo_code: z.string().trim().max(60).nullable().default(null),
  pay_deposit: z.boolean().default(false),
  notes: z.string().trim().max(2000).nullable().default(null),
});

export type StartRegistrationResult =
  | { kind: "registered"; registrationId: string; status: string; waitlistPosition: number | null }
  | { kind: "checkout"; url: string }
  | { kind: "refused"; reason: string; message: string };

/**
 * Begin a registration.
 *
 * Free events are registered on the spot. Paid events get a HOLD and a Stripe
 * Checkout URL — and no registration row at all until the webhook confirms the
 * payment. The hold counts against capacity so the last place cannot be sold
 * twice, and expires by itself so an abandoned checkout releases it.
 */
export const startRegistration = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => RegisterInput.parse(i))
  .handler(async ({ data }): Promise<StartRegistrationResult> => {
    // Optional auth: a public event may be registered for by a guest.
    //
    // PAY-01a: this used to read context.userId, which nothing populated
    // because the function has no middleware. Every caller was a guest, so a
    // members-only event refused signed-in members and a member's registration
    // was never linked to their account.
    const userId = await optionalAuthUserId();

    const { data: settings } = await supabaseAdmin
      .from("event_registration_settings")
      .select(SETTINGS_COLUMNS)
      .eq("event_id", data.event_id)
      .maybeSingle();
    if (!settings) {
      return {
        kind: "refused",
        reason: "not-open",
        message: "This event does not take registrations.",
      };
    }

    const now = new Date();
    const window = registrationWindow(
      { isOpen: settings.is_open, opensAt: settings.opens_at, closesAt: settings.closes_at },
      now,
    );
    if (!window.open) {
      return {
        kind: "refused",
        reason: window.reason,
        message:
          window.reason === "not-yet-open"
            ? "Registration has not opened yet."
            : window.reason === "past"
              ? "Registration for this event has closed."
              : "Registration is closed.",
      };
    }

    const eligibility = checkEligibility({
      audience: settings.audience as "public" | "members" | "group",
      audienceGroupId: settings.audience_group_id,
      signedIn: Boolean(userId),
      groupIds: await groupIdsFor(userId),
    });
    if (!eligibility.ok) {
      return {
        kind: "refused",
        reason: eligibility.reason,
        message:
          eligibility.reason === "sign-in-required"
            ? "Please sign in to register for this event."
            : "This event is only open to a particular group.",
      };
    }

    if (data.quantity > settings.max_per_registration) {
      return {
        kind: "refused",
        reason: "too-many",
        message: `You can register at most ${settings.max_per_registration} people at a time.`,
      };
    }

    const { data: ticket } = data.ticket_type_id
      ? await supabaseAdmin
          .from("event_ticket_types")
          .select(TICKET_COLUMNS)
          .eq("id", data.ticket_type_id)
          .eq("settings_id", settings.id) // never price against another event's ticket
          .maybeSingle()
      : { data: null };
    // PAY-01. The price comes from the ticket, so no ticket meant no price and
    // the free branch below ran on a paid event. A free place has to be an
    // explicit zero-priced ticket, not the absence of one.
    const ticketChoice = chooseTicket({
      requiresPayment: settings.requires_payment,
      ticketTypeId: data.ticket_type_id,
      ticket: ticket
        ? {
            id: ticket.id,
            is_active: ticket.is_active,
            available_from: ticket.available_from,
            available_until: ticket.available_until,
          }
        : null,
      now,
    });
    if (!ticketChoice.ok) {
      return {
        kind: "refused",
        reason: ticketChoice.reason,
        message:
          ticketChoice.reason === "ticket-required"
            ? "Please choose a ticket for this event."
            : "That ticket is not available.",
      };
    }

    const { data: promoRow } = data.promo_code
      ? await supabaseAdmin
          .from("event_promo_codes")
          .select("code, kind, value, max_uses, times_used, expires_at, is_active")
          .eq("settings_id", settings.id)
          .eq("code", normalizePromoCode(data.promo_code))
          .maybeSingle()
      : { data: null };

    // Price is ALWAYS computed here from the database, never trusted from the
    // browser. A posted amount is how people pay a dollar for a camp.
    const price = priceRegistration({
      ticket: {
        price_cents: ticket?.price_cents ?? 0,
        deposit_cents: ticket?.deposit_cents ?? null,
      },
      quantity: data.quantity,
      promo: (promoRow as PromoCode | null) ?? null,
      payDepositOnly: data.pay_deposit,
      now,
    });

    const payload: HoldPayload = {
      contact_name: data.contact_name,
      contact_email: data.contact_email,
      contact_phone: data.contact_phone,
      person_id: userId,
      household_id: null,
      quantity: data.quantity,
      amount_due_cents: price.totalCents,
      amount_paid_cents: price.dueNowCents,
      discount_cents: price.discountCents,
      promo_code: price.promoCode,
      is_deposit: price.isDeposit,
      attendees: data.attendees,
      notes: data.notes,
    };

    // Free, or free after a scholarship code: no Stripe call at all.
    if (!settings.requires_payment || price.isFree) {
      const created = await createFreeRegistration({
        settingsId: settings.id,
        eventId: settings.event_id,
        ticketTypeId: data.ticket_type_id,
        payload: { ...payload, amount_paid_cents: 0 },
        capacity: settings.capacity,
        waitlistEnabled: settings.waitlist_enabled,
      });
      if (!created.ok) {
        return {
          kind: "refused",
          reason: created.reason,
          message:
            created.reason === "full"
              ? "This event is full."
              : "There are not enough places left for everybody in your group.",
        };
      }
      return {
        kind: "registered",
        registrationId: created.registrationId,
        status: created.status,
        waitlistPosition: created.waitlistPosition,
      };
    }

    // Paid: check there is room BEFORE sending anybody to Stripe.
    const state = await capacityFor(settings.id, settings.capacity);
    const outcome = decideRegistration(state, data.quantity, settings.waitlist_enabled);
    if (outcome.kind === "refused") {
      return {
        kind: "refused",
        reason: outcome.reason,
        message:
          outcome.reason === "full"
            ? "This event is full."
            : "There are not enough places left for everybody in your group.",
      };
    }
    if (outcome.kind === "waitlisted") {
      // Nobody pays to sit on a waitlist. They are charged if and when a place
      // opens up and staff confirm them.
      const position = await nextPositionFor(settings.id);
      const { data: created, error } = await supabaseAdmin
        .from("event_registrations")
        .insert({
          settings_id: settings.id,
          event_id: settings.event_id,
          ticket_type_id: data.ticket_type_id,
          person_id: userId,
          contact_name: data.contact_name,
          contact_email: data.contact_email,
          contact_phone: data.contact_phone,
          quantity: data.quantity,
          status: "waitlisted",
          waitlist_position: position,
          amount_due_cents: price.totalCents,
          amount_paid_cents: 0,
          promo_code: price.promoCode,
          discount_cents: price.discountCents,
          registered_by: userId,
          notes: data.notes,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      return {
        kind: "registered",
        registrationId: created.id,
        status: "waitlisted",
        waitlistPosition: position,
      };
    }

    const cfg = await getStripeConfig();
    if (!cfg) {
      return {
        kind: "refused",
        reason: "no-stripe",
        message:
          "This event needs payment but online payments are not set up yet. Please contact the church office.",
      };
    }

    const { data: event } = await supabaseAdmin
      .from("events")
      .select("title")
      .eq("id", settings.event_id)
      .maybeSingle();

    // PAY-02. The seat is reserved FIRST, atomically, and only then is Stripe
    // called. The old order was the other way round despite a comment saying
    // otherwise: Stripe session, then hold insert. A failed insert left the
    // person holding a live checkout URL for a seat nobody was holding, and
    // paying it took their money with no place booked.
    //
    // claim_event_hold counts and inserts under a row lock on the settings row,
    // so two people clicking at once cannot both take the last seat.
    const holdId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);

    const { data: claim, error: claimError } = await supabaseAdmin.rpc("claim_event_hold", {
      _settings_id: settings.id,
      _event_id: settings.event_id,
      _quantity: data.quantity,
      _payload: JSON.parse(JSON.stringify(payload)),
      _amount_cents: price.dueNowCents,
      _expires_at: expiresAt.toISOString(),
      _ticket_type_id: ticketChoice.ticketId ?? undefined,
      // No session id yet, on purpose: Stripe has not been called. The hold is
      // stamped with it below, once there is one.
      _created_by: userId ?? undefined,
      _hold_id: holdId,
    });
    if (claimError) throw new Error(claimError.message);

    const claimed = Array.isArray(claim) ? claim[0] : claim;
    if (!claimed || claimed.outcome !== "held") {
      return {
        kind: "refused",
        reason: claimed?.outcome === "not-enough-room" ? "not-enough-room" : "full",
        message:
          claimed?.outcome === "not-enough-room"
            ? "There are not enough places left for everybody in your group."
            : "This event is full.",
      };
    }

    // From here the seat is held. Any failure must give it back rather than
    // leave a phantom reservation until it lapses.
    const releaseHold = async () => {
      await supabaseAdmin
        .from("event_registration_holds")
        .update({ released_at: new Date().toISOString() })
        .eq("id", holdId);
    };

    const base = origin();
    const checkout = await createRegistrationCheckout({
      secretKey: cfg.secretKey,
      amountCents: price.dueNowCents,
      eventTitle: event?.title ?? "Event registration",
      description: `${data.quantity} x ${ticket?.name ?? "place"}${
        price.isDeposit ? " (deposit)" : ""
      }`,
      successUrl: `${base}/events/${settings.event_id}?registered=1`,
      cancelUrl: `${base}/events/${settings.event_id}?cancelled=1`,
      customerEmail: data.contact_email ?? undefined,
      clientReferenceId: userId ?? undefined,
      holdId,
      settingsId: settings.id,
      eventId: settings.event_id,
      // The checkout dies when the hold does, so Stripe cannot take money for a
      // seat that went back on the shelf half an hour ago.
      expiresAt,
    });
    if ("error" in checkout) {
      await releaseHold();
      return { kind: "refused", reason: "stripe", message: checkout.error };
    }

    const { error: stampError } = await supabaseAdmin
      .from("event_registration_holds")
      .update({ stripe_checkout_session_id: checkout.sessionId })
      .eq("id", holdId);
    if (stampError) {
      await releaseHold();
      throw new Error(stampError.message);
    }

    return { kind: "checkout", url: checkout.url };
  });

// ---------------------------------------------------------------------------
// Member side
// ---------------------------------------------------------------------------
export const getMyRegistrations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: registrations } = await supabaseAdmin
      .from("event_registrations")
      .select(REGISTRATION_COLUMNS)
      .eq("person_id", context.userId)
      .order("created_at", { ascending: false });

    const eventIds = [...new Set((registrations ?? []).map((r) => r.event_id))];
    const { data: events } = eventIds.length
      ? await supabaseAdmin
          .from("events")
          .select("id, title, starts_at, location")
          .in("id", eventIds)
      : { data: [] };
    const settingsIds = [...new Set((registrations ?? []).map((r) => r.settings_id))];
    const { data: settings } = settingsIds.length
      ? await supabaseAdmin
          .from("event_registration_settings")
          .select("id, allow_self_cancel, cancellation_policy, confirmation_message")
          .in("id", settingsIds)
      : { data: [] };

    return {
      registrations: registrations ?? [],
      events: events ?? [],
      settings: settings ?? [],
    };
  });

export const cancelMyRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        reason: z.string().trim().max(500).nullable().default(null),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const { data: registration } = await supabaseAdmin
      .from("event_registrations")
      .select("id, person_id, status, settings_id, amount_paid_cents, refunded_cents")
      .eq("id", data.id)
      .maybeSingle();
    if (!registration) throw new Error("Not found");

    const { data: settings } = await supabaseAdmin
      .from("event_registration_settings")
      .select("allow_self_cancel")
      .eq("id", registration.settings_id)
      .maybeSingle();

    const decision = canSelfCancel(
      { person_id: registration.person_id, status: registration.status as "confirmed" },
      { allow_self_cancel: settings?.allow_self_cancel ?? false },
      context.userId,
    );
    if (!decision.ok) {
      if (decision.reason === "not-yours") throw new Error("Forbidden");
      if (decision.reason === "already-cancelled") return { ok: true as const, alreadyDone: true };
      throw new Error(
        "This event does not allow cancelling online. Please contact the church office.",
      );
    }

    const { error } = await supabaseAdmin
      .from("event_registrations")
      .update({
        status: "cancelled",
        cancellation_reason: data.reason,
        cancelled_by: context.userId,
      })
      .eq("id", data.id)
      .eq("person_id", context.userId);
    if (error) throw new Error(error.message);

    // Money is NOT refunded automatically. A church may have a policy, and
    // silently returning money is as wrong as silently keeping it.
    return {
      ok: true as const,
      alreadyDone: false,
      hadPaid: registration.amount_paid_cents > registration.refunded_cents,
    };
  });

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
export const getEventRegistrationAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ event_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: settings } = await supabaseAdmin
      .from("event_registration_settings")
      .select(SETTINGS_COLUMNS)
      .eq("event_id", data.event_id)
      .maybeSingle();
    if (!settings) return { enabled: false as const };

    const [{ data: tickets }, { data: promos }, { data: registrations }, taken] = await Promise.all(
      [
        supabaseAdmin
          .from("event_ticket_types")
          .select(TICKET_COLUMNS)
          .eq("settings_id", settings.id)
          .order("sort_order"),
        supabaseAdmin
          .from("event_promo_codes")
          .select("id, code, kind, value, max_uses, times_used, expires_at, is_active")
          .eq("settings_id", settings.id)
          .order("code"),
        supabaseAdmin
          .from("event_registrations")
          .select(REGISTRATION_COLUMNS)
          .eq("settings_id", settings.id)
          .order("created_at"),
        seatsTaken(settings.id),
      ],
    );

    const rows = registrations ?? [];
    const attendeeIds = rows.map((r) => r.id);
    const { data: attendees } = attendeeIds.length
      ? await supabaseAdmin
          .from("event_registration_attendees")
          .select("id, registration_id, name, person_id")
          .in("registration_id", attendeeIds)
      : { data: [] };

    return {
      enabled: true as const,
      settings,
      tickets: tickets ?? [],
      promos: promos ?? [],
      registrations: rows,
      attendees: attendees ?? [],
      totals: registrationTotals(
        rows.map((r) => ({
          status: r.status as "confirmed",
          quantity: r.quantity,
          amount_due_cents: r.amount_due_cents,
          amount_paid_cents: r.amount_paid_cents,
          refunded_cents: r.refunded_cents,
        })),
      ),
      seatsTaken: taken,
    };
  });

export const saveRegistrationSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        event_id: z.string().uuid(),
        is_open: z.boolean().default(true),
        opens_at: z.string().datetime({ offset: true }).nullable().default(null),
        closes_at: z.string().datetime({ offset: true }).nullable().default(null),
        capacity: z.number().int().min(1).max(100000).nullable().default(null),
        waitlist_enabled: z.boolean().default(true),
        audience: z.enum(["public", "members", "group"]).default("public"),
        audience_group_id: z.string().uuid().nullable().default(null),
        registration_mode: z.enum(["person", "household"]).default("person"),
        max_per_registration: z.number().int().min(1).max(50).default(10),
        form_id: z.string().uuid().nullable().default(null),
        requires_payment: z.boolean().default(false),
        confirmation_message: z.string().trim().max(2000).nullable().default(null),
        cancellation_policy: z.string().trim().max(2000).nullable().default(null),
        allow_self_cancel: z.boolean().default(true),
      })
      .refine((v) => v.audience !== "group" || v.audience_group_id, {
        message: "Choose which group may register",
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { error } = await supabaseAdmin
      .from("event_registration_settings")
      .upsert({ ...data, created_by: context.userId }, { onConflict: "event_id" });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const saveTicketType = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable().default(null),
        settings_id: z.string().uuid(),
        name: z.string().trim().min(1).max(120),
        description: z.string().trim().max(1000).nullable().default(null),
        price_cents: z.number().int().min(0).max(100_000_00),
        deposit_cents: z.number().int().min(0).max(100_000_00).nullable().default(null),
        capacity: z.number().int().min(1).max(100000).nullable().default(null),
        available_from: z.string().datetime({ offset: true }).nullable().default(null),
        available_until: z.string().datetime({ offset: true }).nullable().default(null),
        sort_order: z.number().int().min(0).max(999).default(0),
        is_active: z.boolean().default(true),
      })
      .refine((v) => v.deposit_cents == null || v.deposit_cents <= v.price_cents, {
        message: "A deposit cannot be more than the ticket price",
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { id, ...row } = data;
    if (id) {
      const { error } = await supabaseAdmin.from("event_ticket_types").update(row).eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: created, error } = await supabaseAdmin
      .from("event_ticket_types")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

export const savePromoCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable().default(null),
        settings_id: z.string().uuid(),
        code: z.string().trim().min(1).max(60),
        kind: z.enum(["percent", "amount", "scholarship"]),
        value: z.number().int().min(0).max(100_000_00).default(0),
        max_uses: z.number().int().min(1).max(100000).nullable().default(null),
        expires_at: z.string().datetime({ offset: true }).nullable().default(null),
        is_active: z.boolean().default(true),
      })
      .refine((v) => v.kind !== "percent" || v.value <= 100, {
        message: "A percentage discount cannot be more than 100",
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { id, ...row } = data;
    const normalized = { ...row, code: normalizePromoCode(row.code) };
    if (id) {
      const { error } = await supabaseAdmin
        .from("event_promo_codes")
        .update(normalized)
        .eq("id", id);
      if (error) throw new Error(error.message);
      return { id };
    }
    const { data: created, error } = await supabaseAdmin
      .from("event_promo_codes")
      .insert(normalized)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

/** Register somebody who telephoned the office. First-class, not an afterthought. */
export const registerManually = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        event_id: z.string().uuid(),
        ticket_type_id: z.string().uuid().nullable().default(null),
        contact_name: z.string().trim().min(1).max(200),
        contact_email: z.string().trim().email().max(320).nullable().default(null),
        contact_phone: z.string().trim().max(40).nullable().default(null),
        quantity: z.number().int().min(1).max(50).default(1),
        person_id: z.string().uuid().nullable().default(null),
        amount_paid_cents: z.number().int().min(0).max(100_000_00).default(0),
        status: z.enum(["confirmed", "waitlisted"]).default("confirmed"),
        notes: z.string().trim().max(2000).nullable().default(null),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: settings } = await supabaseAdmin
      .from("event_registration_settings")
      .select("id, capacity")
      .eq("event_id", data.event_id)
      .maybeSingle();
    if (!settings) throw new Error("This event does not take registrations yet.");

    const { data: ticket } = data.ticket_type_id
      ? await supabaseAdmin
          .from("event_ticket_types")
          .select("price_cents")
          .eq("id", data.ticket_type_id)
          .maybeSingle()
      : { data: null };
    const due = (ticket?.price_cents ?? 0) * data.quantity;

    const position = data.status === "waitlisted" ? await nextPositionFor(settings.id) : null;
    const { data: created, error } = await supabaseAdmin
      .from("event_registrations")
      .insert({
        settings_id: settings.id,
        event_id: data.event_id,
        ticket_type_id: data.ticket_type_id,
        person_id: data.person_id,
        contact_name: data.contact_name,
        contact_email: data.contact_email,
        contact_phone: data.contact_phone,
        quantity: data.quantity,
        status: data.status,
        waitlist_position: position,
        amount_due_cents: due,
        amount_paid_cents: data.amount_paid_cents,
        registered_by: context.userId,
        notes: data.notes,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: created.id as string };
  });

/**
 * Cancel and, optionally, refund.
 *
 * The refund amount is decided by `decideRefund`, and the Stripe call carries
 * an idempotency key derived from the registration and the amount — so a church
 * clicking Refund twice returns the money once.
 */
export const cancelRegistrationAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        reason: z.string().trim().max(500).nullable().default(null),
        refund: z.boolean().default(false),
        refund_cents: z.number().int().min(0).max(100_000_00).nullable().default(null),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: registration } = await supabaseAdmin
      .from("event_registrations")
      .select("id, amount_paid_cents, refunded_cents, stripe_payment_intent_id, status")
      .eq("id", data.id)
      .maybeSingle();
    if (!registration) throw new Error("Not found");

    let refunded = 0;
    let refundError: string | null = null;

    if (data.refund) {
      const decision = decideRefund({
        amountPaidCents: registration.amount_paid_cents,
        alreadyRefundedCents: registration.refunded_cents,
        requestedCents: data.refund_cents ?? undefined,
      });
      if (!decision.ok) {
        refundError =
          decision.reason === "already-refunded"
            ? "This registration has already been refunded in full."
            : decision.reason === "nothing-paid"
              ? "Nothing was paid, so there is nothing to refund."
              : "That is more than is left to refund.";
      } else if (!registration.stripe_payment_intent_id) {
        refundError =
          "This was not paid through Stripe, so the refund has to be made the same way it was taken. The cancellation is still recorded.";
      } else {
        const cfg = await getStripeConfig();
        if (!cfg) {
          refundError = "Stripe is not configured, so the refund could not be sent.";
        } else {
          const result = await createRefund({
            secretKey: cfg.secretKey,
            paymentIntentId: registration.stripe_payment_intent_id,
            amountCents: decision.refundCents,
            // Same registration + same amount = same refund, however many times
            // the button is pressed.
            idempotencyKey: `refund:${registration.id}:${decision.totalRefundedCents}`,
            reason: data.reason ?? undefined,
          });
          if ("error" in result) refundError = result.error;
          else {
            refunded = result.amountCents;
            await supabaseAdmin
              .from("event_registrations")
              .update({
                refunded_cents: decision.totalRefundedCents,
                refunded_at: new Date().toISOString(),
              })
              .eq("id", registration.id);
          }
        }
      }
    }

    const { error } = await supabaseAdmin
      .from("event_registrations")
      .update({
        status: "cancelled",
        cancellation_reason: data.reason,
        cancelled_by: context.userId,
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);

    return { ok: true as const, refundedCents: refunded, refundError };
  });

/** Record a payment taken outside Stripe (a cheque, cash, the balance on a camp). */
export const recordRegistrationPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({ id: z.string().uuid(), amount_cents: z.number().int().min(1).max(100_000_00) })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    const { data: registration } = await supabaseAdmin
      .from("event_registrations")
      .select("amount_paid_cents")
      .eq("id", data.id)
      .maybeSingle();
    if (!registration) throw new Error("Not found");
    const { error } = await supabaseAdmin
      .from("event_registrations")
      .update({ amount_paid_cents: registration.amount_paid_cents + data.amount_cents })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Check somebody in at the door, by the QR token or by hand. */
export const checkInRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        token: z.string().trim().min(8).max(120).nullable().default(null),
        id: z.string().uuid().nullable().default(null),
      })
      .refine((v) => v.token || v.id, { message: "A token or a registration is required" })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertStaff(context.userId);
    let q = supabaseAdmin
      .from("event_registrations")
      .select("id, contact_name, quantity, status, checked_in_at, event_id");
    q = data.token ? q.eq("checkin_token", data.token) : q.eq("id", data.id!);
    const { data: registration } = await q.maybeSingle();
    if (!registration) return { ok: false as const, reason: "not-found" as const };
    if (registration.status === "cancelled") {
      return { ok: false as const, reason: "cancelled" as const, registration };
    }
    if (registration.checked_in_at) {
      return { ok: true as const, alreadyIn: true, registration };
    }
    await supabaseAdmin
      .from("event_registrations")
      .update({ checked_in_at: new Date().toISOString(), checked_in_by: context.userId })
      .eq("id", registration.id);
    return { ok: true as const, alreadyIn: false, registration };
  });
