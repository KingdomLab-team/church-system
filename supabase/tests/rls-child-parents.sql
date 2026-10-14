-- SEC-02b. A parent link is a key to a child, so its columns need guarding, not
-- just its row.
--
-- "Parent confirms own row" proves the row is yours (parent_id = auth.uid())
-- and then lets you write any column in it. So a real parent at the church,
-- holding a link to their own child, could repoint child_id at somebody else's
-- child and mark it confirmed. A confirmed link is what mobile check-in and the
-- child-photo endpoint trust, so that is pre-check-in of, and the photo,
-- allergies and date of birth of, any child in the church.
--
-- The insert policy had the twin problem: it checks the child is in your
-- verified household and says nothing about status, so a member could create a
-- link for somebody else that arrived already confirmed.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  -- A genuine parent, confirmed onto their own household.
  ('00000000-0000-0000-0000-00000000ea01', '00000000-0000-0000-0000-000000000000', 'eparent@test.local',  'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Parent"}',  now(), now()),
  -- Another family, whose child is the target.
  ('00000000-0000-0000-0000-00000000ea02', '00000000-0000-0000-0000-000000000000', 'eother@test.local',   'authenticated', 'authenticated', '{"first_name":"Oli","last_name":"Other"}',   now(), now()),
  -- Somebody the parent would like to name as a co-parent.
  ('00000000-0000-0000-0000-00000000ea03', '00000000-0000-0000-0000-000000000000', 'ecoparent@test.local','authenticated', 'authenticated', '{"first_name":"Cam","last_name":"Coparent"}', now(), now()),
  ('00000000-0000-0000-0000-00000000ea05', '00000000-0000-0000-0000-000000000000', 'eadmin@test.local',   'authenticated', 'authenticated', '{"first_name":"Ada","last_name":"Admin"}',   now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'e%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-00000000ea05', 'admin');

CREATE OR REPLACE FUNCTION pg_temp.as_user(_uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', _uid, 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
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
-- Refused either by a policy or by the guard's own error. Match the message
-- so an unrelated failure cannot pass as a refusal.
CREATE OR REPLACE FUNCTION pg_temp.refused(_label text, _sql text, _expect text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
    RAISE EXCEPTION 'RLS CHECK FAILED: % (statement was allowed)', _label;
  EXCEPTION WHEN raise_exception OR insufficient_privilege THEN
    IF position(_expect in SQLERRM) = 0 THEN
      RAISE EXCEPTION 'RLS CHECK FAILED: % (wrong error: %)', _label, SQLERRM;
    END IF;
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

-- ---------------------------------------------------------------------------
-- Two families at two addresses, each with one child. Both parents confirmed.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
UPDATE public.profiles
SET home_address_line1 = '1 Elm Road', home_city = 'Springfield', home_state = 'IL', home_postal_code = '62704'
WHERE id = '00000000-0000-0000-0000-00000000ea01';
UPDATE public.profiles
SET home_address_line1 = '99 Pine Lane', home_city = 'Springfield', home_state = 'IL', home_postal_code = '62704'
WHERE id = '00000000-0000-0000-0000-00000000ea02';

INSERT INTO public.household_members (id, household_id, first_name, last_name, member_kind)
SELECT '00000000-0000-0000-0000-00000000eb01', household_id, 'Robin', 'Parent', 'child'
FROM public.profiles WHERE id = '00000000-0000-0000-0000-00000000ea01';
INSERT INTO public.household_members (id, household_id, first_name, last_name, member_kind)
SELECT '00000000-0000-0000-0000-00000000eb02', household_id, 'Jamie', 'Other', 'child'
FROM public.profiles WHERE id = '00000000-0000-0000-0000-00000000ea02';

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea05');
SELECT public.verify_household_membership('00000000-0000-0000-0000-00000000ea01');
SELECT public.verify_household_membership('00000000-0000-0000-0000-00000000ea02');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea01');
SELECT pg_temp.check('baseline: the confirmed parent reaches their own household',
  public.current_household_id() IS NOT NULL);

-- ---------------------------------------------------------------------------
-- Ordinary use still works: name a co-parent for your own child.
-- ---------------------------------------------------------------------------
INSERT INTO public.child_parents (id, child_id, parent_id, requested_by, status)
VALUES ('00000000-0000-0000-0000-00000000ec01', '00000000-0000-0000-0000-00000000eb01',
        '00000000-0000-0000-0000-00000000ea03', '00000000-0000-0000-0000-00000000ea01', 'confirmed');
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a member can propose a co-parent for their own child...',
  EXISTS (SELECT 1 FROM public.child_parents WHERE id = '00000000-0000-0000-0000-00000000ec01'));
SELECT pg_temp.check('...but a link for somebody else always starts pending, whatever was asked for',
  (SELECT status FROM public.child_parents WHERE id = '00000000-0000-0000-0000-00000000ec01') = 'pending');

-- The named co-parent confirms their own pending link. This is the flow the
-- "Parent confirms own row" policy exists for, and it must keep working.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea03');
UPDATE public.child_parents SET status = 'confirmed'
  WHERE id = '00000000-0000-0000-0000-00000000ec01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('the named co-parent can confirm their own pending link',
  (SELECT status FROM public.child_parents WHERE id = '00000000-0000-0000-0000-00000000ec01') = 'confirmed');
SELECT pg_temp.check('...and the confirmation records who made it',
  (SELECT confirmed_by FROM public.child_parents WHERE id = '00000000-0000-0000-0000-00000000ec01')
  = '00000000-0000-0000-0000-00000000ea03');

-- ---------------------------------------------------------------------------
-- The attack: repoint your own link at another family's child.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea01');
INSERT INTO public.child_parents (id, child_id, parent_id, requested_by, status)
VALUES ('00000000-0000-0000-0000-00000000ec02', '00000000-0000-0000-0000-00000000eb01',
        '00000000-0000-0000-0000-00000000ea01', '00000000-0000-0000-0000-00000000ea01', 'pending');

SELECT pg_temp.refused('a parent cannot repoint their link at another family''s child',
  $q$UPDATE public.child_parents
     SET child_id = '00000000-0000-0000-0000-00000000eb02', status = 'confirmed'
     WHERE id = '00000000-0000-0000-0000-00000000ec02'$q$,
  'child_parents');
SELECT pg_temp.refused('a parent cannot hand their link to somebody else',
  $q$UPDATE public.child_parents
     SET parent_id = '00000000-0000-0000-0000-00000000ea02'
     WHERE id = '00000000-0000-0000-0000-00000000ec02'$q$,
  'child_parents');

SELECT pg_temp.as_postgres();
SELECT pg_temp.check('the other family''s child has no link to the attacker',
  NOT EXISTS (SELECT 1 FROM public.child_parents
    WHERE child_id = '00000000-0000-0000-0000-00000000eb02'
      AND parent_id = '00000000-0000-0000-0000-00000000ea01'));

-- A denied link must stay denied: re-confirming it yourself would make the
-- denial meaningless.
UPDATE public.child_parents SET status = 'denied'
  WHERE id = '00000000-0000-0000-0000-00000000ec01';
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea03');
SELECT pg_temp.refused('a denied link cannot be re-confirmed by the person it names',
  $q$UPDATE public.child_parents SET status = 'confirmed'
     WHERE id = '00000000-0000-0000-0000-00000000ec01'$q$,
  'child_parents');

-- ---------------------------------------------------------------------------
-- Staff keep full control: correcting a mistaken link is their job.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000ea05');
UPDATE public.child_parents
  SET child_id = '00000000-0000-0000-0000-00000000eb02', status = 'confirmed'
  WHERE id = '00000000-0000-0000-0000-00000000ec02';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('staff can correct a link, including which child it is for',
  (SELECT child_id FROM public.child_parents WHERE id = '00000000-0000-0000-0000-00000000ec02')
  = '00000000-0000-0000-0000-00000000eb02');

ROLLBACK;
