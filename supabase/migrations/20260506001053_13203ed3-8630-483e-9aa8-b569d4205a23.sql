
CREATE TYPE public.program_kind AS ENUM ('mission', 'ministry');

CREATE TABLE public.programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind public.program_kind NOT NULL,
  title text NOT NULL,
  description text,
  photo_url text,
  starts_on date,
  ends_on date,
  is_ongoing boolean NOT NULL DEFAULT false,
  schedule_note text,
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read active programs" ON public.programs
  FOR SELECT USING (is_active = true OR public.is_staff(auth.uid()));

CREATE POLICY "Staff insert programs" ON public.programs
  FOR INSERT WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Staff update programs" ON public.programs
  FOR UPDATE USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Staff delete programs" ON public.programs
  FOR DELETE USING (public.is_staff(auth.uid()));

CREATE TRIGGER programs_touch_updated_at
  BEFORE UPDATE ON public.programs
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE INDEX idx_programs_kind_active ON public.programs (kind, is_active, display_order);

INSERT INTO storage.buckets (id, name, public)
VALUES ('program-photos', 'program-photos', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read program photos" ON storage.objects
  FOR SELECT USING (bucket_id = 'program-photos');

CREATE POLICY "Staff upload program photos" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'program-photos' AND public.is_staff(auth.uid()));

CREATE POLICY "Staff update program photos" ON storage.objects
  FOR UPDATE USING (bucket_id = 'program-photos' AND public.is_staff(auth.uid()));

CREATE POLICY "Staff delete program photos" ON storage.objects
  FOR DELETE USING (bucket_id = 'program-photos' AND public.is_staff(auth.uid()));
