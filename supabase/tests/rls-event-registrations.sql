-- Event registration: RLS for all five roles, plus the money guarantees.
--
-- The assertions that matter most:
--   * a registrant can read and cancel THEIR OWN registration and nobody else's;
--   * promo codes are never readable from a browser (listing them would hand
--     every visitor the scholarship code);
--   * holds are invisible to everyone but staff — they are machinery, not a
--     registration;
--   * the unique index on stripe_checkout_session_id makes a webhook retry a
--     no-op rather than a second registration.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000ea01', '00000000-0000-0000-0000-000000000000', 'radmin@test.local', 'authenticated', 'authenticated', '{"first_name":"Rae","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000ea02', '00000000-0000-0000-0000-000000000000', 'rlead@test.local',  'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000ea03', '00000000-0000-0000-0000-000000000000', 'rmem1@test.local',  'authenticated', 'authenticated', '{"first_name":"Mia","last_name":"Member"}', now(), now()),
  ('00000000-0000-0000-0000-00000000ea04', '00000000-0000-0000-0000-000000000000', 'rmem2@test.local',  'authenticated', 'authenticated', '{"first_name":"Nat","last_name":"Other"}',  now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'r%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000ea01', 'admin'),
  ('00000000-0000-0000-0000-00000000ea02', 'leader');

CREATE OR REPLACE FUNCTION pg_temp.as_user(_uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_anon() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  PERFORM set_config('role', 'anon', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_service() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '{"role":"service_role"}', true);
  PERFORM set_config('role', 'service_role', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.as_postgres() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('role', 'postgres', true);
END $$;
CREATE OR REPLACE FUNCTION pg_temp.check(_label text, _ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT coalesce(_ok, false) THEN RAISE EXCEPTION 'RLS CHECK FAILED: %', _label; END IF;
  RAISE NOTICE 'ok: %', _label;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.denied(_label text, _sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
    RAISE EXCEPTION 'RLS CHECK FAILED: % (statement was allowed)', _label;
  EXCEPTION WHEN insufficient_privilege OR check_violation OR unique_violation THEN
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- Fixture: a paid camp with capacity 10.
-- ---------------------------------------------------------------------------
INSERT INTO public.events (id, title, starts_at, event_type)
VALUES ('00000000-0000-0000-0000-00000000eb01', 'Summer Camp', now() + interval '30 days', 'event');

INSERT INTO public.event_registration_settings
  (id, event_id, capacity, waitlist_enabled, requires_payment, allow_self_cancel)
VALUES
  ('00000000-0000-0000-0000-00000000ec01', '00000000-0000-0000-0000-00000000eb01', 10, true, true, true);

INSERT INTO public.event_ticket_types (id, settings_id, name, price_cents, deposit_cents)
VALUES ('00000000-0000-0000-0000-00000000ed01', '00000000-0000-0000-0000-00000000ec01', 'Camper', 30000, 5000);

INSERT INTO public.event_promo_codes (settings_id, code, kind, value)
VALUES ('00000000-0000-0000-0000-00000000ec01', 'SCHOLARSHIP', 'scholarship', 0);

INSERT INTO public.event_registrations
  (id, settings_id, event_id, ticket_type_id, person_id, contact_name, quantity,
   status, amount_due_cents, amount_paid_cents, stripe_checkout_session_id)
VALUES
  ('00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-00000000ec01',
   '00000000-0000-0000-0000-00000000eb01', '00000000-0000-0000-0000-00000000ed01',
   '00000000-0000-0000-0000-00000000ea03', 'Mia Member', 2, 'confirmed', 60000, 10000, 'cs_test_mia'),
  ('00000000-0000-0000-0000-00000000ee02', '00000000-0000-0000-0000-00000000ec01',
   '00000000-0000-0000-0000-00000000eb01', '00000000-0000-0000-0000-00000000ed01',
   '00000000-0000-0000-0000-00000000ea04', 'Nat Other', 1, 'confirmed', 30000, 30000, 'cs_test_nat');

INSERT INTO public.event_registration_attendees (registration_id, name)
VALUES ('00000000-0000-0000-0000-00000000ee01', 'Mia Member'),
       ('00000000-0000-0000-0000-00000000ee01', 'Mo Member');

INSERT INTO public.event_registration_holds
  (settings_id, event_id, ticket_type_id, quantity, stripe_checkout_session_id, amount_cents, expires_at)
VALUES ('00000000-0000-0000-0000-00000000ec01', '00000000-0000-0000-0000-00000000eb01',
        '00000000-0000-0000-0000-00000000ed01', 3, 'cs_test_hold', 15000, now() + interval '30 minutes');

-- ---------------------------------------------------------------------------
-- Money guarantees (checked as the service role, which is what the webhook is)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('seats taken counts confirmed registrations AND live holds',
  public.event_seats_taken('00000000-0000-0000-0000-00000000ec01') = 6);  -- 2 + 1 + 3 held

SELECT pg_temp.denied('a repeated Stripe session cannot create a second registration',
  'INSERT INTO public.event_registrations
     (settings_id, event_id, person_id, contact_name, quantity, stripe_checkout_session_id)
   VALUES (''00000000-0000-0000-0000-00000000ec01'', ''00000000-0000-0000-0000-00000000eb01'',
           ''00000000-0000-0000-0000-00000000ea03'', ''Mia again'', 2, ''cs_test_mia'')');

SELECT pg_temp.denied('a refund larger than what was paid is refused by the database',
  'UPDATE public.event_registrations SET refunded_cents = 99999
     WHERE id = ''00000000-0000-0000-0000-00000000ee01''');

SELECT pg_temp.denied('a deposit larger than the ticket price is refused',
  'INSERT INTO public.event_ticket_types (settings_id, name, price_cents, deposit_cents)
     VALUES (''00000000-0000-0000-0000-00000000ec01'', ''Silly'', 1000, 5000)');

SELECT pg_temp.denied('a capacity of zero is refused — an empty box means unlimited',
  'INSERT INTO public.event_registration_settings (event_id, capacity)
     VALUES (''00000000-0000-0000-0000-00000000eb01'', 0)');

-- Cancelling stamps cancelled_at without the application having to.
UPDATE public.event_registrations SET status = 'cancelled'
  WHERE id = '00000000-0000-0000-0000-00000000ee02';
SELECT pg_temp.check('cancelling stamps cancelled_at automatically',
  (SELECT cancelled_at IS NOT NULL FROM public.event_registrations
    WHERE id = '00000000-0000-0000-0000-00000000ee02'));
SELECT pg_temp.check('a cancelled seat is released back to capacity',
  public.event_seats_taken('00000000-0000-0000-0000-00000000ec01') = 5);
UPDATE public.event_registrations SET status = 'confirmed'
  WHERE id = '00000000-0000-0000-0000-00000000ee02';

-- ---------------------------------------------------------------------------
-- anon: may see that registration exists and what it costs, nothing more.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_anon();
SELECT pg_temp.check('anon can see an event takes registrations',
  (SELECT count(*) FROM public.event_registration_settings) = 1);
SELECT pg_temp.check('anon can see ticket prices',
  (SELECT count(*) FROM public.event_ticket_types) = 1);
SELECT pg_temp.denied('anon cannot read promo codes',
  'SELECT * FROM public.event_promo_codes');
SELECT pg_temp.denied('anon cannot read registrations',
  'SELECT * FROM public.event_registrations');
SELECT pg_temp.denied('anon cannot read who is attending',
  'SELECT * FROM public.event_registration_attendees');
SELECT pg_temp.denied('anon cannot read holds',
  'SELECT * FROM public.event_registration_holds');
SELECT pg_temp.denied('anon cannot register themselves directly',
  'INSERT INTO public.event_registrations (settings_id, event_id, contact_name)
     VALUES (''00000000-0000-0000-0000-00000000ec01'', ''00000000-0000-0000-0000-00000000eb01'', ''Sneaky'')');
-- A blocked UPDATE affects 0 rows rather than raising, so assert the effect.
UPDATE public.event_ticket_types SET price_cents = 0;
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('anon cannot change what an event costs',
  (SELECT price_cents FROM public.event_ticket_types
    WHERE id = '00000000-0000-0000-0000-00000000ed01') = 30000);
SELECT pg_temp.as_anon();

-- ---------------------------------------------------------------------------
-- member: their own registration, and only their own.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea03');
SELECT pg_temp.check('a member reads their own registration',
  (SELECT count(*) FROM public.event_registrations) = 1);
SELECT pg_temp.check('…and it is theirs',
  (SELECT person_id FROM public.event_registrations) = '00000000-0000-0000-0000-00000000ea03');
SELECT pg_temp.check('a member reads the attendees on their own registration',
  (SELECT count(*) FROM public.event_registration_attendees) = 2);
-- authenticated keeps the table-level grant, so with no matching policy a
-- SELECT returns zero rows rather than raising. Assert the rows, not an error.
SELECT pg_temp.check('a member sees no promo codes — the scholarship code stays secret',
  (SELECT count(*) FROM public.event_promo_codes) = 0);
SELECT pg_temp.denied('a member cannot read holds at all',
  'SELECT * FROM public.event_registration_holds');

-- SEC-04. A registrant has no direct UPDATE on their own registration, not even
-- to cancel it. The old policy matched the row and left every column writable,
-- which meant "let me cancel" also meant "let me mark myself paid". Cancelling
-- runs through the cancelMyRegistration server function instead, which honours
-- allow_self_cancel and records who cancelled.
--
-- authenticated keeps the table-level UPDATE grant for staff, so a blocked
-- UPDATE affects 0 rows rather than raising. Assert the effect.
UPDATE public.event_registrations SET status = 'cancelled'
  WHERE id = '00000000-0000-0000-0000-00000000ee01';
UPDATE public.event_registrations SET amount_paid_cents = 999999, quantity = 50
  WHERE id = '00000000-0000-0000-0000-00000000ee01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a member cannot cancel their own registration directly — that is what the server function is for',
  (SELECT status FROM public.event_registrations
    WHERE id = '00000000-0000-0000-0000-00000000ee01') <> 'cancelled');
SELECT pg_temp.check('a member cannot mark their own registration paid',
  (SELECT amount_paid_cents FROM public.event_registrations
    WHERE id = '00000000-0000-0000-0000-00000000ee01') <> 999999);
SELECT pg_temp.check('a member cannot take fifty seats at an event they registered for',
  (SELECT quantity FROM public.event_registrations
    WHERE id = '00000000-0000-0000-0000-00000000ee01') <> 50);
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea03');

-- Somebody else's registration was never writable either.
UPDATE public.event_registrations SET status = 'cancelled'
  WHERE id = '00000000-0000-0000-0000-00000000ee02';
UPDATE public.event_registrations SET amount_paid_cents = 0, refunded_cents = 0
  WHERE id = '00000000-0000-0000-0000-00000000ee02';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a member cannot cancel somebody else''s registration',
  (SELECT status FROM public.event_registrations
    WHERE id = '00000000-0000-0000-0000-00000000ee02') = 'confirmed');
SELECT pg_temp.check('a member cannot rewrite somebody else''s payment record',
  (SELECT amount_paid_cents FROM public.event_registrations
    WHERE id = '00000000-0000-0000-0000-00000000ee02') = 30000);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea03');
SELECT pg_temp.denied('a member cannot register somebody else',
  'INSERT INTO public.event_registrations (settings_id, event_id, person_id, contact_name)
     VALUES (''00000000-0000-0000-0000-00000000ec01'', ''00000000-0000-0000-0000-00000000eb01'',
             ''00000000-0000-0000-0000-00000000ea04'', ''Not mine'')');
UPDATE public.event_registration_settings SET capacity = 500;
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a member cannot open registration on an event',
  (SELECT capacity FROM public.event_registration_settings
    WHERE id = '00000000-0000-0000-0000-00000000ec01') = 10);

-- ---------------------------------------------------------------------------
-- leader (staff): the roster, the money, the codes.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea02');
SELECT pg_temp.check('staff read every registration',
  (SELECT count(*) FROM public.event_registrations) = 2);
SELECT pg_temp.check('staff read the promo codes',
  (SELECT count(*) FROM public.event_promo_codes) = 1);
-- Holds are service-role only, staff included: the admin screens get the seat
-- count through event_seats_taken() instead of reading in-flight checkouts.
SELECT pg_temp.denied('not even staff read holds from a browser',
  'SELECT * FROM public.event_registration_holds');
INSERT INTO public.event_registrations
  (settings_id, event_id, contact_name, contact_email, quantity, status)
VALUES ('00000000-0000-0000-0000-00000000ec01', '00000000-0000-0000-0000-00000000eb01',
        'Phoned the office', 'walkin@test.local', 1, 'confirmed');
SELECT pg_temp.check('staff register somebody who called the office',
  (SELECT count(*) FROM public.event_registrations WHERE contact_name = 'Phoned the office') = 1);
UPDATE public.event_registrations SET refunded_cents = 10000, refunded_at = now()
  WHERE id = '00000000-0000-0000-0000-00000000ee01';
SELECT pg_temp.check('staff record a refund',
  (SELECT refunded_cents FROM public.event_registrations
    WHERE id = '00000000-0000-0000-0000-00000000ee01') = 10000);

-- ---------------------------------------------------------------------------
-- admin and owner: same as staff, plus settings.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea01');
UPDATE public.event_registration_settings SET capacity = 20
  WHERE id = '00000000-0000-0000-0000-00000000ec01';
SELECT pg_temp.check('an admin changes the capacity',
  (SELECT capacity FROM public.event_registration_settings
    WHERE id = '00000000-0000-0000-0000-00000000ec01') = 20);

SELECT pg_temp.as_postgres();
INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-00000000ea01', 'superadmin');
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea01');
SELECT pg_temp.check('an owner reads every registration',
  (SELECT count(*) FROM public.event_registrations) = 3);

SELECT pg_temp.as_postgres();
ROLLBACK;
