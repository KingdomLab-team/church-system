// Event registration: the server-side machinery shared by the server functions,
// the Stripe webhook and the scheduler.
//
// This file is where a paid registration actually comes into existence, and
// that happens in exactly ONE function (`confirmHoldIntoRegistration`), called
// only from the webhook. Nothing else may create a paid registration. The
// single entry point is what makes "never create a registration until payment
// succeeds" a property of the code rather than a promise in a comment.

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  capacityState,
  decideRegistration,
  nextWaitlistPosition,
  promoteFromWaitlist,
  sortWaitlist,
  type RegistrationStatus,
} from "@/lib/registrations";
import type { JobData } from "@/lib/scheduler";

export interface HoldPayload {
  contact_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  person_id: string | null;
  household_id: string | null;
  quantity: number;
  amount_due_cents: number;
  amount_paid_cents: number;
  discount_cents: number;
  promo_code: string | null;
  is_deposit: boolean;
  attendees: { name: string; person_id: string | null; ticket_type_id: string | null }[];
  notes: string | null;
}

/** Seats taken (confirmed + live holds) for one event's registration settings. */
export async function seatsTaken(settingsId: string): Promise<number> {
  const { data } = await supabaseAdmin.rpc("event_seats_taken", { _settings_id: settingsId });
  return typeof data === "number" ? data : 0;
}

/** Current capacity picture, ready for `decideRegistration`. */
export async function capacityFor(settingsId: string, capacity: number | null) {
  const taken = await seatsTaken(settingsId);
  // `event_seats_taken` already sums confirmed + held, so it all goes in one
  // side of the split; the shape is kept for the pure function's benefit.
  return capacityState({ capacity, confirmed: taken, held: 0 });
}

/**
 * Turn a paid hold into a real registration.
 *
 * THE one place a paid registration is created. Idempotent three times over:
 *   1. it returns early if a registration for this Stripe session already
 *      exists (the webhook is retried more often than people expect);
 *   2. the unique index on `stripe_checkout_session_id` refuses a duplicate
 *      even if two retries race past the check above;
 *   3. the hold is deleted afterwards, so a third delivery finds nothing to do.
 */
export async function confirmHoldIntoRegistration(input: {
  stripeSessionId: string;
  paymentIntentId: string | null;
  amountPaidCents: number;
  /**
   * The hold id from the Stripe session metadata. PAY-02: the hold is created
   * before the session exists, so there is a window where it carries no session
   * id. If stamping it failed, the only link back is this.
   */
  holdId?: string | null;
}): Promise<{ status: "created" | "already-recorded" | "no-hold"; registrationId?: string }> {
  const { data: existing } = await supabaseAdmin
    .from("event_registrations")
    .select("id")
    .eq("stripe_checkout_session_id", input.stripeSessionId)
    .maybeSingle();
  if (existing) return { status: "already-recorded", registrationId: existing.id };

  const HOLD_COLUMNS =
    "id, settings_id, event_id, ticket_type_id, quantity, payload, amount_cents, created_by";

  let { data: hold } = await supabaseAdmin
    .from("event_registration_holds")
    .select(HOLD_COLUMNS)
    .eq("stripe_checkout_session_id", input.stripeSessionId)
    .maybeSingle();

  // Fall back to the id Stripe echoed in metadata. A hold is created before the
  // session exists, so one that never got stamped is still findable this way
  // rather than becoming money taken with no place booked (PAY-02).
  if (!hold && input.holdId) {
    const { data: byId } = await supabaseAdmin
      .from("event_registration_holds")
      .select(HOLD_COLUMNS)
      .eq("id", input.holdId)
      .maybeSingle();
    hold = byId;
  }

  if (!hold) return { status: "no-hold" };

  const payload = (hold.payload ?? {}) as unknown as HoldPayload;

  // An expired hold is still honoured: they paid. Capacity being exceeded is a
  // problem for the church to sort out with one family, and is far better than
  // taking somebody's money and not registering them.
  const { data: created, error } = await supabaseAdmin
    .from("event_registrations")
    .insert({
      settings_id: hold.settings_id,
      event_id: hold.event_id,
      ticket_type_id: hold.ticket_type_id,
      person_id: payload.person_id ?? null,
      household_id: payload.household_id ?? null,
      contact_name: payload.contact_name ?? "Registration",
      contact_email: payload.contact_email ?? null,
      contact_phone: payload.contact_phone ?? null,
      quantity: hold.quantity,
      status: "confirmed" satisfies RegistrationStatus,
      amount_due_cents: payload.amount_due_cents ?? hold.amount_cents,
      amount_paid_cents: input.amountPaidCents,
      promo_code: payload.promo_code ?? null,
      discount_cents: payload.discount_cents ?? 0,
      is_deposit: payload.is_deposit ?? false,
      stripe_checkout_session_id: input.stripeSessionId,
      stripe_payment_intent_id: input.paymentIntentId,
      registered_by: hold.created_by,
      notes: payload.notes ?? null,
    })
    .select("id")
    .single();

  if (error) {
    // A unique violation means a racing retry won. That is a success, not a
    // failure: the registration exists exactly once, which is the point.
    if (error.code === "23505") {
      const { data: raced } = await supabaseAdmin
        .from("event_registrations")
        .select("id")
        .eq("stripe_checkout_session_id", input.stripeSessionId)
        .maybeSingle();
      await supabaseAdmin.from("event_registration_holds").delete().eq("id", hold.id);
      return { status: "already-recorded", registrationId: raced?.id };
    }
    throw new Error(error.message);
  }

  const attendees = Array.isArray(payload.attendees) ? payload.attendees : [];
  if (attendees.length > 0) {
    await supabaseAdmin.from("event_registration_attendees").insert(
      attendees.slice(0, 50).map((a) => ({
        registration_id: created.id,
        name: a.name,
        person_id: a.person_id ?? null,
        ticket_type_id: a.ticket_type_id ?? hold.ticket_type_id,
      })),
    );
  }

  if (payload.promo_code) {
    await bumpPromoUse(hold.settings_id, payload.promo_code);
  }

  // The seat is now held by a real registration, so the hold has done its job.
  await supabaseAdmin.from("event_registration_holds").delete().eq("id", hold.id);

  return { status: "created", registrationId: created.id };
}

/** Count a promo code's use. Best-effort: a miscount must never fail a payment. */
export async function bumpPromoUse(settingsId: string, code: string): Promise<void> {
  const { data } = await supabaseAdmin
    .from("event_promo_codes")
    .select("id, times_used")
    .eq("settings_id", settingsId)
    .eq("code", code)
    .maybeSingle();
  if (!data) return;
  await supabaseAdmin
    .from("event_promo_codes")
    .update({ times_used: (data.times_used ?? 0) + 1 })
    .eq("id", data.id);
}

/** Sweep holds whose checkout was abandoned, so their seats go back. */
export async function expireStaleHolds(): Promise<number> {
  // PAY-02. This used to DELETE the row, and the hold carries the ONLY copy of
  // the registration payload (Stripe metadata caps at 500 characters and cannot
  // hold it). A payment landing after the sweep found nothing to build a
  // registration from: money taken, no place booked, no record of what was
  // asked for.
  //
  // Releasing gives the seat back immediately and keeps the payload, so a late
  // payment can still be honoured. purge_released_event_holds() throws the row
  // away after a fortnight, well past any bank transfer or dispute.
  const { data, error } = await supabaseAdmin.rpc("release_stale_event_holds");
  if (error) throw new Error(error.message);
  return typeof data === "number" ? data : 0;
}

/**
 * Promote whoever the freed seats reach, strictly in order and without
 * splitting a family. Runs for every event with a waitlist, from the scheduler.
 */
export async function promoteWaitlists(): Promise<JobData> {
  const expired = await expireStaleHolds();

  const { data: settingsRows } = await supabaseAdmin
    .from("event_registration_settings")
    .select("id, event_id, capacity, waitlist_enabled, is_open")
    .eq("waitlist_enabled", true)
    .not("capacity", "is", null);

  let promoted = 0;
  let notified = 0;

  for (const settings of settingsRows ?? []) {
    const state = await capacityFor(settings.id, settings.capacity);
    if (state.unlimited || state.remaining <= 0) continue;

    const { data: waiting } = await supabaseAdmin
      .from("event_registrations")
      .select("id, quantity, waitlist_position, created_at, person_id, contact_email, contact_name")
      .eq("settings_id", settings.id)
      .eq("status", "waitlisted");
    if (!waiting || waiting.length === 0) continue;

    const { promote } = promoteFromWaitlist(waiting, state.remaining);
    for (const entry of promote) {
      const { error } = await supabaseAdmin
        .from("event_registrations")
        .update({ status: "confirmed" })
        .eq("id", entry.id)
        .eq("status", "waitlisted"); // never promote a row somebody just cancelled
      if (error) continue;
      promoted += 1;
      const row = waiting.find((w) => w.id === entry.id);
      if (row?.person_id) {
        notified += await notifyPromotion(row.person_id, settings.event_id);
      }
    }

    // Renumber whoever is left, so the waitlist reads 1..n.
    const { data: remaining } = await supabaseAdmin
      .from("event_registrations")
      .select("id, quantity, waitlist_position, created_at")
      .eq("settings_id", settings.id)
      .eq("status", "waitlisted");
    let position = 1;
    for (const entry of sortWaitlist(remaining ?? [])) {
      await supabaseAdmin
        .from("event_registrations")
        .update({ waitlist_position: position })
        .eq("id", entry.id);
      position += 1;
    }
  }

  return { expired_holds: expired, promoted, notified };
}

async function notifyPromotion(personId: string, eventId: string): Promise<number> {
  const { data: event } = await supabaseAdmin
    .from("events")
    .select("title")
    .eq("id", eventId)
    .maybeSingle();
  const { sendPushToUsers } = await import("./push.server");
  const result = await sendPushToUsers({
    userIds: [personId],
    category: "announcements",
    title: "A place has opened up",
    body: `You are off the waitlist for ${event?.title ?? "an event"}. Tap to see the details.`,
    url: "/app/events",
    tag: `waitlist-${eventId}`,
  });
  return result.sent > 0 ? 1 : 0;
}

/** The next waitlist position for an event, so two people joining do not collide. */
export async function nextPositionFor(settingsId: string): Promise<number> {
  const { data } = await supabaseAdmin
    .from("event_registrations")
    .select("waitlist_position")
    .eq("settings_id", settingsId)
    .eq("status", "waitlisted");
  return nextWaitlistPosition(data ?? []);
}

/** Free registrations are created directly — no Stripe, no hold, no webhook. */
export async function createFreeRegistration(input: {
  settingsId: string;
  eventId: string;
  ticketTypeId: string | null;
  payload: HoldPayload;
  capacity: number | null;
  waitlistEnabled: boolean;
}): Promise<
  | {
      ok: true;
      registrationId: string;
      status: RegistrationStatus;
      waitlistPosition: number | null;
    }
  | { ok: false; reason: "full" | "not-enough-room" }
> {
  // PAY-02. Capacity used to be read here and weighed in application code
  // before the insert below, so two people registering at once both saw the
  // last seat free and both took it. claim_free_registration_seat counts under
  // a row lock on the settings row and hands back the decision.
  const { data: claim, error: claimError } = await supabaseAdmin.rpc(
    "claim_free_registration_seat",
    {
      _settings_id: input.settingsId,
      _quantity: input.payload.quantity,
      _waitlist_enabled: input.waitlistEnabled,
    },
  );
  if (claimError) throw new Error(claimError.message);

  const claimed = Array.isArray(claim) ? claim[0] : claim;
  const outcomeName = claimed?.outcome ?? "full";
  if (
    outcomeName === "full" ||
    outcomeName === "not-enough-room" ||
    outcomeName === "no-settings"
  ) {
    return { ok: false, reason: outcomeName === "not-enough-room" ? "not-enough-room" : "full" };
  }

  const waitlisted = outcomeName === "waitlisted";
  const position = waitlisted ? (claimed?.waitlist_position ?? 1) : null;

  const { data, error } = await supabaseAdmin
    .from("event_registrations")
    .insert({
      settings_id: input.settingsId,
      event_id: input.eventId,
      ticket_type_id: input.ticketTypeId,
      person_id: input.payload.person_id,
      household_id: input.payload.household_id,
      contact_name: input.payload.contact_name,
      contact_email: input.payload.contact_email,
      contact_phone: input.payload.contact_phone,
      quantity: input.payload.quantity,
      status: waitlisted ? "waitlisted" : "confirmed",
      waitlist_position: position,
      amount_due_cents: input.payload.amount_due_cents,
      amount_paid_cents: 0,
      promo_code: input.payload.promo_code,
      discount_cents: input.payload.discount_cents,
      registered_by: input.payload.person_id,
      notes: input.payload.notes,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  const attendees = input.payload.attendees ?? [];
  if (attendees.length > 0) {
    await supabaseAdmin.from("event_registration_attendees").insert(
      attendees.slice(0, 50).map((a) => ({
        registration_id: data.id,
        name: a.name,
        person_id: a.person_id ?? null,
        ticket_type_id: a.ticket_type_id ?? input.ticketTypeId,
      })),
    );
  }
  if (input.payload.promo_code) await bumpPromoUse(input.settingsId, input.payload.promo_code);

  return {
    ok: true,
    registrationId: data.id,
    status: waitlisted ? "waitlisted" : "confirmed",
    waitlistPosition: position,
  };
}
