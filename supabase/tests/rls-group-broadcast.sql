-- Group announcements and group-owned events.
--
-- The promise: a group leader gets a voice INSIDE their own group and nowhere
-- else. The dangerous failure is not that a leader sees too little — it is a
-- leader who can reach the whole church, or read another group's room. Both are
-- asserted here, including the edit path, which is the one people forget.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  ('00000000-0000-0000-0000-00000000da01', '00000000-0000-0000-0000-000000000000', 'gadmin@test.local', 'authenticated', 'authenticated', '{"first_name":"Ada","last_name":"Admin"}',   now(), now()),
  ('00000000-0000-0000-0000-00000000da02', '00000000-0000-0000-0000-000000000000', 'glead1@test.local', 'authenticated', 'authenticated', '{"first_name":"Lena","last_name":"One"}',   now(), now()),
  ('00000000-0000-0000-0000-00000000da03', '00000000-0000-0000-0000-000000000000', 'glead2@test.local', 'authenticated', 'authenticated', '{"first_name":"Leo","last_name":"Two"}',    now(), now()),
  ('00000000-0000-0000-0000-00000000da04', '00000000-0000-0000-0000-000000000000', 'gmem1@test.local',  'authenticated', 'authenticated', '{"first_name":"Mia","last_name":"Member"}', now(), now()),
  ('00000000-0000-0000-0000-00000000da05', '00000000-0000-0000-0000-000000000000', 'gout@test.local',   'authenticated', 'authenticated', '{"first_name":"Otto","last_name":"Outside"}', now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'g%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-00000000da01', 'admin');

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

SELECT pg_temp.as_postgres();
INSERT INTO public.groups (id, name, slug) VALUES
  ('00000000-0000-0000-0000-00000000db01', 'Tuesday small group', 'tuesday'),
  ('00000000-0000-0000-0000-00000000db02', 'Thursday small group', 'thursday');
INSERT INTO public.group_members (group_id, person_id, role, status) VALUES
  ('00000000-0000-0000-0000-00000000db01', '00000000-0000-0000-0000-00000000da02', 'leader', 'active'),
  ('00000000-0000-0000-0000-00000000db01', '00000000-0000-0000-0000-00000000da04', 'member', 'active'),
  ('00000000-0000-0000-0000-00000000db02', '00000000-0000-0000-0000-00000000da03', 'leader', 'active');

-- ===========================================================================
-- PART ONE: a leader's reach stops at their own group.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da02');  -- leader of Tuesday
INSERT INTO public.announcements (id, title, body_html, group_id, audience_type, audience_group_ids)
VALUES ('00000000-0000-0000-0000-00000000dc01', 'Bring a dessert', '<p>Please</p>',
        '00000000-0000-0000-0000-00000000db01', 'groups',
        ARRAY['00000000-0000-0000-0000-00000000db01']::uuid[]);
SELECT pg_temp.check('a group leader can post to their own group',
  (SELECT count(*) FROM public.announcements
    WHERE id = '00000000-0000-0000-0000-00000000dc01') = 1);

SELECT pg_temp.denied('A LEADER CANNOT BROADCAST TO THE WHOLE CHURCH',
  'INSERT INTO public.announcements (title, body_html, group_id, audience_type)
     VALUES (''Everyone!'', ''<p>x</p>'', ''00000000-0000-0000-0000-00000000db01'', ''everyone'')');

SELECT pg_temp.denied('…nor to a group they do not lead',
  'INSERT INTO public.announcements (title, body_html, group_id, audience_type, audience_group_ids)
     VALUES (''Hello Thursday'', ''<p>x</p>'', ''00000000-0000-0000-0000-00000000db02'', ''groups'',
             ARRAY[''00000000-0000-0000-0000-00000000db02'']::uuid[])');

SELECT pg_temp.denied('…nor slip a second group into the audience',
  'INSERT INTO public.announcements (title, body_html, group_id, audience_type, audience_group_ids)
     VALUES (''Both'', ''<p>x</p>'', ''00000000-0000-0000-0000-00000000db01'', ''groups'',
             ARRAY[''00000000-0000-0000-0000-00000000db01'',
                   ''00000000-0000-0000-0000-00000000db02'']::uuid[])');

SELECT pg_temp.denied('…nor target an app role',
  'INSERT INTO public.announcements (title, body_html, group_id, audience_type, audience_group_ids, audience_roles)
     VALUES (''Staff only'', ''<p>x</p>'', ''00000000-0000-0000-0000-00000000db01'', ''groups'',
             ARRAY[''00000000-0000-0000-0000-00000000db01'']::uuid[], ARRAY[''admin''])');

SELECT pg_temp.denied('…nor post an announcement owned by no group at all',
  'INSERT INTO public.announcements (title, body_html, audience_type)
     VALUES (''Orphan'', ''<p>x</p>'', ''everyone'')');

-- The edit path is the one people forget: a leader must not be able to widen
-- an announcement after it is written.
-- The WITH CHECK refuses this outright rather than quietly updating no rows,
-- so the leader gets an error instead of wondering why nothing happened.
SELECT pg_temp.denied('A LEADER CANNOT EDIT THEIR WAY TO A CHURCH-WIDE BROADCAST',
  'UPDATE public.announcements SET audience_type = ''everyone'', audience_group_ids = ''{}''
     WHERE id = ''00000000-0000-0000-0000-00000000dc01''');
SELECT pg_temp.denied('…nor widen the audience to a second group',
  'UPDATE public.announcements
      SET audience_group_ids = ARRAY[''00000000-0000-0000-0000-00000000db01'',
                                     ''00000000-0000-0000-0000-00000000db02'']::uuid[]
     WHERE id = ''00000000-0000-0000-0000-00000000dc01''');
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('…and the announcement is untouched',
  (SELECT audience_type FROM public.announcements
    WHERE id = '00000000-0000-0000-0000-00000000dc01') = 'groups');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da03');  -- leader of Thursday
UPDATE public.announcements SET title = 'Hijacked'
 WHERE id = '00000000-0000-0000-0000-00000000dc01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('another group''s leader cannot edit it',
  (SELECT title FROM public.announcements
    WHERE id = '00000000-0000-0000-0000-00000000dc01') = 'Bring a dessert');

-- ===========================================================================
-- PART TWO: who reads it.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da04');  -- member of Tuesday
SELECT pg_temp.check('a member of the group receives it',
  (SELECT count(*) FROM public.announcements
    WHERE id = '00000000-0000-0000-0000-00000000dc01') = 1);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da05');  -- in no group
SELECT pg_temp.check('somebody outside the group never sees it',
  (SELECT count(*) FROM public.announcements
    WHERE id = '00000000-0000-0000-0000-00000000dc01') = 0);
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da03');  -- other group's leader
SELECT pg_temp.check('another group''s leader never sees it either',
  (SELECT count(*) FROM public.announcements
    WHERE id = '00000000-0000-0000-0000-00000000dc01') = 0);
SELECT pg_temp.as_anon();
SELECT pg_temp.check('and it is not public',
  (SELECT count(*) FROM public.announcements
    WHERE id = '00000000-0000-0000-0000-00000000dc01') = 0);

-- ===========================================================================
-- PART THREE: group-owned events.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da02');
INSERT INTO public.events (id, title, starts_at, group_id, published, is_service)
VALUES ('00000000-0000-0000-0000-00000000dd01', 'Tuesday at Lena''s', now() + interval '3 days',
        '00000000-0000-0000-0000-00000000db01', false, false);
SELECT pg_temp.check('a leader can put an event on their group''s calendar',
  (SELECT count(*) FROM public.events
    WHERE id = '00000000-0000-0000-0000-00000000dd01') = 1);

SELECT pg_temp.denied('A LEADER CANNOT PUT IT ON THE PUBLIC CHURCH CALENDAR',
  'INSERT INTO public.events (title, starts_at, group_id, published)
     VALUES (''Public!'', now(), ''00000000-0000-0000-0000-00000000db01'', true)');
SELECT pg_temp.denied('…nor dress a group meeting up as a Sunday service',
  'INSERT INTO public.events (title, starts_at, group_id, published, is_service)
     VALUES (''Service'', now(), ''00000000-0000-0000-0000-00000000db01'', false, true)');
SELECT pg_temp.denied('…nor create an event owned by nobody',
  'INSERT INTO public.events (title, starts_at, published)
     VALUES (''Orphan'', now(), false)');

SELECT pg_temp.denied('…and cannot publish it afterwards either',
  'UPDATE public.events SET published = true
     WHERE id = ''00000000-0000-0000-0000-00000000dd01''');
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('…so it stays off the public calendar',
  (SELECT published FROM public.events
    WHERE id = '00000000-0000-0000-0000-00000000dd01') = false);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da04');
SELECT pg_temp.check('a group member sees their group''s unpublished event',
  (SELECT count(*) FROM public.events
    WHERE id = '00000000-0000-0000-0000-00000000dd01') = 1);
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da05');
SELECT pg_temp.check('somebody outside the group does not',
  (SELECT count(*) FROM public.events
    WHERE id = '00000000-0000-0000-0000-00000000dd01') = 0);
SELECT pg_temp.as_anon();
SELECT pg_temp.check('and the public calendar does not carry it',
  (SELECT count(*) FROM public.events
    WHERE id = '00000000-0000-0000-0000-00000000dd01') = 0);

-- ===========================================================================
-- PART FOUR: RSVPs.
-- ===========================================================================
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da04');  -- member
INSERT INTO public.event_rsvps (event_id, person_id, response, guests)
VALUES ('00000000-0000-0000-0000-00000000dd01', '00000000-0000-0000-0000-00000000da04', 'yes', 2);
SELECT pg_temp.check('a member can say they are coming, and bring people',
  (SELECT guests FROM public.event_rsvps
    WHERE event_id = '00000000-0000-0000-0000-00000000dd01'
      AND person_id = '00000000-0000-0000-0000-00000000da04') = 2);

SELECT pg_temp.denied('answering twice for the same event is refused, not silently doubled',
  'INSERT INTO public.event_rsvps (event_id, person_id, response)
     VALUES (''00000000-0000-0000-0000-00000000dd01'', ''00000000-0000-0000-0000-00000000da04'', ''no'')');
UPDATE public.event_rsvps SET response = 'no'
 WHERE event_id = '00000000-0000-0000-0000-00000000dd01'
   AND person_id = '00000000-0000-0000-0000-00000000da04';
SELECT pg_temp.check('changing your mind updates the one answer',
  (SELECT response FROM public.event_rsvps
    WHERE event_id = '00000000-0000-0000-0000-00000000dd01'
      AND person_id = '00000000-0000-0000-0000-00000000da04') = 'no');

SELECT pg_temp.denied('nobody can RSVP on somebody else''s behalf',
  'INSERT INTO public.event_rsvps (event_id, person_id)
     VALUES (''00000000-0000-0000-0000-00000000dd01'', ''00000000-0000-0000-0000-00000000da05'')');
SELECT pg_temp.denied('a nonsense guest count is refused',
  'UPDATE public.event_rsvps SET guests = -1
     WHERE person_id = ''00000000-0000-0000-0000-00000000da04''');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da05');  -- outside the group
SELECT pg_temp.denied('somebody outside the group cannot RSVP to its event',
  'INSERT INTO public.event_rsvps (event_id, person_id)
     VALUES (''00000000-0000-0000-0000-00000000dd01'', ''00000000-0000-0000-0000-00000000da05'')');
SELECT pg_temp.check('…and cannot see who is coming',
  (SELECT count(*) FROM public.event_rsvps
    WHERE event_id = '00000000-0000-0000-0000-00000000dd01') = 0);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da02');  -- the leader
SELECT pg_temp.check('the leader sees the list, because somebody has to bring the chairs',
  (SELECT count(*) FROM public.event_rsvps
    WHERE event_id = '00000000-0000-0000-0000-00000000dd01') = 1);
DELETE FROM public.event_rsvps WHERE event_id = '00000000-0000-0000-0000-00000000dd01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('and can strike a stale answer off it',
  (SELECT count(*) FROM public.event_rsvps
    WHERE event_id = '00000000-0000-0000-0000-00000000dd01') = 0);

SELECT pg_temp.as_anon();
SELECT pg_temp.denied('anon cannot read RSVPs at all',
  'SELECT count(*) FROM public.event_rsvps');

SELECT pg_temp.as_postgres();
ROLLBACK;
