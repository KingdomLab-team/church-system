
-- Rooms
CREATE TABLE public.checkin_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  min_age_months INTEGER,
  max_age_months INTEGER,
  capacity INTEGER,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Children
CREATE TABLE public.children (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id UUID REFERENCES public.households(id) ON DELETE SET NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  date_of_birth DATE,
  photo_url TEXT,
  allergies TEXT,
  medical_notes TEXT,
  special_notes TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.authorized_pickups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  relationship TEXT,
  phone TEXT,
  photo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.restricted_pickups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  reason TEXT,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.checkin_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.checkin_rooms(id),
  service_date DATE NOT NULL DEFAULT CURRENT_DATE,
  security_code TEXT NOT NULL,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  checked_in_by UUID,
  checked_out_at TIMESTAMPTZ,
  checked_out_by UUID,
  checked_out_to TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'checked_in'
    CHECK (status IN ('checked_in', 'checked_out', 'alert'))
);

CREATE INDEX idx_checkin_sessions_status ON public.checkin_sessions(status);
CREATE INDEX idx_checkin_sessions_code_date ON public.checkin_sessions(security_code, service_date);
CREATE INDEX idx_checkin_sessions_child ON public.checkin_sessions(child_id);
CREATE INDEX idx_children_household ON public.children(household_id);

ALTER TABLE public.checkin_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authorized_pickups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restricted_pickups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checkin_sessions ENABLE ROW LEVEL SECURITY;

-- Rooms
CREATE POLICY "Staff manage rooms" ON public.checkin_rooms
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Members view active rooms" ON public.checkin_rooms
  FOR SELECT TO authenticated USING (active = true);

-- Children
CREATE POLICY "Staff manage children" ON public.children
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Parents manage their children" ON public.children
  FOR ALL TO authenticated
  USING (household_id IS NOT NULL AND household_id = public.current_household_id())
  WITH CHECK (household_id IS NOT NULL AND household_id = public.current_household_id());

-- Authorized pickups
CREATE POLICY "Staff manage authorized pickups" ON public.authorized_pickups
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Parents manage authorized pickups" ON public.authorized_pickups
  FOR ALL TO authenticated
  USING (
    child_id IN (
      SELECT id FROM public.children WHERE household_id = public.current_household_id()
    )
  )
  WITH CHECK (
    child_id IN (
      SELECT id FROM public.children WHERE household_id = public.current_household_id()
    )
  );

-- Restricted pickups (staff only)
CREATE POLICY "Staff manage restricted pickups" ON public.restricted_pickups
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Sessions
CREATE POLICY "Staff manage sessions" ON public.checkin_sessions
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Parents view their sessions" ON public.checkin_sessions
  FOR SELECT TO authenticated
  USING (
    child_id IN (
      SELECT id FROM public.children WHERE household_id = public.current_household_id()
    )
  );

-- Seed rooms
INSERT INTO public.checkin_rooms (name, description, min_age_months, max_age_months, sort_order) VALUES
  ('Nursery', 'Infants and crawlers', 0, 23, 1),
  ('Toddlers', 'Walking toddlers', 24, 47, 2),
  ('Children''s Church', 'Ages 4 and up', 48, 143, 3);

-- updated_at trigger on children
CREATE TRIGGER touch_children BEFORE UPDATE ON public.children
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Feature flag
INSERT INTO public.app_settings (key, value) VALUES ('checkin.restricted_pickup_enabled', 'false')
  ON CONFLICT (key) DO NOTHING;

-- Private storage bucket for child photos
INSERT INTO storage.buckets (id, name, public) VALUES ('child-photos', 'child-photos', false)
  ON CONFLICT (id) DO NOTHING;

-- Storage RLS
CREATE POLICY "Staff read child photos" ON storage.objects
  FOR SELECT USING (bucket_id = 'child-photos' AND public.is_staff(auth.uid()));
CREATE POLICY "Staff write child photos" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'child-photos' AND public.is_staff(auth.uid()));
CREATE POLICY "Staff update child photos" ON storage.objects
  FOR UPDATE USING (bucket_id = 'child-photos' AND public.is_staff(auth.uid()));
CREATE POLICY "Staff delete child photos" ON storage.objects
  FOR DELETE USING (bucket_id = 'child-photos' AND public.is_staff(auth.uid()));

CREATE POLICY "Parents read own child photos" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'child-photos'
    AND (storage.foldername(name))[1]::uuid IN (
      SELECT id FROM public.children WHERE household_id = public.current_household_id()
    )
  );
CREATE POLICY "Parents write own child photos" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'child-photos'
    AND (storage.foldername(name))[1]::uuid IN (
      SELECT id FROM public.children WHERE household_id = public.current_household_id()
    )
  );
CREATE POLICY "Parents update own child photos" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'child-photos'
    AND (storage.foldername(name))[1]::uuid IN (
      SELECT id FROM public.children WHERE household_id = public.current_household_id()
    )
  );
CREATE POLICY "Parents delete own child photos" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'child-photos'
    AND (storage.foldername(name))[1]::uuid IN (
      SELECT id FROM public.children WHERE household_id = public.current_household_id()
    )
  );
