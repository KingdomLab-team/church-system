-- Multi-site campuses: scoping, and the promise that a single-campus church
-- cannot tell this shipped.
--
-- The two assertions the build prompt calls out by name:
--   * a campus-scoped staff member cannot read another campus's scoped rows;
--   * with no campuses in use (every campus_id NULL) the product behaves
--     EXACTLY as it did before — that is the whole flag-off guarantee, and it
--     is asserted here rather than assumed.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000ca01', '00000000-0000-0000-0000-000000000000', 'cadmin@test.local', 'authenticated', 'authenticated', '{"first_name":"Cam","last_name":"Admin"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000ca02', '00000000-0000-0000-0000-000000000000', 'cnorth@test.local', 'authenticated', 'authenticated', '{"first_name":"Nor","last_name":"North"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000ca03', '00000000-0000-0000-0000-000000000000', 'csouth@test.local', 'authenticated', 'authenticated', '{"first_name":"Sou","last_name":"South"}',  now(), now()),
  ('00000000-0000-0000-0000-00000000ca04', '00000000-0000-0000-0000-000000000000', 'cmem@test.local',   'authenticated', 'authenticated', '{"first_name":"Mel","last_name":"Member"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'c%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
  ('00000000-0000-0000-0000-00000000ca01', 'admin'),
  ('00000000-0000-0000-0000-00000000ca02', 'leader'),
  ('00000000-0000-0000-0000-00000000ca03', 'leader');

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

-- ===========================================================================
-- PART ONE: the flag-off guarantee.
-- No campuses exist, nothing is scoped. Everything must behave as before.
-- ===========================================================================
INSERT INTO public.events (id, title, starts_at, published)
VALUES ('00000000-0000-0000-0000-00000000cb01', 'Church-wide picnic', now() + interval '7 days', true);
INSERT INTO public.groups (id, name, slug, is_public)
VALUES ('00000000-0000-0000-0000-00000000cc01', 'Church-wide group', 'church-wide-group', true);
INSERT INTO public.checkin_rooms (id, name)
VALUES ('00000000-0000-0000-0000-00000000cd01', 'Nursery');

SELECT pg_temp.as_anon();
SELECT pg_temp.check('flag off: anon still reads a published event',
  (SELECT count(*) FROM public.events WHERE id = '00000000-0000-0000-0000-00000000cb01') = 1);
SELECT pg_temp.check('flag off: anon still reads a public group',
  (SELECT count(*) FROM public.groups WHERE id = '00000000-0000-0000-0000-00000000cc01') = 1);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca04');
SELECT pg_temp.check('flag off: a member still reads a church-wide event',
  (SELECT count(*) FROM public.events WHERE id = '00000000-0000-0000-0000-00000000cb01') = 1);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca02');
SELECT pg_temp.check('flag off: staff still read every event',
  (SELECT count(*) FROM public.events) >= 1);
SELECT pg_temp.check('flag off: staff still read every check-in room',
  (SELECT count(*) FROM public.checkin_rooms WHERE id = '00000000-0000-0000-0000-00000000cd01') = 1);
SELECT pg_temp.check('flag off: can_see_campus is trivially true for a church-wide row',
  public.can_see_campus('00000000-0000-0000-0000-00000000ca02', NULL));
SELECT pg_temp.check('flag off: nobody is campus-restricted',
  NOT public.is_campus_restricted('00000000-0000-0000-0000-00000000ca02'));

-- ===========================================================================
-- PART TWO: two campuses, one scoped staff member each.
-- ===========================================================================
SELECT pg_temp.as_postgres();
INSERT INTO public.campuses (id, name, slug) VALUES
  ('00000000-0000-0000-0000-00000000ce01', 'North Campus', 'north'),
  ('00000000-0000-0000-0000-00000000ce02', 'South Campus', 'south');

-- Nor is limited to North, Sou to South. Cam (admin) is limited to neither.
INSERT INTO public.staff_campuses (user_id, campus_id) VALUES
  ('00000000-0000-0000-0000-00000000ca02', '00000000-0000-0000-0000-00000000ce01'),
  ('00000000-0000-0000-0000-00000000ca03', '00000000-0000-0000-0000-00000000ce02');

INSERT INTO public.events (id, title, starts_at, published, campus_id) VALUES
  ('00000000-0000-0000-0000-00000000cb02', 'North only', now() + interval '8 days', true, '00000000-0000-0000-0000-00000000ce01'),
  ('00000000-0000-0000-0000-00000000cb03', 'South only', now() + interval '9 days', true, '00000000-0000-0000-0000-00000000ce02');
INSERT INTO public.groups (id, name, slug, is_public, campus_id) VALUES
  ('00000000-0000-0000-0000-00000000cc02', 'North group', 'north-group', true, '00000000-0000-0000-0000-00000000ce01'),
  ('00000000-0000-0000-0000-00000000cc03', 'South group', 'south-group', true, '00000000-0000-0000-0000-00000000ce02');
INSERT INTO public.checkin_rooms (id, name, campus_id) VALUES
  ('00000000-0000-0000-0000-00000000cd02', 'North nursery', '00000000-0000-0000-0000-00000000ce01'),
  ('00000000-0000-0000-0000-00000000cd03', 'South nursery', '00000000-0000-0000-0000-00000000ce02');
INSERT INTO public.announcements (id, title, body_html, campus_id, created_by) VALUES
  ('00000000-0000-0000-0000-00000000cf01', 'North notice', '<p>hi</p>', '00000000-0000-0000-0000-00000000ce01', '00000000-0000-0000-0000-00000000ca01'),
  ('00000000-0000-0000-0000-00000000cf02', 'South notice', '<p>hi</p>', '00000000-0000-0000-0000-00000000ce02', '00000000-0000-0000-0000-00000000ca01');
INSERT INTO public.volunteer_opportunities (id, title, starts_at, campus_id) VALUES
  ('00000000-0000-0000-0000-00000000d001', 'North serving', now() + interval '5 days', '00000000-0000-0000-0000-00000000ce01'),
  ('00000000-0000-0000-0000-00000000d002', 'South serving', now() + interval '5 days', '00000000-0000-0000-0000-00000000ce02');

-- THE assertion: a campus-scoped staff member cannot read another campus's rows.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca02');  -- North
SELECT pg_temp.check('a north-scoped staff member reads the north event',
  (SELECT count(*) FROM public.events WHERE id = '00000000-0000-0000-0000-00000000cb02') = 1);
SELECT pg_temp.check('a north-scoped staff member CANNOT read the south event',
  (SELECT count(*) FROM public.events WHERE id = '00000000-0000-0000-0000-00000000cb03') = 0);
SELECT pg_temp.check('…nor the south group',
  (SELECT count(*) FROM public.groups WHERE id = '00000000-0000-0000-0000-00000000cc03') = 0);
SELECT pg_temp.check('…nor the south check-in room',
  (SELECT count(*) FROM public.checkin_rooms WHERE id = '00000000-0000-0000-0000-00000000cd03') = 0);
SELECT pg_temp.check('…nor the south announcement',
  (SELECT count(*) FROM public.announcements WHERE id = '00000000-0000-0000-0000-00000000cf02') = 0);
SELECT pg_temp.check('…nor the south volunteer slot',
  (SELECT count(*) FROM public.volunteer_opportunities WHERE id = '00000000-0000-0000-0000-00000000d002') = 0);

-- Church-wide rows stay visible to a scoped staff member. This is the point of
-- "nullable means church-wide": scoping someone to North must not hide the
-- church's own picnic from them.
SELECT pg_temp.check('a scoped staff member still sees church-wide rows',
  (SELECT count(*) FROM public.events WHERE id = '00000000-0000-0000-0000-00000000cb01') = 1
  AND (SELECT count(*) FROM public.groups WHERE id = '00000000-0000-0000-0000-00000000cc01') = 1
  AND (SELECT count(*) FROM public.checkin_rooms WHERE id = '00000000-0000-0000-0000-00000000cd01') = 1);
SELECT pg_temp.check('they know they are restricted',
  public.is_campus_restricted('00000000-0000-0000-0000-00000000ca02'));

-- Writing is fenced too, not just reading.
SELECT pg_temp.denied('a north-scoped staff member cannot create a south event',
  'INSERT INTO public.events (title, starts_at, campus_id)
     VALUES (''Sneaky south'', now(), ''00000000-0000-0000-0000-00000000ce02'')');
UPDATE public.events SET title = 'Hijacked'
  WHERE id = '00000000-0000-0000-0000-00000000cb03';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a north-scoped staff member cannot edit a south event',
  (SELECT title FROM public.events WHERE id = '00000000-0000-0000-0000-00000000cb03') = 'South only');

-- The mirror image, so this is not an accident of ordering.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca03');  -- South
SELECT pg_temp.check('a south-scoped staff member reads the south event',
  (SELECT count(*) FROM public.events WHERE id = '00000000-0000-0000-0000-00000000cb03') = 1);
SELECT pg_temp.check('a south-scoped staff member CANNOT read the north event',
  (SELECT count(*) FROM public.events WHERE id = '00000000-0000-0000-0000-00000000cb02') = 0);

-- An unrestricted admin sees everything, which is the other of the two cases.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca01');
SELECT pg_temp.check('an all-campus admin reads both campuses',
  (SELECT count(*) FROM public.events
    WHERE id IN ('00000000-0000-0000-0000-00000000cb02','00000000-0000-0000-0000-00000000cb03')) = 2);
SELECT pg_temp.check('an all-campus admin is not restricted',
  NOT public.is_campus_restricted('00000000-0000-0000-0000-00000000ca01'));

-- A plain member is not campus-scoped at all: scoping is a STAFF concept, and
-- members must keep seeing the whole church's public life.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca04');
SELECT pg_temp.check('a member sees every campus''s public groups',
  (SELECT count(*) FROM public.groups
    WHERE id IN ('00000000-0000-0000-0000-00000000cc02','00000000-0000-0000-0000-00000000cc03')) = 2);

SELECT pg_temp.as_anon();
SELECT pg_temp.check('anon sees the campus list, to pick one on the public site',
  (SELECT count(*) FROM public.campuses) = 2);
SELECT pg_temp.denied('anon cannot read who is scoped to what',
  'SELECT * FROM public.staff_campuses');
SELECT pg_temp.denied('anon cannot invent a campus',
  'INSERT INTO public.campuses (name, slug) VALUES (''Fake'', ''fake'')');

-- ===========================================================================
-- PART THREE: giving stays church-wide.
-- ===========================================================================
SELECT pg_temp.as_postgres();
INSERT INTO public.donations (donor_name, amount_cents, campus_id)
VALUES ('North giver', 5000, '00000000-0000-0000-0000-00000000ce01');
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca03');  -- South-scoped
SELECT pg_temp.check('campus attribution on a gift does NOT fence who may see it',
  (SELECT count(*) FROM public.donations WHERE donor_name = 'North giver') = 1);

-- ===========================================================================
-- PART FOUR: scoping a person only ever narrows.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca02');
SELECT pg_temp.denied('a scoped staff member cannot widen their own access',
  'INSERT INTO public.staff_campuses (user_id, campus_id)
     VALUES (''00000000-0000-0000-0000-00000000ca02'', ''00000000-0000-0000-0000-00000000ce02'')');
DELETE FROM public.staff_campuses WHERE user_id = '00000000-0000-0000-0000-00000000ca02';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a scoped staff member cannot remove their own restriction',
  (SELECT count(*) FROM public.staff_campuses
    WHERE user_id = '00000000-0000-0000-0000-00000000ca02') = 1);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca01');
INSERT INTO public.staff_campuses (user_id, campus_id)
VALUES ('00000000-0000-0000-0000-00000000ca02', '00000000-0000-0000-0000-00000000ce02');
SELECT pg_temp.check('an admin can widen somebody''s scope',
  (SELECT count(*) FROM public.staff_campuses
    WHERE user_id = '00000000-0000-0000-0000-00000000ca02') = 2);
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ca02');
SELECT pg_temp.check('…and they can now see the second campus',
  (SELECT count(*) FROM public.events WHERE id = '00000000-0000-0000-0000-00000000cb03') = 1);

SELECT pg_temp.as_postgres();
ROLLBACK;
