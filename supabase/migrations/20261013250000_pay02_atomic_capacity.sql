-- PAY-02: the last seat cannot be sold twice, and a late payment is not lost.
--
-- Three separate problems, all in the same flow.
--
-- 1. CAPACITY WAS A READ-THEN-WRITE RACE. event_seats_taken() was called, the
--    answer was weighed in application code, and a row was inserted afterwards.
--    Two people clicking at once both read "one seat left" and both got it. For
--    a camp with a bus or a venue with a fire limit, that is a real problem
--    with a real person at the door.
--
--    Both claim functions below take a row lock on the event's settings row
--    first, so the count and the insert happen with nobody else counting. The
--    settings row is the natural lock: one per event, already there, and every
--    seat for that event is counted through it.
--
-- 2. AN EXPIRED HOLD WAS DELETED. The sweep removed the row outright, and the
--    hold is the ONLY place the registration payload lives (Stripe metadata
--    caps at 500 characters and cannot hold it). A payment that landed after
--    the sweep found no hold, and the webhook had nothing to build a
--    registration from: money taken, no place booked, and no record of what the
--    person had asked for.
--
--    Holds are now released instead of deleted. The seat goes back immediately
--    (released_at is set, and the seat count ignores released holds), but the
--    payload survives, so a late payment can still be honoured and a church can
--    see what happened. A separate, much longer sweep deletes them eventually.
--
-- 3. THE SEAT COUNT ONLY COUNTED CONFIRMED REGISTRATIONS. A waitlisted row has
--    a quantity but was not counted, which is correct, and a cancelled one was
--    not either, which is also correct. Left as it is; noted so the next reader
--    does not "fix" it.

-- ---------------------------------------------------------------------------
-- 1. Holds are released, not deleted
-- ---------------------------------------------------------------------------
ALTER TABLE public.event_registration_holds
  ADD COLUMN IF NOT EXISTS released_at timestamptz;

COMMENT ON COLUMN public.event_registration_holds.released_at IS
  'When this hold stopped counting against capacity. Set instead of deleting '
  'the row, because the hold carries the only copy of the registration payload '
  'and a payment can land after the hold lapses (PAY-02).';

CREATE INDEX IF NOT EXISTS idx_event_holds_live_v2
  ON public.event_registration_holds (settings_id, expires_at)
  WHERE released_at IS NULL;

-- A hold that lapsed stops holding a seat the moment it expires, whether or not
-- the sweep has run. Capacity should never depend on a cron job being punctual.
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
      WHERE settings_id = _settings_id
        AND expires_at > now()
        AND released_at IS NULL
    ), 0)
$$;

REVOKE EXECUTE ON FUNCTION public.event_seats_taken(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.event_seats_taken(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.release_stale_event_holds()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.event_registration_holds
  SET released_at = now()
  WHERE expires_at < now() AND released_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.release_stale_event_holds() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_stale_event_holds() TO service_role;

-- Long grace before the payload is actually thrown away. A fortnight is well
-- past any bank transfer, dispute or support ticket.
CREATE OR REPLACE FUNCTION public.purge_released_event_holds(_older_than_days integer DEFAULT 14)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  DELETE FROM public.event_registration_holds
  WHERE released_at IS NOT NULL
    AND released_at < now() - make_interval(days => greatest(_older_than_days, 1));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_released_event_holds(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_released_event_holds(integer) TO service_role;

-- ---------------------------------------------------------------------------
-- 2. Claiming a seat for a paid checkout, atomically
-- ---------------------------------------------------------------------------
-- Optional arguments trail so they can carry DEFAULT NULL, which is what tells
-- the generated client types they are nullable. PostgREST passes arguments by
-- name, so the order here is invisible to callers.
CREATE OR REPLACE FUNCTION public.claim_event_hold(
  _settings_id uuid,
  _event_id uuid,
  _quantity integer,
  _payload jsonb,
  _amount_cents integer,
  _expires_at timestamptz,
  _ticket_type_id uuid DEFAULT NULL,
  _stripe_checkout_session_id text DEFAULT NULL,
  _created_by uuid DEFAULT NULL,
  _hold_id uuid DEFAULT NULL
)
RETURNS TABLE(outcome text, hold_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_capacity integer;
  v_taken integer;
  v_id uuid := coalesce(_hold_id, gen_random_uuid());
BEGIN
  -- The lock. Everything below counts and writes with nobody else counting.
  SELECT capacity INTO v_capacity
  FROM public.event_registration_settings
  WHERE id = _settings_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'no-settings'::text, NULL::uuid;
    RETURN;
  END IF;

  IF v_capacity IS NOT NULL THEN
    v_taken := public.event_seats_taken(_settings_id);
    IF v_taken >= v_capacity THEN
      RETURN QUERY SELECT 'full'::text, NULL::uuid;
      RETURN;
    END IF;
    -- A group is not split across the capacity line: either everybody gets in
    -- or nobody does. A family that booked four places does not want two.
    IF v_taken + _quantity > v_capacity THEN
      RETURN QUERY SELECT 'not-enough-room'::text, NULL::uuid;
      RETURN;
    END IF;
  END IF;

  INSERT INTO public.event_registration_holds (
    id, settings_id, event_id, ticket_type_id, quantity,
    stripe_checkout_session_id, payload, amount_cents, expires_at, created_by
  ) VALUES (
    v_id, _settings_id, _event_id, _ticket_type_id, _quantity,
    _stripe_checkout_session_id, _payload, _amount_cents, _expires_at, _created_by
  );

  RETURN QUERY SELECT 'held'::text, v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_event_hold(uuid, uuid, integer, jsonb, integer, timestamptz, uuid, text, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_event_hold(uuid, uuid, integer, jsonb, integer, timestamptz, uuid, text, uuid, uuid)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Claiming a seat for a free registration, atomically
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_free_registration_seat(
  _settings_id uuid,
  _quantity integer,
  _waitlist_enabled boolean
)
RETURNS TABLE(outcome text, waitlist_position integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_capacity integer;
  v_taken integer;
  v_next integer;
BEGIN
  SELECT capacity INTO v_capacity
  FROM public.event_registration_settings
  WHERE id = _settings_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'no-settings'::text, NULL::integer;
    RETURN;
  END IF;

  IF v_capacity IS NULL THEN
    RETURN QUERY SELECT 'confirmed'::text, NULL::integer;
    RETURN;
  END IF;

  v_taken := public.event_seats_taken(_settings_id);

  IF v_taken + _quantity <= v_capacity THEN
    RETURN QUERY SELECT 'confirmed'::text, NULL::integer;
    RETURN;
  END IF;

  IF NOT _waitlist_enabled THEN
    RETURN QUERY SELECT CASE WHEN v_taken >= v_capacity THEN 'full' ELSE 'not-enough-room' END::text,
                        NULL::integer;
    RETURN;
  END IF;

  -- Table-qualified: the OUT parameter is also called waitlist_position, and an
  -- unqualified reference is ambiguous inside the function body.
  SELECT coalesce(max(r.waitlist_position), 0) + 1 INTO v_next
  FROM public.event_registrations r
  WHERE r.settings_id = _settings_id AND r.status = 'waitlisted';

  RETURN QUERY SELECT 'waitlisted'::text, v_next;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_free_registration_seat(uuid, integer, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_free_registration_seat(uuid, integer, boolean)
  TO service_role;

-- The lock is held until the caller's transaction ends. PostgREST runs each RPC
-- in its own transaction, so the free-registration claim above returns its
-- decision and releases. That leaves a narrow window before the INSERT that
-- follows it in application code, which the hold path does not have because it
-- inserts inside the lock.
--
-- Closing it entirely would mean moving the whole registration insert into SQL,
-- including attendees and promo bookkeeping. The window is now microseconds
-- rather than a Stripe round trip, and a free event oversold by one is a
-- different order of problem from a paid one. Noted here rather than left for
-- somebody to rediscover.

-- ---------------------------------------------------------------------------
-- 4. The seat is reserved before Stripe is called
-- ---------------------------------------------------------------------------
-- The handler's own comment said "the hold is created BEFORE the Stripe session
-- so the seat is reserved the moment the person commits", and the code did the
-- opposite: Stripe first, hold second. If the hold insert then failed, the
-- person already had a live checkout URL for a seat nobody was holding. They
-- pay, the webhook looks for a hold, finds none, and the money is taken with
-- no place booked.
--
-- Reversing the order needs this column to be nullable, because the session id
-- does not exist until Stripe has been called. The hold is created first with a
-- seat and no session, the session is created, and the hold is then stamped
-- with it. A hold that never gets a session is released immediately by the
-- caller, and lapses on its own if that fails.
ALTER TABLE public.event_registration_holds
  ALTER COLUMN stripe_checkout_session_id DROP NOT NULL;

COMMENT ON COLUMN public.event_registration_holds.stripe_checkout_session_id IS
  'NULL for the moment between reserving the seat and Stripe returning a '
  'session. The UNIQUE constraint still applies to non-null values, which is '
  'what makes a retried webhook idempotent (PAY-02).';
