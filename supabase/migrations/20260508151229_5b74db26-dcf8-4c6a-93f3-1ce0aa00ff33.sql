-- 1. DOB on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS share_dob_in_directory boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS staff_checkout_pin_hash text;

-- 2. checkin_sessions override flag
ALTER TABLE public.checkin_sessions
  ADD COLUMN IF NOT EXISTS override boolean NOT NULL DEFAULT false;

-- 3. child_parents table
CREATE TABLE IF NOT EXISTS public.child_parents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  parent_id uuid NOT NULL,
  relationship text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('confirmed','pending','denied')),
  requested_by uuid,
  confirmed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (child_id, parent_id)
);
ALTER TABLE public.child_parents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage child_parents" ON public.child_parents;
CREATE POLICY "Staff manage child_parents" ON public.child_parents
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Parent or household sees own" ON public.child_parents;
CREATE POLICY "Parent or household sees own" ON public.child_parents
  FOR SELECT TO authenticated USING (
    parent_id = auth.uid()
    OR child_id IN (SELECT id FROM public.children WHERE household_id = public.current_household_id())
  );

DROP POLICY IF EXISTS "Parent confirms own row" ON public.child_parents;
CREATE POLICY "Parent confirms own row" ON public.child_parents
  FOR UPDATE TO authenticated USING (parent_id = auth.uid()) WITH CHECK (parent_id = auth.uid());

DROP POLICY IF EXISTS "Household creates parent links" ON public.child_parents;
CREATE POLICY "Household creates parent links" ON public.child_parents
  FOR INSERT TO authenticated WITH CHECK (
    requested_by = auth.uid()
    AND child_id IN (SELECT id FROM public.children WHERE household_id = public.current_household_id())
  );

DROP POLICY IF EXISTS "Parent removes own row" ON public.child_parents;
CREATE POLICY "Parent removes own row" ON public.child_parents
  FOR DELETE TO authenticated USING (parent_id = auth.uid());

CREATE TRIGGER trg_child_parents_touch BEFORE UPDATE ON public.child_parents
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 4. child_link_requests
CREATE TABLE IF NOT EXISTS public.child_link_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL,
  target_profile_id uuid,
  target_email text,
  target_first_name text,
  target_last_name text,
  relationship text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','denied','cancelled','invited')),
  invite_sent_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.child_link_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff manage child_link_requests" ON public.child_link_requests;
CREATE POLICY "Staff manage child_link_requests" ON public.child_link_requests
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS "Requester or target reads" ON public.child_link_requests;
CREATE POLICY "Requester or target reads" ON public.child_link_requests
  FOR SELECT TO authenticated USING (
    requester_id = auth.uid() OR target_profile_id = auth.uid()
  );

DROP POLICY IF EXISTS "Requester creates" ON public.child_link_requests;
CREATE POLICY "Requester creates" ON public.child_link_requests
  FOR INSERT TO authenticated WITH CHECK (requester_id = auth.uid());

DROP POLICY IF EXISTS "Target or requester updates" ON public.child_link_requests;
CREATE POLICY "Target or requester updates" ON public.child_link_requests
  FOR UPDATE TO authenticated USING (
    requester_id = auth.uid() OR target_profile_id = auth.uid()
  ) WITH CHECK (
    requester_id = auth.uid() OR target_profile_id = auth.uid()
  );

CREATE TRIGGER trg_child_link_requests_touch BEFORE UPDATE ON public.child_link_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 5. Auto-link creator + suggest other household adults when a child is added
CREATE OR REPLACE FUNCTION public.children_seed_parent_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  IF NEW.household_id IS NULL THEN RETURN NEW; END IF;

  IF NEW.created_by IS NOT NULL THEN
    INSERT INTO public.child_parents (child_id, parent_id, status, relationship, requested_by, confirmed_by)
    VALUES (NEW.id, NEW.created_by, 'confirmed', NULL, NEW.created_by, NEW.created_by)
    ON CONFLICT (child_id, parent_id) DO NOTHING;
  END IF;

  FOR r IN
    SELECT id FROM public.profiles
    WHERE household_id = NEW.household_id
      AND archived_at IS NULL
      AND (NEW.created_by IS NULL OR id <> NEW.created_by)
  LOOP
    INSERT INTO public.child_parents (child_id, parent_id, status, requested_by)
    VALUES (NEW.id, r.id, 'pending', NEW.created_by)
    ON CONFLICT (child_id, parent_id) DO NOTHING;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_children_seed_parent_links ON public.children;
CREATE TRIGGER trg_children_seed_parent_links
  AFTER INSERT ON public.children
  FOR EACH ROW EXECUTE FUNCTION public.children_seed_parent_links();

-- 6. When a new user signs up, claim pending invites by email
CREATE OR REPLACE FUNCTION public.claim_child_link_invites()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS NULL THEN RETURN NEW; END IF;
  UPDATE public.child_link_requests
    SET target_profile_id = NEW.id, status = 'pending'
  WHERE target_profile_id IS NULL
    AND lower(target_email) = lower(NEW.email)
    AND status IN ('invited','pending');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_claim_child_link_invites ON public.profiles;
CREATE TRIGGER trg_claim_child_link_invites
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.claim_child_link_invites();

-- 7. checkin_override_log
CREATE TABLE IF NOT EXISTS public.checkin_override_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL,
  child_id uuid NOT NULL,
  performed_by uuid NOT NULL,
  co_signed_by uuid NOT NULL,
  released_to_name text NOT NULL,
  released_to_relationship text,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.checkin_override_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read overrides" ON public.checkin_override_log;
CREATE POLICY "Staff read overrides" ON public.checkin_override_log
  FOR SELECT USING (public.is_staff(auth.uid()));

-- No INSERT policy: only the service role (server function) can write.
