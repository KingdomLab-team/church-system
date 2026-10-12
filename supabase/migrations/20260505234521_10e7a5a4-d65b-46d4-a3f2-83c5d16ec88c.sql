-- Enums
CREATE TYPE public.reservation_status AS ENUM ('pending','approved','declined','cancelled');
CREATE TYPE public.reservation_source AS ENUM ('admin','public_request');
CREATE TYPE public.rental_request_status AS ENUM ('new','reviewed','approved','declined');

-- Facilities
CREATE TABLE public.facilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  capacity INTEGER,
  rental_fee_cents INTEGER,
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.facilities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read active facilities" ON public.facilities
  FOR SELECT USING (is_active = true OR is_staff(auth.uid()));
CREATE POLICY "Staff insert facilities" ON public.facilities
  FOR INSERT WITH CHECK (is_staff(auth.uid()));
CREATE POLICY "Staff update facilities" ON public.facilities
  FOR UPDATE USING (is_staff(auth.uid())) WITH CHECK (is_staff(auth.uid()));
CREATE POLICY "Staff delete facilities" ON public.facilities
  FOR DELETE USING (is_staff(auth.uid()));

CREATE TRIGGER touch_facilities_updated_at
  BEFORE UPDATE ON public.facilities
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Reservations
CREATE TABLE public.facility_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  requester_name TEXT NOT NULL,
  requester_email TEXT,
  requester_phone TEXT,
  organization TEXT,
  purpose TEXT,
  attendee_count INTEGER,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status public.reservation_status NOT NULL DEFAULT 'approved',
  internal_notes TEXT,
  source public.reservation_source NOT NULL DEFAULT 'admin',
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT reservation_time_valid CHECK (ends_at > starts_at)
);

CREATE INDEX idx_reservations_facility_time ON public.facility_reservations(facility_id, starts_at, ends_at);

ALTER TABLE public.facility_reservations ENABLE ROW LEVEL SECURITY;

-- Authenticated members can view reservations (used by member portal); internal_notes excluded via app layer/view
CREATE POLICY "Members view reservations" ON public.facility_reservations
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Staff insert reservations" ON public.facility_reservations
  FOR INSERT WITH CHECK (is_staff(auth.uid()));
CREATE POLICY "Staff update reservations" ON public.facility_reservations
  FOR UPDATE USING (is_staff(auth.uid())) WITH CHECK (is_staff(auth.uid()));
CREATE POLICY "Staff delete reservations" ON public.facility_reservations
  FOR DELETE USING (is_staff(auth.uid()));

CREATE TRIGGER touch_reservations_updated_at
  BEFORE UPDATE ON public.facility_reservations
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Public availability view: only times + facility, no requester info
CREATE VIEW public.facility_availability
WITH (security_invoker = true)
AS
SELECT id, facility_id, starts_at, ends_at
FROM public.facility_reservations
WHERE status IN ('approved','pending');

GRANT SELECT ON public.facility_availability TO anon, authenticated;

-- Public availability requires reading reservations for anon as well; add anon SELECT policy
-- but limited (we only expose via the view above; still need anon SELECT on the table for the view to work
-- because security_invoker uses the caller's permissions). Restrict to non-sensitive columns via column-level grants.
REVOKE ALL ON public.facility_reservations FROM anon;
GRANT SELECT (id, facility_id, starts_at, ends_at, status) ON public.facility_reservations TO anon;

CREATE POLICY "Anon read availability columns" ON public.facility_reservations
  FOR SELECT TO anon USING (status IN ('approved','pending'));

-- Rental requests (public submissions)
CREATE TABLE public.facility_rental_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id UUID REFERENCES public.facilities(id) ON DELETE SET NULL,
  facility_name_snapshot TEXT,
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL,
  requester_phone TEXT,
  organization TEXT,
  purpose TEXT,
  attendee_count INTEGER,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  message TEXT,
  status public.rental_request_status NOT NULL DEFAULT 'new',
  staff_notes TEXT,
  reservation_id UUID REFERENCES public.facility_reservations(id) ON DELETE SET NULL,
  emailed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT rental_request_time_valid CHECK (ends_at > starts_at)
);

ALTER TABLE public.facility_rental_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can submit rental request" ON public.facility_rental_requests
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Staff view rental requests" ON public.facility_rental_requests
  FOR SELECT USING (is_staff(auth.uid()));
CREATE POLICY "Staff update rental requests" ON public.facility_rental_requests
  FOR UPDATE USING (is_staff(auth.uid())) WITH CHECK (is_staff(auth.uid()));
CREATE POLICY "Staff delete rental requests" ON public.facility_rental_requests
  FOR DELETE USING (is_staff(auth.uid()));

CREATE TRIGGER touch_rental_requests_updated_at
  BEFORE UPDATE ON public.facility_rental_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
