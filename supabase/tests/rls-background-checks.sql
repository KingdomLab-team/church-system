-- Background checks: RLS per role, the effective-status logic, the member
-- self-status RPC, and the sign-up guard on volunteer slots.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-000000000000', 'admin@test.local',   'authenticated', 'authenticated', '{"first_name":"Ad","last_name":"Admin"}',   now(), now()),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-000000000000', 'leader@test.local',  'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-000000000000', 'pat@test.local',     'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Member"}', now(), now()),
  ('00000000-0000-0000-0000-00000000e004', '00000000-0000-0000-0000-000000000000', 'sam@test.local',     'authenticated', 'authenticated', '{"first_name":"Sam","last_name":"Member"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE '%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000e001', 'admin'),
  ('00000000-0000-0000-0000-00000000e002', 'leader');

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
-- Contacts are auto-created and deduplicated by email, so look them up.
CREATE OR REPLACE FUNCTION pg_temp.cid(_email text) RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT id FROM public.contacts WHERE lower(email) = lower(_email) LIMIT 1 $$;

-- Make sure Pat and Sam have CRM contacts (the profile sync normally does this).
INSERT INTO public.contacts (first_name, last_name, email, source) VALUES
  ('Pat', 'Member', 'pat@test.local', 'manual'),
  ('Sam', 'Member', 'sam@test.local', 'manual');
SELECT pg_temp.check('fixture: contacts exist for both members', pg_temp.cid('pat@test.local') IS NOT NULL AND pg_temp.cid('sam@test.local') IS NOT NULL);

INSERT INTO public.volunteer_opportunities (id, title, starts_at, requires_background_check, created_by) VALUES
  ('00000000-0000-0000-0000-0000000000c1', 'Nursery', now() + interval '3 days', true,  '00000000-0000-0000-0000-00000000e001'),
  ('00000000-0000-0000-0000-0000000000c2', 'Greeters', now() + interval '3 days', false, '00000000-0000-0000-0000-00000000e001');

-- ---------------------------------------------------------------------------
-- Effective status
-- ---------------------------------------------------------------------------
SELECT pg_temp.check('effective status: null row is none', public.background_check_effective_status(NULL, NULL) = 'none');
SELECT pg_temp.check('effective status: cleared without expiry stays cleared', public.background_check_effective_status('cleared', NULL) = 'cleared');
SELECT pg_temp.check('effective status: cleared past expiry is expired', public.background_check_effective_status('cleared', current_date - 1) = 'expired');
SELECT pg_temp.check('effective status: cleared expiring today is still cleared', public.background_check_effective_status('cleared', current_date) = 'cleared');
SELECT pg_temp.check('effective status: pending never expires into cleared', public.background_check_effective_status('pending', current_date - 1) = 'pending');

-- ---------------------------------------------------------------------------
-- Sign-up guard before any record exists
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e003');
SELECT pg_temp.check('member: own status is none before any record', public.my_background_check_status() = 'none');
SELECT pg_temp.denied('member without a check cannot sign up for a slot that requires one',
  $q$INSERT INTO public.volunteer_signups (opportunity_id, user_id, name, email) VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000e003', 'Pat Member', 'pat@test.local')$q$);
INSERT INTO public.volunteer_signups (opportunity_id, user_id, name, email) VALUES ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000e003', 'Pat Member', 'pat@test.local');
SELECT pg_temp.check('member can still sign up for a slot that does not require a check',
  (SELECT count(*) FROM public.volunteer_signups WHERE opportunity_id = '00000000-0000-0000-0000-0000000000c2') = 1);
SELECT pg_temp.denied('member cannot create a background check record',
  $q$INSERT INTO public.background_checks (contact_id, status) VALUES (pg_temp.cid('pat@test.local'), 'cleared')$q$);

-- ---------------------------------------------------------------------------
-- Anon
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot read background checks', 'SELECT count(*) FROM public.background_checks');
SELECT pg_temp.denied('anon cannot call the self-status RPC', 'SELECT public.my_background_check_status()');
SELECT pg_temp.denied('anon cannot call the lookup function', $q$SELECT public.background_check_status_for(NULL, 'pat@test.local')$q$);
SELECT pg_temp.denied('anonymous sign-up by email is blocked on a requiring slot',
  $q$INSERT INTO public.volunteer_signups (opportunity_id, name, email) VALUES ('00000000-0000-0000-0000-0000000000c1', 'Pat Member', 'pat@test.local')$q$);

-- ---------------------------------------------------------------------------
-- Leader: read only
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e002');
SELECT pg_temp.denied('leader cannot create a background check record',
  $q$INSERT INTO public.background_checks (contact_id, status) VALUES (pg_temp.cid('pat@test.local'), 'cleared')$q$);

-- ---------------------------------------------------------------------------
-- Admin: full control
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e001');
INSERT INTO public.background_checks (contact_id, status, provider, checked_on, expires_on, created_by)
VALUES (pg_temp.cid('pat@test.local'), 'cleared', 'County', current_date - 10, current_date + 355, '00000000-0000-0000-0000-00000000e001');
INSERT INTO public.background_checks (contact_id, status, created_by)
VALUES (pg_temp.cid('sam@test.local'), 'pending', '00000000-0000-0000-0000-00000000e001');
SELECT pg_temp.check('admin reads every record', (SELECT count(*) FROM public.background_checks) = 2);
SELECT pg_temp.denied('one record per contact',
  $q$INSERT INTO public.background_checks (contact_id, status) VALUES (pg_temp.cid('pat@test.local'), 'pending')$q$);
SELECT pg_temp.denied('expiry cannot precede the check date',
  $q$UPDATE public.background_checks SET checked_on = current_date, expires_on = current_date - 1 WHERE contact_id = pg_temp.cid('pat@test.local')$q$);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e002');
SELECT pg_temp.check('leader reads every record', (SELECT count(*) FROM public.background_checks) = 2);
UPDATE public.background_checks SET status = 'not_cleared' WHERE contact_id = pg_temp.cid('pat@test.local');
SELECT pg_temp.check('leader update silently changes nothing',
  (SELECT status FROM public.background_checks WHERE contact_id = pg_temp.cid('pat@test.local')) = 'cleared');
DELETE FROM public.background_checks WHERE contact_id = pg_temp.cid('sam@test.local');
SELECT pg_temp.check('leader delete silently changes nothing', (SELECT count(*) FROM public.background_checks) = 2);

-- ---------------------------------------------------------------------------
-- Member: no rows, but the RPC reflects the record
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e003');
SELECT pg_temp.check('member sees no background check rows at all', (SELECT count(*) FROM public.background_checks) = 0);
SELECT pg_temp.check('member: own status is cleared', public.my_background_check_status() = 'cleared');
INSERT INTO public.volunteer_signups (opportunity_id, user_id, name, email) VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000e003', 'Pat Member', 'pat@test.local');
SELECT pg_temp.check('cleared member can sign up for the requiring slot',
  (SELECT count(*) FROM public.volunteer_signups WHERE opportunity_id = '00000000-0000-0000-0000-0000000000c1') = 1);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e004');
SELECT pg_temp.check('other member: own status is pending', public.my_background_check_status() = 'pending');
SELECT pg_temp.denied('pending member is blocked from the requiring slot',
  $q$INSERT INTO public.volunteer_signups (opportunity_id, user_id, name) VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000e004', 'Sam Member')$q$);

-- Expiry flips the answer without touching status.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e001');
UPDATE public.background_checks SET expires_on = current_date - 1 WHERE contact_id = pg_temp.cid('pat@test.local');
DELETE FROM public.volunteer_signups WHERE opportunity_id = '00000000-0000-0000-0000-0000000000c1';
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e003');
SELECT pg_temp.check('member: own status is expired after the expiry date', public.my_background_check_status() = 'expired');
SELECT pg_temp.denied('expired member is blocked from the requiring slot',
  $q$INSERT INTO public.volunteer_signups (opportunity_id, user_id, name, email) VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000e003', 'Pat Member', 'pat@test.local')$q$);

-- Removing the contact removes the record; owner (superadmin) keeps admin powers.
SELECT pg_temp.as_postgres();
-- Owners hold both rows (claim_owner_access grants superadmin and admin together).
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-00000000e004', 'superadmin'), ('00000000-0000-0000-0000-00000000e004', 'admin');
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e004');
DELETE FROM public.background_checks WHERE contact_id = pg_temp.cid('sam@test.local');
SELECT pg_temp.check('owner (superadmin) can delete a record', (SELECT count(*) FROM public.background_checks) = 1);

SELECT pg_temp.as_postgres();
SELECT 'All background check checks passed' AS result;
ROLLBACK;
