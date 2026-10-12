
-- Category enum
CREATE TYPE public.person_category AS ENUM ('leadership', 'trustees', 'staff');

-- People table
CREATE TABLE public.people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name text NOT NULL,
  title text NOT NULL,
  description text,
  bio text,
  photo_url text,
  category public.person_category NOT NULL DEFAULT 'staff',
  display_order integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read people" ON public.people FOR SELECT USING (true);
CREATE POLICY "Admins insert people" ON public.people FOR INSERT WITH CHECK (has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update people" ON public.people FOR UPDATE USING (has_role(auth.uid(), 'admin')) WITH CHECK (has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete people" ON public.people FOR DELETE USING (has_role(auth.uid(), 'admin'));

CREATE TRIGGER people_touch_updated_at
  BEFORE UPDATE ON public.people
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Storage bucket for portraits
INSERT INTO storage.buckets (id, name, public) VALUES ('people-photos', 'people-photos', true);

CREATE POLICY "Public read people photos" ON storage.objects
  FOR SELECT USING (bucket_id = 'people-photos');

CREATE POLICY "Admins upload people photos" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'people-photos' AND has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins update people photos" ON storage.objects
  FOR UPDATE USING (bucket_id = 'people-photos' AND has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins delete people photos" ON storage.objects
  FOR DELETE USING (bucket_id = 'people-photos' AND has_role(auth.uid(), 'admin'));
