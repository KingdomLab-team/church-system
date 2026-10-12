-- Giving batches, campaigns and pledges: immutability, reconciliation, RLS.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-000000000000', 'owner@test.local',  'authenticated', 'authenticated', '{"first_name":"Ov","last_name":"Owner"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000a002', '00000000-0000-0000-0000-000000000000', 'admin@test.local',  'authenticated', 'authenticated', '{"first_name":"Ad","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000a003', '00000000-0000-0000-0000-000000000000', 'leader@test.local', 'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000a004', '00000000-0000-0000-0000-000000000000', 'pat@test.local',    'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Member"}', now(), now()),
  ('00000000-0000-0000-0000-00000000a005', '00000000-0000-0000-0000-000000000000', 'other@test.local',  'authenticated', 'authenticated', '{"first_name":"Ot","last_name":"Other"}',  now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE '%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000a001', 'superadmin'),
  ('00000000-0000-0000-0000-00000000a001', 'admin'),
  ('00000000-0000-0000-0000-00000000a002', 'admin'),
  ('00000000-0000-0000-0000-00000000a003', 'leader');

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
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- Batch lifecycle (as leader = staff)
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a003');
INSERT INTO public.giving_batches (id, name, expected_total_cents, created_by)
VALUES ('00000000-0000-0000-0000-0000000000b1', 'Sunday plate', 12500, '00000000-0000-0000-0000-00000000a003');
INSERT INTO public.donations (id, donor_name, amount_cents, fund, payment_method, batch_id, user_id, donated_at) VALUES
  ('00000000-0000-0000-0000-0000000000d1', 'Pat Member', 10000, 'General Fund', 'check', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000a004', now()),
  ('00000000-0000-0000-0000-0000000000d2', 'Loose cash', 2000, 'General Fund', 'cash', '00000000-0000-0000-0000-0000000000b1', NULL, now());
SELECT pg_temp.denied('a batch that does not reconcile cannot be closed',
  $q$UPDATE public.giving_batches SET status = 'closed' WHERE id = '00000000-0000-0000-0000-0000000000b1'$q$);
INSERT INTO public.donations (id, donor_name, amount_cents, fund, payment_method, batch_id, donated_at) VALUES
  ('00000000-0000-0000-0000-0000000000d3', 'Loose cash', 500, 'Missions', 'cash', '00000000-0000-0000-0000-0000000000b1', now());
UPDATE public.giving_batches SET status = 'closed' WHERE id = '00000000-0000-0000-0000-0000000000b1';
SELECT pg_temp.check('a reconciled batch closes and records who closed it',
  (SELECT status = 'closed' AND closed_at IS NOT NULL AND closed_by = '00000000-0000-0000-0000-00000000a003'
     AND history->-1->>'type' = 'closed'
   FROM public.giving_batches WHERE id = '00000000-0000-0000-0000-0000000000b1'));
SELECT pg_temp.denied('gifts in a closed batch cannot be changed',
  $q$UPDATE public.donations SET amount_cents = 1 WHERE id = '00000000-0000-0000-0000-0000000000d1'$q$);
SELECT pg_temp.denied('gifts in a closed batch cannot be deleted',
  $q$DELETE FROM public.donations WHERE id = '00000000-0000-0000-0000-0000000000d2'$q$);
SELECT pg_temp.denied('gifts cannot be added to a closed batch',
  $q$INSERT INTO public.donations (donor_name, amount_cents, fund, payment_method, batch_id) VALUES ('Late', 100, 'General Fund', 'cash', '00000000-0000-0000-0000-0000000000b1')$q$);
SELECT pg_temp.denied('a closed batch''s expected total cannot be edited',
  $q$UPDATE public.giving_batches SET expected_total_cents = 1 WHERE id = '00000000-0000-0000-0000-0000000000b1'$q$);
UPDATE public.donations SET receipt_sent_at = now() WHERE id = '00000000-0000-0000-0000-0000000000d1';
SELECT pg_temp.check('non-financial fields (receipt sent) may still change on a closed batch',
  (SELECT receipt_sent_at IS NOT NULL FROM public.donations WHERE id = '00000000-0000-0000-0000-0000000000d1'));
UPDATE public.giving_batches SET status = 'open', notes = 'Miscounted the plate' WHERE id = '00000000-0000-0000-0000-0000000000b1';
SELECT pg_temp.check('reopening is explicit and recorded',
  (SELECT status = 'open' AND reopen_count = 1 AND reopened_by = '00000000-0000-0000-0000-00000000a003'
     AND history->-1->>'type' = 'reopened' AND history->-1->>'reason' = 'Miscounted the plate'
   FROM public.giving_batches WHERE id = '00000000-0000-0000-0000-0000000000b1'));
UPDATE public.donations SET amount_cents = 1000 WHERE id = '00000000-0000-0000-0000-0000000000d3';
SELECT pg_temp.check('after reopening, gifts can be corrected',
  (SELECT amount_cents FROM public.donations WHERE id = '00000000-0000-0000-0000-0000000000d3') = 1000);

-- ---------------------------------------------------------------------------
-- The linked donor sees the manual gift; nobody else does
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a004');
SELECT pg_temp.check('the member sees their own check in their giving history',
  (SELECT count(*) FROM public.donations) = 1
  AND (SELECT payment_method FROM public.donations) = 'check');
SELECT pg_temp.check('members see no batches', (SELECT count(*) FROM public.giving_batches) = 0);
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a005');
SELECT pg_temp.check('another member sees none of it', (SELECT count(*) FROM public.donations) = 0);

-- ---------------------------------------------------------------------------
-- Campaigns and pledges
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a002');
INSERT INTO public.campaigns (id, name, fund, goal_cents, is_public, starts_on, ends_on) VALUES
  ('00000000-0000-0000-0000-0000000000c1', 'New roof', 'Building Fund', 1000000, true, '2020-01-01', '2099-12-31'),
  ('00000000-0000-0000-0000-0000000000c2', 'Staff retreat (private)', 'Missions', 50000, false, NULL, NULL);
INSERT INTO public.pledges (campaign_id, contact_id, user_id, pledger_name, amount_cents, frequency) VALUES
  ('00000000-0000-0000-0000-0000000000c1', NULL, '00000000-0000-0000-0000-00000000a004', 'Pat Member', 20000, 'one_time'),
  ('00000000-0000-0000-0000-0000000000c1', NULL, '00000000-0000-0000-0000-00000000a005', 'Ot Other', 5000, 'monthly');
INSERT INTO public.donations (donor_name, amount_cents, fund, payment_method, donated_at, user_id) VALUES
  ('Pat Member', 30000, 'Building Fund', 'check', now(), '00000000-0000-0000-0000-00000000a004');
INSERT INTO public.donations (donor_name, amount_cents, fund, payment_method, donated_at, campaign_id) VALUES
  ('Anon', 7000, 'General Fund', 'cash', now(), '00000000-0000-0000-0000-0000000000c1');

SELECT pg_temp.as_anon();
SELECT pg_temp.check('anon sees only public campaigns',
  (SELECT count(*) FROM public.campaigns) = 1 AND (SELECT is_public FROM public.campaigns));
SELECT pg_temp.check('anon gets totals for the public campaign (tagged + fund-window gifts)',
  (SELECT raised_cents FROM public.campaign_progress(ARRAY['00000000-0000-0000-0000-0000000000c1'::uuid])) = 37000
  AND (SELECT pledged_cents FROM public.campaign_progress(ARRAY['00000000-0000-0000-0000-0000000000c1'::uuid])) = 25000);
SELECT pg_temp.check('anon gets nothing for a private campaign',
  (SELECT count(*) FROM public.campaign_progress(ARRAY['00000000-0000-0000-0000-0000000000c2'::uuid])) = 0);
SELECT pg_temp.denied('anon cannot read pledges', 'SELECT count(*) FROM public.pledges');
SELECT pg_temp.denied('anon cannot read campaign created_by (column grant)', 'SELECT created_by FROM public.campaigns LIMIT 1');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a004');
SELECT pg_temp.check('member sees active campaigns and only their own pledge',
  (SELECT count(*) FROM public.campaigns) = 2
  AND (SELECT count(*) FROM public.pledges) = 1
  AND (SELECT pledger_name FROM public.pledges) = 'Pat Member');
SELECT pg_temp.denied('member cannot create a pledge for themselves directly',
  $q$INSERT INTO public.pledges (campaign_id, user_id, pledger_name, amount_cents) VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000a004', 'Pat', 1)$q$);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a003');
SELECT pg_temp.check('leader sees every pledge', (SELECT count(*) FROM public.pledges) = 2);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000a001');
DELETE FROM public.campaigns WHERE id = '00000000-0000-0000-0000-0000000000c2';
SELECT pg_temp.check('owner deleted a campaign', NOT EXISTS (SELECT 1 FROM public.campaigns WHERE id = '00000000-0000-0000-0000-0000000000c2'));

SELECT pg_temp.as_postgres();
SELECT 'All giving batch checks passed' AS result;
ROLLBACK;
