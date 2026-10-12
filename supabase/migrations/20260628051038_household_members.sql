-- Household-first rebuild, Phase 1.
-- Introduces public.household_members as the single, login-optional person record
-- for BOTH adults and children. Children are migrated in (ids preserved) and the
-- old public.children table is replaced by a writable compatibility view so the
-- existing check-in / portal callers and RLS/storage policies keep working until
-- they are migrated in later phases.

-- ---------------------------------------------------------------------------
-- 1. household_members table
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.household_members (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id  uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  first_name    text,
  last_name     text,
  is_primary    boolean NOT NULL DEFAULT false,
  member_kind   text NOT NULL DEFAULT 'adult' CHECK (member_kind IN ('adult','child')),
  date_of_birth date,
  gender        text CHECK (gender IS NULL OR gender IN ('male','female')),
  email         text,
  phone         text,
  affiliation   public.affiliation_status NOT NULL DEFAULT 'visitor',
  profile_id    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  card_token    text,
  allergies     text,
  medical_notes text,
  special_notes text,
  photo_url     text,
  active        boolean NOT NULL DEFAULT true,
  created_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_household_members_household ON public.household_members(household_id);
CREATE INDEX IF NOT EXISTS idx_household_members_kind ON public.household_members(member_kind);
CREATE INDEX IF NOT EXISTS idx_household_members_last_name ON public.household_members(lower(last_name));
-- one member row per portal profile; one card per token
CREATE UNIQUE INDEX IF NOT EXISTS uq_household_members_profile ON public.household_members(profile_id) WHERE profile_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_household_members_card ON public.household_members(card_token) WHERE card_token IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Backfill from children (PRESERVE ids so existing child_id FKs stay valid)
-- ---------------------------------------------------------------------------
INSERT INTO public.household_members (
  id, household_id, first_name, last_name, member_kind, date_of_birth, gender,
  allergies, medical_notes, special_notes, photo_url, active, created_by, created_at, updated_at
)
SELECT
  c.id, c.household_id, c.first_name, c.last_name, 'child', c.date_of_birth, c.gender,
  c.allergies, c.medical_notes, c.special_notes, c.photo_url, c.active, c.created_by, c.created_at, c.updated_at
FROM public.children c
WHERE c.household_id IS NOT NULL
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Backfill adults from profiles that belong to a household
-- ---------------------------------------------------------------------------
INSERT INTO public.household_members (
  household_id, first_name, last_name, member_kind, date_of_birth,
  email, phone, affiliation, profile_id, created_at, updated_at
)
SELECT
  p.household_id, p.first_name, p.last_name, 'adult', p.date_of_birth,
  p.email, p.phone, p.affiliation, p.id, p.created_at, p.updated_at
FROM public.profiles p
WHERE p.household_id IS NOT NULL
  AND p.archived_at IS NULL
ON CONFLICT (profile_id) WHERE profile_id IS NOT NULL DO NOTHING;

-- mark one primary per household (prefer an adult, earliest created)
WITH ranked AS (
  SELECT id, household_id,
         row_number() OVER (
           PARTITION BY household_id
           ORDER BY (member_kind = 'adult') DESC, created_at ASC
         ) AS rn
  FROM public.household_members
)
UPDATE public.household_members m
SET is_primary = true
FROM ranked r
WHERE m.id = r.id AND r.rn = 1;

-- ---------------------------------------------------------------------------
-- 4. households: name + sort_name + primary_member_id, address now optional
-- ---------------------------------------------------------------------------
ALTER TABLE public.households
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS sort_name text,
  ADD COLUMN IF NOT EXISTS primary_member_id uuid REFERENCES public.household_members(id) ON DELETE SET NULL;

-- address is no longer required to exist; keep uniqueness only for real addresses
ALTER TABLE public.households ALTER COLUMN address_normalized DROP NOT NULL;
ALTER TABLE public.households ALTER COLUMN address_display DROP NOT NULL;
ALTER TABLE public.households DROP CONSTRAINT IF EXISTS households_address_normalized_key;
CREATE UNIQUE INDEX IF NOT EXISTS households_address_normalized_key
  ON public.households(address_normalized) WHERE address_normalized IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_households_sort_name ON public.households(sort_name);

-- ---------------------------------------------------------------------------
-- 5. recompute helper: primary_member_id + sort_name from current members
--    (writes households only -> no recursion with member triggers)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recompute_household_label(p_household uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_primary uuid;
  v_last text;
  v_first text;
BEGIN
  IF p_household IS NULL THEN RETURN; END IF;

  SELECT id, last_name, first_name
    INTO v_primary, v_last, v_first
  FROM public.household_members
  WHERE household_id = p_household
  ORDER BY is_primary DESC, (member_kind = 'adult') DESC, created_at ASC
  LIMIT 1;

  UPDATE public.households
  SET primary_member_id = v_primary,
      sort_name = CASE
        WHEN v_primary IS NULL THEN NULL
        ELSE lower(trim(coalesce(v_last,'') || ', ' || coalesce(v_first,'')))
      END,
      updated_at = now()
  WHERE id = p_household;
END;
$$;

CREATE OR REPLACE FUNCTION public.household_members_after_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recompute_household_label(OLD.household_id);
    RETURN OLD;
  END IF;
  PERFORM public.recompute_household_label(NEW.household_id);
  IF TG_OP = 'UPDATE' AND NEW.household_id IS DISTINCT FROM OLD.household_id THEN
    PERFORM public.recompute_household_label(OLD.household_id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_household_members_after_change
  AFTER INSERT OR UPDATE OR DELETE ON public.household_members
  FOR EACH ROW EXECUTE FUNCTION public.household_members_after_change();

CREATE TRIGGER touch_household_members BEFORE UPDATE ON public.household_members
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- backfill labels for every existing household
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.households LOOP
    PERFORM public.recompute_household_label(r.id);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 6. RLS on household_members (mirrors old children policies + adult access)
-- ---------------------------------------------------------------------------
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff manage household members" ON public.household_members
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Household manages its members" ON public.household_members
  FOR ALL TO authenticated
  USING (household_id IS NOT NULL AND household_id = public.current_household_id())
  WITH CHECK (household_id IS NOT NULL AND household_id = public.current_household_id());

-- ---------------------------------------------------------------------------
-- 7. Re-point the 5 child_id FKs from children -> household_members
--    (child rows kept their ids, so existing data stays valid)
-- ---------------------------------------------------------------------------
ALTER TABLE public.authorized_pickups DROP CONSTRAINT authorized_pickups_child_id_fkey,
  ADD CONSTRAINT authorized_pickups_child_id_fkey FOREIGN KEY (child_id)
    REFERENCES public.household_members(id) ON DELETE CASCADE;
ALTER TABLE public.restricted_pickups DROP CONSTRAINT restricted_pickups_child_id_fkey,
  ADD CONSTRAINT restricted_pickups_child_id_fkey FOREIGN KEY (child_id)
    REFERENCES public.household_members(id) ON DELETE CASCADE;
ALTER TABLE public.checkin_sessions DROP CONSTRAINT checkin_sessions_child_id_fkey,
  ADD CONSTRAINT checkin_sessions_child_id_fkey FOREIGN KEY (child_id)
    REFERENCES public.household_members(id) ON DELETE CASCADE;
ALTER TABLE public.child_parents DROP CONSTRAINT child_parents_child_id_fkey,
  ADD CONSTRAINT child_parents_child_id_fkey FOREIGN KEY (child_id)
    REFERENCES public.household_members(id) ON DELETE CASCADE;
ALTER TABLE public.child_link_requests DROP CONSTRAINT child_link_requests_child_id_fkey,
  ADD CONSTRAINT child_link_requests_child_id_fkey FOREIGN KEY (child_id)
    REFERENCES public.household_members(id) ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- 8. Replace children TABLE with a writable compatibility VIEW
--    Drop external policies that depend on the children relation first.
-- ---------------------------------------------------------------------------
DROP POLICY "Parents manage authorized pickups" ON public.authorized_pickups;
DROP POLICY "Parents view their sessions" ON public.checkin_sessions;
DROP POLICY "Household creates parent links" ON public.child_parents;
DROP POLICY "Parent or household sees own" ON public.child_parents;
DROP POLICY "Parents delete own child photos" ON storage.objects;
DROP POLICY "Parents read own child photos" ON storage.objects;
DROP POLICY "Parents update own child photos" ON storage.objects;
DROP POLICY "Parents write own child photos" ON storage.objects;

-- seed-parent-links trigger moves onto household_members (child inserts)
DROP TRIGGER IF EXISTS trg_children_seed_parent_links ON public.children;
DROP TABLE public.children;  -- drops its own RLS policies + touch trigger

CREATE VIEW public.children
WITH (security_invoker = true) AS
SELECT id, household_id, first_name, last_name, date_of_birth, photo_url,
       allergies, medical_notes, special_notes, active, created_by,
       created_at, updated_at, gender
FROM public.household_members
WHERE member_kind = 'child';

-- INSTEAD OF triggers so existing .from("children") writers keep working
CREATE OR REPLACE FUNCTION public.children_view_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  NEW.id := COALESCE(NEW.id, gen_random_uuid());
  INSERT INTO public.household_members (
    id, household_id, first_name, last_name, member_kind, date_of_birth, gender,
    photo_url, allergies, medical_notes, special_notes, active, created_by, affiliation
  ) VALUES (
    NEW.id, NEW.household_id, NEW.first_name, NEW.last_name, 'child', NEW.date_of_birth, NEW.gender,
    NEW.photo_url, NEW.allergies, NEW.medical_notes, NEW.special_notes, COALESCE(NEW.active, true), NEW.created_by, 'visitor'
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.children_view_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  UPDATE public.household_members SET
    household_id = NEW.household_id,
    first_name = NEW.first_name,
    last_name = NEW.last_name,
    date_of_birth = NEW.date_of_birth,
    gender = NEW.gender,
    photo_url = NEW.photo_url,
    allergies = NEW.allergies,
    medical_notes = NEW.medical_notes,
    special_notes = NEW.special_notes,
    active = NEW.active,
    created_by = NEW.created_by
  WHERE id = OLD.id AND member_kind = 'child';
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.children_view_delete()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  DELETE FROM public.household_members WHERE id = OLD.id AND member_kind = 'child';
  RETURN OLD;
END;
$$;

CREATE TRIGGER children_view_insert INSTEAD OF INSERT ON public.children
  FOR EACH ROW EXECUTE FUNCTION public.children_view_insert();
CREATE TRIGGER children_view_update INSTEAD OF UPDATE ON public.children
  FOR EACH ROW EXECUTE FUNCTION public.children_view_update();
CREATE TRIGGER children_view_delete INSTEAD OF DELETE ON public.children
  FOR EACH ROW EXECUTE FUNCTION public.children_view_delete();

-- Recreate the external policies (definitions unchanged; now resolve the view)
CREATE POLICY "Parents manage authorized pickups" ON public.authorized_pickups
  FOR ALL TO authenticated
  USING (child_id IN (SELECT id FROM public.children WHERE household_id = public.current_household_id()))
  WITH CHECK (child_id IN (SELECT id FROM public.children WHERE household_id = public.current_household_id()));

CREATE POLICY "Parents view their sessions" ON public.checkin_sessions
  FOR SELECT TO authenticated
  USING (child_id IN (SELECT id FROM public.children WHERE household_id = public.current_household_id()));

CREATE POLICY "Household creates parent links" ON public.child_parents
  FOR INSERT TO authenticated
  WITH CHECK (requested_by = auth.uid()
    AND child_id IN (SELECT id FROM public.children WHERE household_id = public.current_household_id()));

CREATE POLICY "Parent or household sees own" ON public.child_parents
  FOR SELECT TO authenticated
  USING (parent_id = auth.uid()
    OR child_id IN (SELECT id FROM public.children WHERE household_id = public.current_household_id()));

CREATE POLICY "Parents read own child photos" ON storage.objects
  FOR SELECT USING (bucket_id = 'child-photos'
    AND (storage.foldername(name))[1]::uuid IN (SELECT id FROM public.children WHERE household_id = public.current_household_id()));
CREATE POLICY "Parents write own child photos" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'child-photos'
    AND (storage.foldername(name))[1]::uuid IN (SELECT id FROM public.children WHERE household_id = public.current_household_id()));
CREATE POLICY "Parents update own child photos" ON storage.objects
  FOR UPDATE USING (bucket_id = 'child-photos'
    AND (storage.foldername(name))[1]::uuid IN (SELECT id FROM public.children WHERE household_id = public.current_household_id()));
CREATE POLICY "Parents delete own child photos" ON storage.objects
  FOR DELETE USING (bucket_id = 'child-photos'
    AND (storage.foldername(name))[1]::uuid IN (SELECT id FROM public.children WHERE household_id = public.current_household_id()));

-- ---------------------------------------------------------------------------
-- 9. Re-home the seed-parent-links trigger onto household_members
--    (links the child to portal-login adults in the same household)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.children_seed_parent_links()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  IF NEW.member_kind <> 'child' OR NEW.household_id IS NULL THEN RETURN NEW; END IF;

  IF NEW.created_by IS NOT NULL THEN
    INSERT INTO public.child_parents (child_id, parent_id, status, relationship, requested_by, confirmed_by)
    VALUES (NEW.id, NEW.created_by, 'confirmed', NULL, NEW.created_by, NEW.created_by)
    ON CONFLICT (child_id, parent_id) DO NOTHING;
  END IF;

  FOR r IN
    SELECT profile_id AS id FROM public.household_members
    WHERE household_id = NEW.household_id
      AND member_kind = 'adult'
      AND profile_id IS NOT NULL
      AND (NEW.created_by IS NULL OR profile_id <> NEW.created_by)
  LOOP
    INSERT INTO public.child_parents (child_id, parent_id, status, requested_by)
    VALUES (NEW.id, r.id, 'pending', NEW.created_by)
    ON CONFLICT (child_id, parent_id) DO NOTHING;
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_household_members_seed_parent_links
  AFTER INSERT ON public.household_members
  FOR EACH ROW EXECUTE FUNCTION public.children_seed_parent_links();

-- ---------------------------------------------------------------------------
-- 10. Mirror auth profiles into household_members (adult rows) on signup/update
--     so portal members appear in the unified model automatically.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.profiles_sync_member()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.household_id IS NULL THEN
    -- profile detached from any household: drop its mirrored member row
    DELETE FROM public.household_members WHERE profile_id = NEW.id;
    RETURN NEW;
  END IF;

  INSERT INTO public.household_members (
    household_id, first_name, last_name, member_kind, date_of_birth,
    email, phone, affiliation, profile_id
  ) VALUES (
    NEW.household_id, NEW.first_name, NEW.last_name, 'adult', NEW.date_of_birth,
    NEW.email, NEW.phone, NEW.affiliation, NEW.id
  )
  ON CONFLICT (profile_id) WHERE profile_id IS NOT NULL
  DO UPDATE SET
    household_id = EXCLUDED.household_id,
    first_name = EXCLUDED.first_name,
    last_name = EXCLUDED.last_name,
    date_of_birth = EXCLUDED.date_of_birth,
    email = EXCLUDED.email,
    phone = EXCLUDED.phone,
    affiliation = EXCLUDED.affiliation;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_sync_member
  AFTER INSERT OR UPDATE OF household_id, first_name, last_name, email, phone, affiliation, date_of_birth
  ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_sync_member();
