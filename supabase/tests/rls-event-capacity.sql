-- PAY-02. Capacity, holds and late payments.
--
-- Three things asserted here rather than assumed:
--   * the last seat cannot be claimed twice, because capacity used to be read,
--     weighed in application code, and written afterwards;
--   * a group is not split across the capacity line, because a family that
--     booked four places does not want two;
--   * an expired hold keeps its payload, because the hold is the ONLY copy of
--     what the person asked for, and deleting it meant a payment that landed
--     late took their money with no place booked.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.check(_label text, _ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT coalesce(_ok, false) THEN RAISE EXCEPTION 'RLS CHECK FAILED: %', _label; END IF;
  RAISE NOTICE 'ok: %', _label;
END $$;

SET LOCAL role = postgres;

-- One settings row per event, so each scenario below gets its own event.
INSERT INTO public.events (id, title, starts_at) VALUES
  ('00000000-0000-0000-0000-0000000e0001', 'Summer Camp',        now() + interval '30 days'),
  ('00000000-0000-0000-0000-0000000e0002', 'Family Retreat',     now() + interval '40 days'),
  ('00000000-0000-0000-0000-0000000e0003', 'Potluck',            now() + interval '50 days'),
  ('00000000-0000-0000-0000-0000000e0004', 'Sunday Gathering',   now() + interval '60 days');

-- Two seats. Small on purpose: the interesting behaviour is at the edge.
INSERT INTO public.event_registration_settings
  (id, event_id, capacity, waitlist_enabled, requires_payment, is_open)
VALUES
  ('00000000-0000-0000-0000-0000000e5001', '00000000-0000-0000-0000-0000000e0001', 2, false, true, true);

-- ---------------------------------------------------------------------------
-- Claiming seats
-- ---------------------------------------------------------------------------
SELECT pg_temp.check('the first buyer takes a seat',
  (SELECT outcome FROM public.claim_event_hold(
     '00000000-0000-0000-0000-0000000e5001', '00000000-0000-0000-0000-0000000e0001',
     1, '{}'::jsonb, 5000, now() + interval '30 minutes',
     NULL, 'cs_pay02_a', NULL, NULL)) = 'held');

SELECT pg_temp.check('the second buyer takes the last seat',
  (SELECT outcome FROM public.claim_event_hold(
     '00000000-0000-0000-0000-0000000e5001', '00000000-0000-0000-0000-0000000e0001',
     1, '{}'::jsonb, 5000, now() + interval '30 minutes',
     NULL, 'cs_pay02_b', NULL, NULL)) = 'held');

-- The one that used to succeed: two live holds already fill the event, but the
-- old code counted before inserting and a third request could slip past.
SELECT pg_temp.check('a third buyer is refused — live holds count against capacity',
  (SELECT outcome FROM public.claim_event_hold(
     '00000000-0000-0000-0000-0000000e5001', '00000000-0000-0000-0000-0000000e0001',
     1, '{}'::jsonb, 5000, now() + interval '30 minutes',
     NULL, 'cs_pay02_c', NULL, NULL)) = 'full');

SELECT pg_temp.check('...and no hold row was created for them',
  (SELECT count(*) FROM public.event_registration_holds
    WHERE stripe_checkout_session_id = 'cs_pay02_c') = 0);

-- ---------------------------------------------------------------------------
-- A lapsed hold gives the seat back but keeps what the person asked for
-- ---------------------------------------------------------------------------
UPDATE public.event_registration_holds
SET expires_at = now() - interval '1 minute',
    payload = '{"contact_name":"Dana Camper","quantity":1}'::jsonb
WHERE stripe_checkout_session_id = 'cs_pay02_a';

SELECT pg_temp.check('an expired hold stops counting immediately, without waiting for the sweep',
  public.event_seats_taken('00000000-0000-0000-0000-0000000e5001') = 1);

SELECT pg_temp.check('the released seat can be claimed by somebody else',
  (SELECT outcome FROM public.claim_event_hold(
     '00000000-0000-0000-0000-0000000e5001', '00000000-0000-0000-0000-0000000e0001',
     1, '{}'::jsonb, 5000, now() + interval '30 minutes',
     NULL, 'cs_pay02_d', NULL, NULL)) = 'held');

SELECT pg_temp.check('the sweep releases rather than deletes',
  public.release_stale_event_holds() >= 1);

-- The whole point. The old sweep deleted this row, and with it the only record
-- of what the person had asked for.
SELECT pg_temp.check('a released hold KEEPS its payload, so a late payment can still be honoured',
  (SELECT payload->>'contact_name' FROM public.event_registration_holds
    WHERE stripe_checkout_session_id = 'cs_pay02_a') = 'Dana Camper');

SELECT pg_temp.check('a released hold is marked, not counted',
  (SELECT released_at IS NOT NULL FROM public.event_registration_holds
    WHERE stripe_checkout_session_id = 'cs_pay02_a'));

-- Purging is a separate, much later step.
SELECT pg_temp.check('purging spares a hold released minutes ago',
  public.purge_released_event_holds(14) = 0);

-- ---------------------------------------------------------------------------
-- A group is not split across the capacity line
-- ---------------------------------------------------------------------------
INSERT INTO public.event_registration_settings
  (id, event_id, capacity, waitlist_enabled, requires_payment, is_open)
VALUES
  ('00000000-0000-0000-0000-0000000e5002', '00000000-0000-0000-0000-0000000e0002', 3, false, true, true);

SELECT pg_temp.check('a family of four is refused outright at a three-seat event',
  (SELECT outcome FROM public.claim_event_hold(
     '00000000-0000-0000-0000-0000000e5002', '00000000-0000-0000-0000-0000000e0002',
     4, '{}'::jsonb, 20000, now() + interval '30 minutes',
     NULL, 'cs_pay02_fam', NULL, NULL)) = 'not-enough-room');

SELECT pg_temp.check('...rather than two of them getting in',
  (SELECT count(*) FROM public.event_registration_holds
    WHERE settings_id = '00000000-0000-0000-0000-0000000e5002') = 0);

-- ---------------------------------------------------------------------------
-- Free registrations claim seats the same way
-- ---------------------------------------------------------------------------
INSERT INTO public.event_registration_settings
  (id, event_id, capacity, waitlist_enabled, requires_payment, is_open)
VALUES
  ('00000000-0000-0000-0000-0000000e5003', '00000000-0000-0000-0000-0000000e0003', 1, true, false, true);

SELECT pg_temp.check('the first free registration is confirmed',
  (SELECT outcome FROM public.claim_free_registration_seat(
     '00000000-0000-0000-0000-0000000e5003', 1, true)) = 'confirmed');

INSERT INTO public.event_registrations
  (settings_id, event_id, contact_name, quantity, status)
VALUES ('00000000-0000-0000-0000-0000000e5003', '00000000-0000-0000-0000-0000000e0003', 'First', 1, 'confirmed');

SELECT pg_temp.check('the next one is waitlisted, with a position',
  (SELECT outcome FROM public.claim_free_registration_seat(
     '00000000-0000-0000-0000-0000000e5003', 1, true)) = 'waitlisted');
SELECT pg_temp.check('the waitlist position starts at 1',
  (SELECT waitlist_position FROM public.claim_free_registration_seat(
     '00000000-0000-0000-0000-0000000e5003', 1, true)) = 1);

SELECT pg_temp.check('with no waitlist, a full free event simply refuses',
  (SELECT outcome FROM public.claim_free_registration_seat(
     '00000000-0000-0000-0000-0000000e5003', 1, false)) = 'full');

-- An event with no capacity set takes everyone.
INSERT INTO public.event_registration_settings
  (id, event_id, capacity, waitlist_enabled, requires_payment, is_open)
VALUES
  ('00000000-0000-0000-0000-0000000e5004', '00000000-0000-0000-0000-0000000e0004', NULL, false, false, true);
SELECT pg_temp.check('an uncapped event confirms any group size',
  (SELECT outcome FROM public.claim_free_registration_seat(
     '00000000-0000-0000-0000-0000000e5004', 40, false)) = 'confirmed');

ROLLBACK;
