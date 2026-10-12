
-- 1. Volunteer opportunities + signups
CREATE TABLE public.volunteer_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  role text,
  location text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  capacity integer,
  program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.volunteer_opportunities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read active opportunities" ON public.volunteer_opportunities
  FOR SELECT USING (is_active = true OR is_staff(auth.uid()));
CREATE POLICY "Staff insert opportunities" ON public.volunteer_opportunities
  FOR INSERT WITH CHECK (is_staff(auth.uid()));
CREATE POLICY "Staff update opportunities" ON public.volunteer_opportunities
  FOR UPDATE USING (is_staff(auth.uid())) WITH CHECK (is_staff(auth.uid()));
CREATE POLICY "Staff delete opportunities" ON public.volunteer_opportunities
  FOR DELETE USING (is_staff(auth.uid()));

CREATE TRIGGER touch_volunteer_opportunities BEFORE UPDATE ON public.volunteer_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.volunteer_signups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES public.volunteer_opportunities(id) ON DELETE CASCADE,
  user_id uuid,
  name text NOT NULL,
  email text,
  phone text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX volunteer_signups_unique_user
  ON public.volunteer_signups (opportunity_id, user_id) WHERE user_id IS NOT NULL;

ALTER TABLE public.volunteer_signups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can sign up" ON public.volunteer_signups
  FOR INSERT WITH CHECK (true);
CREATE POLICY "Users view own signups" ON public.volunteer_signups
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users delete own signups" ON public.volunteer_signups
  FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Staff view signups" ON public.volunteer_signups
  FOR SELECT USING (is_staff(auth.uid()));
CREATE POLICY "Staff manage signups" ON public.volunteer_signups
  FOR DELETE USING (is_staff(auth.uid()));
CREATE POLICY "Staff update signups" ON public.volunteer_signups
  FOR UPDATE USING (is_staff(auth.uid())) WITH CHECK (is_staff(auth.uid()));

-- 2. Programs richer fields
ALTER TABLE public.programs
  ADD COLUMN leader_name text,
  ADD COLUMN leader_email text,
  ADD COLUMN leader_phone text,
  ADD COLUMN location text,
  ADD COLUMN cost_cents integer,
  ADD COLUMN capacity integer,
  ADD COLUMN recurring_schedule text,
  ADD COLUMN gallery_urls text[] NOT NULL DEFAULT '{}';

-- 3. Sermons
CREATE TABLE public.sermons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  youtube_video_id text NOT NULL UNIQUE,
  title text NOT NULL DEFAULT '',
  series text,
  speaker text,
  preached_on date,
  notes text,
  pdf_url text,
  is_featured boolean NOT NULL DEFAULT false,
  is_hidden boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 0,
  auto_synced boolean NOT NULL DEFAULT false,
  manually_edited boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.sermons ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read visible sermons" ON public.sermons
  FOR SELECT USING (is_hidden = false OR is_staff(auth.uid()));
CREATE POLICY "Staff insert sermons" ON public.sermons
  FOR INSERT WITH CHECK (is_staff(auth.uid()));
CREATE POLICY "Staff update sermons" ON public.sermons
  FOR UPDATE USING (is_staff(auth.uid())) WITH CHECK (is_staff(auth.uid()));
CREATE POLICY "Staff delete sermons" ON public.sermons
  FOR DELETE USING (is_staff(auth.uid()));

CREATE TRIGGER touch_sermons BEFORE UPDATE ON public.sermons
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Ensure only one featured sermon at a time
CREATE OR REPLACE FUNCTION public.unfeature_other_sermons()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.is_featured THEN
    UPDATE public.sermons SET is_featured = false WHERE id <> NEW.id AND is_featured = true;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER sermons_single_featured AFTER INSERT OR UPDATE OF is_featured ON public.sermons
  FOR EACH ROW WHEN (NEW.is_featured = true) EXECUTE FUNCTION public.unfeature_other_sermons();

-- 4. Sermon PDFs storage bucket
INSERT INTO storage.buckets (id, name, public) VALUES ('sermon-files', 'sermon-files', true)
  ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read sermon files" ON storage.objects
  FOR SELECT USING (bucket_id = 'sermon-files');
CREATE POLICY "Staff upload sermon files" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'sermon-files' AND is_staff(auth.uid()));
CREATE POLICY "Staff update sermon files" ON storage.objects
  FOR UPDATE USING (bucket_id = 'sermon-files' AND is_staff(auth.uid()));
CREATE POLICY "Staff delete sermon files" ON storage.objects
  FOR DELETE USING (bucket_id = 'sermon-files' AND is_staff(auth.uid()));
