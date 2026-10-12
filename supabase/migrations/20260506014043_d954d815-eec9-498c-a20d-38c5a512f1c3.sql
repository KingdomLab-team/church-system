-- Recurrence enum already exists for events — reuse it for programs.

ALTER TABLE public.programs
  ADD COLUMN IF NOT EXISTS meets_starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS meets_duration_minutes integer,
  ADD COLUMN IF NOT EXISTS meets_recurrence public.event_recurrence NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS meets_recurrence_until date,
  ADD COLUMN IF NOT EXISTS meets_recurrence_count integer;

CREATE TABLE IF NOT EXISTS public.facility_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id uuid NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('event','program','volunteer_opportunity','reservation')),
  source_id uuid NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (facility_id, source_type, source_id)
);

CREATE INDEX IF NOT EXISTS facility_bookings_facility_idx ON public.facility_bookings (facility_id);
CREATE INDEX IF NOT EXISTS facility_bookings_source_idx ON public.facility_bookings (source_type, source_id);

ALTER TABLE public.facility_bookings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read facility bookings"
  ON public.facility_bookings FOR SELECT
  USING (true);

CREATE POLICY "Staff insert facility bookings"
  ON public.facility_bookings FOR INSERT
  WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Staff update facility bookings"
  ON public.facility_bookings FOR UPDATE
  USING (public.is_staff(auth.uid()))
  WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Staff delete facility bookings"
  ON public.facility_bookings FOR DELETE
  USING (public.is_staff(auth.uid()));