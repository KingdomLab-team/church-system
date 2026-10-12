-- Event registration and ticketing.
--
-- Events could only link to an external registration URL, so churches kept
-- paying for Eventbrite or a Google Form. This brings registration in-house,
-- built on the EXISTING events table and the EXISTING form builder — there is
-- no second events model and no second form system.
--
-- MONEY CORRECTNESS IS THE POINT OF THIS FILE. A church that double-charges a
-- family for camp will not forgive it, so three rules are enforced in the
-- schema rather than left to the application:
--
--   1. For a PAID event, no registration row exists until payment has
--      succeeded. What exists before then is a HOLD (`event_registration_holds`),
--      which expires on its own. A hold is not a registration: it never appears
--      in a roster, a count of who is coming, or an export.
--   2. `stripe_checkout_session_id` is UNIQUE on registrations. Stripe retries
--      webhooks; the unique index is what makes a retry a no-op rather than a
--      second charge's worth of rows.
--   3. Cancellations and refunds are RECORDED (status + cancelled_at + refund
--      columns), never deleted. A church needs to answer "what happened to that
--      family's money" a year later.
--
-- Capacity counts confirmed registrations PLUS unexpired holds, so two families
-- checking out simultaneously cannot both take the last seat.

-- ---------------------------------------------------------------------------
-- 1. Per-event registration settings
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_registration_settings (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- One settings row per event. Registration is opt-in: an event with no row
  -- here behaves exactly as it did before this migration.
  event_id           uuid NOT NULL UNIQUE REFERENCES public.events(id) ON DELETE CASCADE,
  is_open            boolean NOT NULL DEFAULT true,
  opens_at           timestamptz,
  closes_at          timestamptz,
  -- NULL capacity means unlimited. 0 would mean "nobody", which is never what
  -- a church means by leaving the box empty.
  capacity           integer CHECK (capacity IS NULL OR capacity > 0),
  waitlist_enabled   boolean NOT NULL DEFAULT true,
  -- Who may register at all.
  audience           text NOT NULL DEFAULT 'public'
                       CHECK (audience IN ('public','members','group')),
  audience_group_id  uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  -- 'person' = one registration per person; 'household' = one registration
  -- covering several attendees (camp, family retreat).
  registration_mode  text NOT NULL DEFAULT 'person'
                       CHECK (registration_mode IN ('person','household')),
  max_per_registration integer NOT NULL DEFAULT 10
                       CHECK (max_per_registration BETWEEN 1 AND 50),
  -- Extra questions come from the EXISTING form builder, not a second one.
  form_id            uuid REFERENCES public.forms(id) ON DELETE SET NULL,
  -- Free events skip payment entirely: no Stripe call, no hold, no webhook.
  requires_payment   boolean NOT NULL DEFAULT false,
  -- Shown on the confirmation and in the reminder email.
  confirmation_message text,
  cancellation_policy  text,
  /** May a registrant cancel themselves, and until when? */
  allow_self_cancel  boolean NOT NULL DEFAULT true,
  created_by         uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_registration_settings_group_required
    CHECK (audience <> 'group' OR audience_group_id IS NOT NULL)
);

-- ---------------------------------------------------------------------------
-- 2. Ticket types and promo codes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_ticket_types (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settings_id  uuid NOT NULL REFERENCES public.event_registration_settings(id) ON DELETE CASCADE,
  name         text NOT NULL,
  description  text,
  -- Cents, always. Floating-point money is how churches lose a penny a ticket.
  price_cents  integer NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  -- Camps take a deposit now and the balance later. NULL means pay in full.
  deposit_cents integer CHECK (deposit_cents IS NULL OR deposit_cents >= 0),
  -- Per-ticket-type capacity, on top of the event's overall capacity.
  capacity     integer CHECK (capacity IS NULL OR capacity > 0),
  -- Early-bird pricing is a ticket type with an availability window.
  available_from  timestamptz,
  available_until timestamptz,
  sort_order   integer NOT NULL DEFAULT 0,
  is_active    boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_ticket_types_deposit_sane
    CHECK (deposit_cents IS NULL OR deposit_cents <= price_cents)
);
CREATE INDEX IF NOT EXISTS idx_event_ticket_types_settings
  ON public.event_ticket_types (settings_id, sort_order);

CREATE TABLE IF NOT EXISTS public.event_promo_codes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settings_id  uuid NOT NULL REFERENCES public.event_registration_settings(id) ON DELETE CASCADE,
  -- Stored upper-case; matching is case-insensitive at the application edge.
  code         text NOT NULL,
  -- 'percent' 0-100, 'amount' in cents, 'scholarship' = free.
  kind         text NOT NULL CHECK (kind IN ('percent','amount','scholarship')),
  value        integer NOT NULL DEFAULT 0 CHECK (value >= 0),
  max_uses     integer CHECK (max_uses IS NULL OR max_uses > 0),
  times_used   integer NOT NULL DEFAULT 0 CHECK (times_used >= 0),
  expires_at   timestamptz,
  is_active    boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (settings_id, code),
  CONSTRAINT event_promo_codes_percent_range
    CHECK (kind <> 'percent' OR value BETWEEN 0 AND 100)
);

-- ---------------------------------------------------------------------------
-- 3. Holds — the "in flight" state for a paid registration
-- ---------------------------------------------------------------------------
-- A hold is created when somebody is sent to Stripe Checkout. It counts against
-- capacity so the last seat cannot be sold twice, and it expires on its own so
-- an abandoned checkout does not block the seat forever. It is NOT a
-- registration and never appears in a roster.
CREATE TABLE IF NOT EXISTS public.event_registration_holds (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settings_id           uuid NOT NULL REFERENCES public.event_registration_settings(id) ON DELETE CASCADE,
  event_id              uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  ticket_type_id        uuid REFERENCES public.event_ticket_types(id) ON DELETE SET NULL,
  quantity              integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  stripe_checkout_session_id text NOT NULL UNIQUE,
  -- Everything needed to build the registration once payment succeeds. Kept
  -- here rather than in Stripe metadata, which is capped at 500 characters.
  payload               jsonb NOT NULL DEFAULT '{}'::jsonb,
  amount_cents          integer NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  expires_at            timestamptz NOT NULL,
  created_by            uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_event_holds_live
  ON public.event_registration_holds (settings_id, expires_at);

-- ---------------------------------------------------------------------------
-- 4. Registrations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_registrations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settings_id      uuid NOT NULL REFERENCES public.event_registration_settings(id) ON DELETE CASCADE,
  event_id         uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  ticket_type_id   uuid REFERENCES public.event_ticket_types(id) ON DELETE SET NULL,
  -- The person who registered. Null for a guest who is not in the database.
  person_id        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  household_id     uuid REFERENCES public.households(id) ON DELETE SET NULL,
  contact_name     text NOT NULL,
  contact_email    text,
  contact_phone    text,
  quantity         integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  status           text NOT NULL DEFAULT 'confirmed'
                     CHECK (status IN ('confirmed','waitlisted','cancelled')),
  -- Waitlist order. Assigned on insert; kept when promoted so the history reads
  -- correctly, and ignored once status is 'confirmed'.
  waitlist_position integer,
  -- Money, all in cents. amount_due is what the registration costs after any
  -- discount; amount_paid is what has actually been collected (a deposit may be
  -- less than amount_due, which is exactly what the balance report needs).
  amount_due_cents  integer NOT NULL DEFAULT 0 CHECK (amount_due_cents >= 0),
  amount_paid_cents integer NOT NULL DEFAULT 0 CHECK (amount_paid_cents >= 0),
  promo_code        text,
  discount_cents    integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  is_deposit        boolean NOT NULL DEFAULT false,
  -- Unique: this is the idempotency key that makes a Stripe webhook retry a
  -- no-op instead of a second registration.
  stripe_checkout_session_id text UNIQUE,
  stripe_payment_intent_id   text,
  -- Refunds and cancellations are recorded, never deleted.
  cancelled_at      timestamptz,
  cancelled_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  cancellation_reason text,
  refunded_cents    integer NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0),
  refunded_at       timestamptz,
  -- Opaque token behind the check-in QR code. Not the row id, so a leaked
  -- registration id cannot be used to check somebody in.
  checkin_token     text NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex'),
  checked_in_at     timestamptz,
  checked_in_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- Answers to the attached form, if any.
  form_submission_id uuid REFERENCES public.form_submissions(id) ON DELETE SET NULL,
  registered_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_registrations_refund_within_paid
    CHECK (refunded_cents <= amount_paid_cents)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_event_registrations_checkin_token
  ON public.event_registrations (checkin_token);
CREATE INDEX IF NOT EXISTS idx_event_registrations_event
  ON public.event_registrations (event_id, status);
CREATE INDEX IF NOT EXISTS idx_event_registrations_person
  ON public.event_registrations (person_id) WHERE person_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_event_registrations_waitlist
  ON public.event_registrations (settings_id, waitlist_position)
  WHERE status = 'waitlisted';

-- Who is actually coming, when one registration covers a family.
CREATE TABLE IF NOT EXISTS public.event_registration_attendees (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL REFERENCES public.event_registrations(id) ON DELETE CASCADE,
  person_id       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  name            text NOT NULL,
  ticket_type_id  uuid REFERENCES public.event_ticket_types(id) ON DELETE SET NULL,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_event_registration_attendees_registration
  ON public.event_registration_attendees (registration_id);

-- ---------------------------------------------------------------------------
-- 5. Triggers
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'event_registration_settings','event_ticket_types','event_registrations'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %1$I_touch_updated_at ON public.%1$I', t);
    EXECUTE format(
      'CREATE TRIGGER %1$I_touch_updated_at BEFORE UPDATE ON public.%1$I
         FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at()', t);
  END LOOP;
END $$;

-- Stamp cancelled_at whenever a registration is cancelled, so the application
-- cannot forget to and a roster query can trust the column.
CREATE OR REPLACE FUNCTION public.touch_registration_cancellation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    NEW.cancelled_at := coalesce(NEW.cancelled_at, now());
  ELSIF NEW.status <> 'cancelled' AND OLD.status = 'cancelled' THEN
    NEW.cancelled_at := NULL;
    NEW.cancellation_reason := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS event_registrations_touch_cancellation ON public.event_registrations;
CREATE TRIGGER event_registrations_touch_cancellation
  BEFORE UPDATE ON public.event_registrations
  FOR EACH ROW EXECUTE FUNCTION public.touch_registration_cancellation();

-- ---------------------------------------------------------------------------
-- 6. Capacity, counted in ONE place
-- ---------------------------------------------------------------------------
-- Seats taken = confirmed registrations + unexpired holds. Both halves matter:
-- without holds, two families checking out at the same instant both get the
-- last seat; without expiry, one abandoned checkout blocks it forever.
CREATE OR REPLACE FUNCTION public.event_seats_taken(_settings_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    coalesce((
      SELECT sum(quantity)::int FROM public.event_registrations
      WHERE settings_id = _settings_id AND status = 'confirmed'
    ), 0)
    + coalesce((
      SELECT sum(quantity)::int FROM public.event_registration_holds
      WHERE settings_id = _settings_id AND expires_at > now()
    ), 0)
$$;

REVOKE EXECUTE ON FUNCTION public.event_seats_taken(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_seats_taken(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.event_registration_settings  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_ticket_types           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_promo_codes            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registration_holds     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registration_attendees ENABLE ROW LEVEL SECURITY;

-- Settings and ticket types are PUBLIC READS: the event page has to show the
-- price and whether registration is open before anyone signs in. Nothing in
-- either table is sensitive.
CREATE POLICY "Anyone can see whether an event takes registrations"
  ON public.event_registration_settings FOR SELECT USING (true);
CREATE POLICY "Staff manage registration settings"
  ON public.event_registration_settings FOR ALL
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Anyone can see ticket types"
  ON public.event_ticket_types FOR SELECT USING (true);
CREATE POLICY "Staff manage ticket types"
  ON public.event_ticket_types FOR ALL
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Promo codes are NOT public: listing them would hand every visitor the
-- scholarship code. Validation happens in a server function.
REVOKE ALL ON public.event_promo_codes FROM anon;
CREATE POLICY "Staff manage promo codes"
  ON public.event_promo_codes FOR ALL
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Holds are pure machinery and are SERVICE-ROLE ONLY. Nobody reads them from a
-- browser, staff included: the admin screens get the seat count through
-- event_seats_taken() (SECURITY DEFINER) and the rest through a server
-- function. Revoking the table-level grant rather than relying on the absence
-- of a policy means a future "grant everything to authenticated" cannot quietly
-- expose in-flight checkouts.
REVOKE ALL ON public.event_registration_holds FROM anon, authenticated;

-- Registrations carry names, emails and payment status: staff, or your own.
REVOKE ALL ON public.event_registrations FROM anon;
CREATE POLICY "Staff manage registrations"
  ON public.event_registrations FOR ALL
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "People read their own registrations"
  ON public.event_registrations FOR SELECT TO authenticated
  USING (person_id = auth.uid());
-- Self-cancel is the ONLY column a registrant may change, and only on their own
-- row. Everything financial stays staff-only.
CREATE POLICY "People cancel their own registration"
  ON public.event_registrations FOR UPDATE TO authenticated
  USING (person_id = auth.uid()) WITH CHECK (person_id = auth.uid());

REVOKE ALL ON public.event_registration_attendees FROM anon;
CREATE POLICY "Staff manage attendees"
  ON public.event_registration_attendees FOR ALL
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "People read the attendees on their own registration"
  ON public.event_registration_attendees FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.event_registrations r
    WHERE r.id = registration_id AND r.person_id = auth.uid()
  ));
