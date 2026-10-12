-- Service attendance and donation status.
--
-- Two promises asserted here rather than assumed:
--   * a member cannot read the church's attendance figures, and certainly
--     cannot write them — an inflated Sunday count is a thing people do;
--   * the same service cannot be counted twice for one date, because that
--     silently doubles a church's attendance figure. The database enforces it
--     even when campus_id is NULL, which is the case for most churches.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-000000000000', 'aadmin@test.local',  'authenticated', 'authenticated', '{"first_name":"Ada","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000aa02', '00000000-0000-0000-0000-000000000000', 'aleader@test.local', 'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000aa03', '00000000-0000-0000-0000-000000000000', 'amem@test.local',    'authenticated', 'authenticated', '{"first_name":"Mel","last_name":"Member"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'a%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000aa01', 'admin'),
  ('00000000-0000-0000-0000-00000000aa02', 'leader');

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

-- ===========================================================================
-- PART ONE: who may count, and who may read the count.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000aa01');
INSERT INTO public.service_attendance (id, service_date, service_name, adults, youth, children, online)
VALUES ('00000000-0000-0000-0000-00000000ab01', '2026-06-07', '9am', 120, 20, 30, 15);
SELECT pg_temp.check('an admin can record a count',
  (SELECT adults FROM public.service_attendance
    WHERE id = '00000000-0000-0000-0000-00000000ab01') = 120);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000aa02');
SELECT pg_temp.check('a leader can read the counts',
  (SELECT count(*) FROM public.service_attendance) = 1);
INSERT INTO public.service_attendance (service_date, service_name, adults)
VALUES ('2026-06-07', '11am', 95);
SELECT pg_temp.check('a leader can record a count of their own',
  (SELECT count(*) FROM public.service_attendance WHERE service_date = '2026-06-07') = 2);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000aa03');
SELECT pg_temp.check('a member cannot read the attendance figures at all',
  (SELECT count(*) FROM public.service_attendance) = 0);
SELECT pg_temp.denied('a member cannot record a count',
  'INSERT INTO public.service_attendance (service_date, service_name, adults)
     VALUES (''2026-06-14'', ''Invented'', 9999)');

-- An RLS-blocked UPDATE affects zero rows silently rather than raising, so the
-- assertion is on the row, not on an error.
UPDATE public.service_attendance SET adults = 9999
WHERE id = '00000000-0000-0000-0000-00000000ab01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a member cannot inflate a count that already exists',
  (SELECT adults FROM public.service_attendance
    WHERE id = '00000000-0000-0000-0000-00000000ab01') = 120);

SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot read attendance',
  'SELECT count(*) FROM public.service_attendance');

-- ===========================================================================
-- PART TWO: a service cannot be counted twice.
-- Counting the same service twice DOUBLES a church's attendance figure, and it
-- is the likeliest mistake here. The unique constraint alone does not bite when
-- campus_id is NULL — which it is for every church not using multi-site — so
-- the partial index carries it.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000aa01');
SELECT pg_temp.denied('the same church-wide service cannot be counted twice for one date',
  'INSERT INTO public.service_attendance (service_date, service_name, adults)
     VALUES (''2026-06-07'', ''9am'', 500)');
SELECT pg_temp.check('...and the original count is untouched',
  (SELECT adults FROM public.service_attendance
    WHERE id = '00000000-0000-0000-0000-00000000ab01') = 120);
INSERT INTO public.service_attendance (service_date, service_name, adults)
VALUES ('2026-06-14', '9am', 130);
SELECT pg_temp.check('the same service on a different date is fine',
  (SELECT count(*) FROM public.service_attendance WHERE service_name = '9am') = 2);

SELECT pg_temp.denied('a negative headcount is refused',
  'INSERT INTO public.service_attendance (service_date, service_name, adults)
     VALUES (''2026-06-21'', ''9am'', -5)');

-- ===========================================================================
-- PART THREE: donation status.
-- The rule: a year-end statement that counts a failed ACH gift is a tax problem
-- for the giver, so the status has to be real data, not a label.
-- ===========================================================================
SELECT pg_temp.as_postgres();
INSERT INTO public.donations (id, donor_name, amount_cents, fund, stripe_payment_intent_id)
VALUES ('00000000-0000-0000-0000-00000000ac01', 'Card giver', 5000, 'General Fund', 'pi_card_1');
SELECT pg_temp.check('a gift recorded without a status counts as settled',
  (SELECT status FROM public.donations
    WHERE id = '00000000-0000-0000-0000-00000000ac01') = 'succeeded');

SELECT pg_temp.denied('a status outside the three real ones is refused',
  'INSERT INTO public.donations (donor_name, amount_cents, fund, status)
     VALUES (''Bad'', 100, ''General Fund'', ''maybe'')');

INSERT INTO public.donations (id, donor_name, amount_cents, fund, status, stripe_payment_intent_id)
VALUES ('00000000-0000-0000-0000-00000000ac02', 'Bank giver', 250000, 'General Fund', 'pending', 'pi_ach_1');
UPDATE public.donations
SET status = 'failed', failure_reason = 'insufficient_funds'
WHERE id = '00000000-0000-0000-0000-00000000ac02';
SELECT pg_temp.check('a failing gift is stamped with when it changed',
  (SELECT status_changed_at IS NOT NULL FROM public.donations
    WHERE id = '00000000-0000-0000-0000-00000000ac02'));
SELECT pg_temp.check('...and keeps the reason, for whoever has to ring the giver',
  (SELECT failure_reason FROM public.donations
    WHERE id = '00000000-0000-0000-0000-00000000ac02') = 'insufficient_funds');

UPDATE public.donations SET status = 'succeeded'
WHERE id = '00000000-0000-0000-0000-00000000ac02';
SELECT pg_temp.check('a gift that later clears drops the stale failure reason',
  (SELECT failure_reason FROM public.donations
    WHERE id = '00000000-0000-0000-0000-00000000ac02') IS NULL);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000aa03');
SELECT pg_temp.check('a member still cannot see somebody else''s gift, pending or not',
  (SELECT count(*) FROM public.donations
    WHERE id = '00000000-0000-0000-0000-00000000ac02') = 0);

SELECT pg_temp.as_postgres();
ROLLBACK;
