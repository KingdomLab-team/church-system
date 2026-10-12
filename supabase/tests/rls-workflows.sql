-- RLS + trigger assertions for workflows (see rls-groups.sql for how to run).
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-000000000000', 'owner@test.local',  'authenticated', 'authenticated', '{"first_name":"Ov","last_name":"Owner"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-000000000000', 'admin@test.local',  'authenticated', 'authenticated', '{"first_name":"Ad","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-000000000000', 'leader@test.local', 'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Leader"}', now(), now()),
  ('00000000-0000-0000-0000-00000000e004', '00000000-0000-0000-0000-000000000000', 'pat@test.local',    'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Member"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE '%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000e001', 'superadmin'),
  ('00000000-0000-0000-0000-00000000e001', 'admin'),
  ('00000000-0000-0000-0000-00000000e002', 'admin'),
  ('00000000-0000-0000-0000-00000000e003', 'leader');

-- Workflows listening to each trigger, each with two steps.
INSERT INTO public.workflows (id, name, trigger_type, active) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'New visitor follow-up', 'new_contact', true),
  ('00000000-0000-0000-0000-0000000000a2', 'Connect card', 'connect_card', true),
  ('00000000-0000-0000-0000-0000000000a3', 'Membership', 'membership_request', true),
  ('00000000-0000-0000-0000-0000000000a4', 'Inactive', 'new_contact', false),
  ('00000000-0000-0000-0000-0000000000a5', 'First check-in', 'first_checkin', true),
  ('00000000-0000-0000-0000-0000000000a6', 'No steps', 'new_contact', true);
INSERT INTO public.workflow_steps (workflow_id, name, sort_order, assignee_user_id, assignee_role, due_after_days)
SELECT id, 'Call', 0, '00000000-0000-0000-0000-00000000e003', NULL, 2 FROM public.workflows WHERE id <> '00000000-0000-0000-0000-0000000000a6';
INSERT INTO public.workflow_steps (workflow_id, name, sort_order, assignee_user_id, assignee_role, due_after_days)
SELECT id, 'Coffee', 1, NULL, 'admin', 7 FROM public.workflows WHERE id <> '00000000-0000-0000-0000-0000000000a6';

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
-- Triggers (run as the table owner, the way real inserts arrive)
-- ---------------------------------------------------------------------------
-- The sign-ups above happened before any workflow existed, so they opened
-- nothing. An admin "Add contact" now must open exactly one card: on the
-- active new-contact workflow, not the inactive one, not the one without
-- steps. (Bulk imports deliberately open none; see rls-import.sql.)
INSERT INTO public.contacts (first_name, last_name, email, contact_type, source)
VALUES ('Man', 'Ual', 'manual@test.local', 'visitor', 'manual');
SELECT pg_temp.check('a new contact opened a card on the active workflow only',
  (SELECT count(*) FROM public.workflow_cards WHERE workflow_id = '00000000-0000-0000-0000-0000000000a1') = 1
  AND (SELECT count(*) FROM public.workflow_cards WHERE workflow_id IN ('00000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000a6')) = 0);
SELECT pg_temp.check('cards start at step 1 with its assignee and a due date',
  (SELECT bool_and(s.sort_order = 0 AND c.assignee_user_id = '00000000-0000-0000-0000-00000000e003' AND c.due_at > now() + interval '47 hours' AND c.status = 'open')
   FROM public.workflow_cards c JOIN public.workflow_steps s ON s.id = c.current_step_id));

-- connect card from the website (anon insert path)
SELECT pg_temp.as_anon();
INSERT INTO public.contacts (first_name, last_name, email, contact_type, source)
VALUES ('Vis', 'Itor', 'visitor@test.local', 'visitor', 'connect_card');
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a connect card opened both the new-contact and connect-card cards',
  (SELECT count(*) FROM public.workflow_cards c JOIN public.contacts k ON k.id = c.contact_id WHERE k.email = 'visitor@test.local') = 2);

-- duplicate insert (dedupe trigger merges) must not open a second card
INSERT INTO public.contacts (first_name, email, contact_type, source) VALUES ('Vis again', 'visitor@test.local', 'visitor', 'connect_card');
SELECT pg_temp.check('a merged duplicate does not open another card',
  (SELECT count(*) FROM public.workflow_cards c JOIN public.contacts k ON k.id = c.contact_id WHERE k.email = 'visitor@test.local') = 2);

-- membership request → card on the member's contact
INSERT INTO public.membership_requests (user_id, requested_status) VALUES ('00000000-0000-0000-0000-00000000e004', 'member_pending');
SELECT pg_temp.check('a membership request opened a card on Pat''s contact',
  EXISTS (SELECT 1 FROM public.workflow_cards c JOIN public.contacts k ON k.id = c.contact_id
          WHERE c.workflow_id = '00000000-0000-0000-0000-0000000000a3' AND lower(k.email) = 'pat@test.local'));

-- first check-in → card on the household's primary adult
INSERT INTO public.households (id, name) VALUES ('00000000-0000-0000-0000-0000000000f1', 'Checkin family');
INSERT INTO public.household_members (id, household_id, first_name, last_name, member_kind, is_primary, email)
VALUES ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f1', 'Parent', 'Person', 'adult', true, 'parent@test.local'),
       ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f1', 'Kid', 'Person', 'child', false, NULL);
INSERT INTO public.checkin_rooms (id, name) VALUES ('00000000-0000-0000-0000-0000000000f4', 'Nursery');
INSERT INTO public.checkin_sessions (child_id, room_id, service_date, security_code)
VALUES ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f4', current_date, 'AB12');
SELECT pg_temp.check('first check-in created the parent contact and opened a card',
  EXISTS (SELECT 1 FROM public.workflow_cards c JOIN public.contacts k ON k.id = c.contact_id
          WHERE c.workflow_id = '00000000-0000-0000-0000-0000000000a5' AND k.email = 'parent@test.local' AND k.source = 'checkin'));
INSERT INTO public.checkin_sessions (child_id, room_id, service_date, security_code)
VALUES ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f4', current_date + 7, 'CD34');
SELECT pg_temp.check('a second check-in does not open another card',
  (SELECT count(*) FROM public.workflow_cards WHERE workflow_id = '00000000-0000-0000-0000-0000000000a5') = 1);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot read workflows', 'SELECT count(*) FROM public.workflows');
SELECT pg_temp.denied('anon cannot read cards', 'SELECT count(*) FROM public.workflow_cards');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e004');
SELECT pg_temp.check('member sees no workflows, steps or cards',
  (SELECT count(*) FROM public.workflows) = 0
  AND (SELECT count(*) FROM public.workflow_steps) = 0
  AND (SELECT count(*) FROM public.workflow_cards) = 0);
SELECT pg_temp.denied('member cannot create a workflow',
  $q$INSERT INTO public.workflows (name) VALUES ('hack')$q$);
SELECT pg_temp.denied('member cannot open a card',
  $q$INSERT INTO public.workflow_cards (workflow_id, contact_id) VALUES ('00000000-0000-0000-0000-0000000000a1', (SELECT id FROM public.contacts LIMIT 1))$q$);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e003');
SELECT pg_temp.check('leader sees every workflow and card', (SELECT count(*) FROM public.workflows) = 6 AND (SELECT count(*) FROM public.workflow_cards) = 6);
UPDATE public.workflow_cards SET status = 'completed', completed_at = now() WHERE workflow_id = '00000000-0000-0000-0000-0000000000a3';
SELECT pg_temp.check('leader completed a card', (SELECT status FROM public.workflow_cards WHERE workflow_id = '00000000-0000-0000-0000-0000000000a3') = 'completed');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e002');
INSERT INTO public.workflows (name, trigger_type) VALUES ('Admin made', 'manual');
SELECT pg_temp.check('admin created a workflow', EXISTS (SELECT 1 FROM public.workflows WHERE name = 'Admin made'));
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000e001');
DELETE FROM public.workflows WHERE name = 'Admin made';
SELECT pg_temp.check('owner deleted a workflow', NOT EXISTS (SELECT 1 FROM public.workflows WHERE name = 'Admin made'));

SELECT pg_temp.as_postgres();
SELECT 'All workflow checks passed' AS result;
ROLLBACK;
