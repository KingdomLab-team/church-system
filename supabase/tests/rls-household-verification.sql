-- SEC-02. The audit's attack, reproduced and then closed.
--
-- An ordinary member typed a neighbour's street address into their own profile.
-- The address trigger matched it to that family's household, and household
-- membership is what every family policy trusts, so they could read the child's
-- medical notes and change them.
--
-- The rule now: reaching a household that CONTAINS CHILDREN needs a person to
-- have confirmed the link. A household of adults still works on an address
-- match, which is the owner's deliberate trade and is asserted here too so
-- nobody "tightens" it by accident and breaks ordinary families.
--
-- Note the apartment case. normalize_address() uses line1/city/state/postal and
-- drops line 2, so every flat in a block normalizes identically. That is the
-- realistic version of this attack and it gets its own check.
BEGIN;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at)
VALUES
  -- The family being attacked.
  ('00000000-0000-0000-0000-00000000da01', '00000000-0000-0000-0000-000000000000', 'dparent@test.local',   'authenticated', 'authenticated', '{"first_name":"Pat","last_name":"Parent"}',   now(), now()),
  -- An unrelated member who will type their address.
  ('00000000-0000-0000-0000-00000000da02', '00000000-0000-0000-0000-000000000000', 'dstranger@test.local', 'authenticated', 'authenticated', '{"first_name":"Sam","last_name":"Stranger"}', now(), now()),
  -- A genuine co-resident: same block, different flat, no children anywhere.
  ('00000000-0000-0000-0000-00000000da03', '00000000-0000-0000-0000-000000000000', 'dflatmate@test.local', 'authenticated', 'authenticated', '{"first_name":"Lee","last_name":"Flatmate"}', now(), now()),
  ('00000000-0000-0000-0000-00000000da04', '00000000-0000-0000-0000-000000000000', 'dflatmate2@test.local','authenticated', 'authenticated', '{"first_name":"Kit","last_name":"Flatmate"}', now(), now()),
  ('00000000-0000-0000-0000-00000000da05', '00000000-0000-0000-0000-000000000000', 'dadmin@test.local',    'authenticated', 'authenticated', '{"first_name":"Ada","last_name":"Admin"}',    now(), now());
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT id, email, raw_user_meta_data->>'first_name', raw_user_meta_data->>'last_name'
FROM auth.users WHERE email LIKE 'd%@test.local' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role)
VALUES ('00000000-0000-0000-0000-00000000da05', 'admin');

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
CREATE OR REPLACE FUNCTION pg_temp.denied(_label text, _sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
    RAISE EXCEPTION 'RLS CHECK FAILED: % (statement was allowed)', _label;
  EXCEPTION WHEN insufficient_privilege OR undefined_function THEN
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

-- A SECURITY DEFINER function that refuses with its own RAISE is a different
-- thing from a privilege denial. Match the message so an unrelated error in the
-- function body cannot pass as a refusal.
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
-- The family: a parent at 10 Oak Street, Flat 1, with one child.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
UPDATE public.profiles
SET home_address_line1 = '10 Oak Street', home_address_line2 = 'Flat 1',
    home_city = 'Springfield', home_state = 'IL', home_postal_code = '62704'
WHERE id = '00000000-0000-0000-0000-00000000da01';

INSERT INTO public.household_members
  (id, household_id, first_name, last_name, member_kind, medical_notes, allergies)
SELECT '00000000-0000-0000-0000-00000000db01', household_id, 'Robin', 'Parent', 'child',
       'Carries an inhaler', 'Peanuts'
FROM public.profiles WHERE id = '00000000-0000-0000-0000-00000000da01';

SELECT pg_temp.check('the family is set up: parent has a household with a child on it',
  (SELECT public.household_has_children(household_id) FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000da01'));

-- ---------------------------------------------------------------------------
-- The attack: an unrelated member types the same street address.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da02');
SELECT pg_temp.check('before anything, the stranger sees no children',
  (SELECT count(*) FROM public.children) = 0);

UPDATE public.profiles
SET home_address_line1 = '10 Oak Street', home_address_line2 = 'Flat 9',
    home_city = 'Springfield', home_state = 'IL', home_postal_code = '62704'
WHERE id = '00000000-0000-0000-0000-00000000da02';

-- The address match still happens. That is fine and useful for staff; it is the
-- trust placed in it that was wrong.
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('the address match still groups them — apartment line 2 is dropped, as before',
  (SELECT household_id FROM public.profiles WHERE id = '00000000-0000-0000-0000-00000000da02')
  = (SELECT household_id FROM public.profiles WHERE id = '00000000-0000-0000-0000-00000000da01'));
SELECT pg_temp.check('...but the link is not confirmed by anybody',
  (SELECT household_verified_at FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000da02') IS NULL);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da02');
SELECT pg_temp.check('an address match does NOT open another family''s household',
  public.current_household_id() IS NULL);
SELECT pg_temp.check('the stranger still cannot see the child',
  (SELECT count(*) FROM public.children) = 0);
SELECT pg_temp.check('the stranger cannot read the child''s medical notes',
  (SELECT count(*) FROM public.household_members
    WHERE id = '00000000-0000-0000-0000-00000000db01') = 0);

-- Writing is the half that frightens people: medical notes and pickup lists.
UPDATE public.household_members SET medical_notes = 'No inhaler needed'
  WHERE id = '00000000-0000-0000-0000-00000000db01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('the stranger cannot rewrite the child''s medical notes',
  (SELECT medical_notes FROM public.household_members
    WHERE id = '00000000-0000-0000-0000-00000000db01') = 'Carries an inhaler');

-- ---------------------------------------------------------------------------
-- The stamp is server-owned. Self-verifying would be the same bug in a hat.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da02');
UPDATE public.profiles SET household_verified_at = now()
  WHERE id = '00000000-0000-0000-0000-00000000da02';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a member cannot confirm their own household link',
  (SELECT household_verified_at FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000da02') IS NULL);

-- Nor skip the address trigger by assigning a household outright.
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da03');
UPDATE public.profiles
SET household_id = (SELECT household_id FROM public.profiles WHERE id = '00000000-0000-0000-0000-00000000da01')
WHERE id = '00000000-0000-0000-0000-00000000da03';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('a member cannot assign themselves a household directly',
  (SELECT household_id FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000da03') IS NULL);

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da03');
SELECT pg_temp.refused('a member cannot call the staff confirmation function',
  'SELECT public.verify_household_membership(''00000000-0000-0000-0000-00000000da02'')',
  'Only staff');

-- ---------------------------------------------------------------------------
-- Staff confirm, and the family works. A gate that never opens is not a fix.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da05');
SELECT public.verify_household_membership('00000000-0000-0000-0000-00000000da01');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da01');
SELECT pg_temp.check('a confirmed parent reaches their own household',
  public.current_household_id() IS NOT NULL);
SELECT pg_temp.check('a confirmed parent sees their own child',
  (SELECT count(*) FROM public.children
    WHERE id = '00000000-0000-0000-0000-00000000db01') = 1);
UPDATE public.household_members SET medical_notes = 'Carries an inhaler; new dose'
  WHERE id = '00000000-0000-0000-0000-00000000db01';
SELECT pg_temp.check('a confirmed parent can update their own child''s medical notes',
  (SELECT medical_notes FROM public.household_members
    WHERE id = '00000000-0000-0000-0000-00000000db01') = 'Carries an inhaler; new dose');

-- ---------------------------------------------------------------------------
-- Moving house drops the confirmation. Otherwise: get verified once at a quiet
-- address, then edit your way into a family with children.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da01');
UPDATE public.profiles
SET home_address_line1 = '77 Elm Avenue', home_city = 'Springfield',
    home_state = 'IL', home_postal_code = '62704'
WHERE id = '00000000-0000-0000-0000-00000000da01';
SELECT pg_temp.as_postgres();
SELECT pg_temp.check('moving house drops the confirmation',
  (SELECT household_verified_at FROM public.profiles
    WHERE id = '00000000-0000-0000-0000-00000000da01') IS NULL);

-- ---------------------------------------------------------------------------
-- The owner's trade, asserted so nobody breaks it by accident: a household with
-- NO children still works on an address match alone.
-- ---------------------------------------------------------------------------
SELECT pg_temp.as_postgres();
UPDATE public.profiles
SET home_address_line1 = '5 Beech Lane', home_city = 'Springfield',
    home_state = 'IL', home_postal_code = '62704'
WHERE id IN ('00000000-0000-0000-0000-00000000da03', '00000000-0000-0000-0000-00000000da04');

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da03');
SELECT pg_temp.check('a childless household still works on an address match — no new friction for ordinary members',
  public.current_household_id() IS NOT NULL);

-- …until a child appears on it, at which point the gate closes on every
-- unconfirmed adult, including ones who were working a moment ago.
SELECT pg_temp.as_postgres();
INSERT INTO public.household_members (household_id, first_name, last_name, member_kind)
SELECT household_id, 'Ash', 'Flatmate', 'child'
FROM public.profiles WHERE id = '00000000-0000-0000-0000-00000000da04';

SELECT pg_temp.as_user('00000000-0000-0000-0000-00000000da03');
SELECT pg_temp.check('adding a child closes the gate on an unconfirmed adult at that address',
  public.current_household_id() IS NULL);

ROLLBACK;
