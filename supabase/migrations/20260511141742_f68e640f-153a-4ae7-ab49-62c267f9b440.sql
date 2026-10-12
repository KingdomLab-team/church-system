
CREATE OR REPLACE FUNCTION public.set_updated_at_about_sections()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TABLE public.about_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid
);

ALTER TABLE public.about_sections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read active about_sections"
ON public.about_sections FOR SELECT
USING (is_active = true OR is_staff(auth.uid()));

CREATE POLICY "Admins insert about_sections"
ON public.about_sections FOR INSERT
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins update about_sections"
ON public.about_sections FOR UPDATE
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins delete about_sections"
ON public.about_sections FOR DELETE
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_about_sections_updated_at
BEFORE UPDATE ON public.about_sections
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_about_sections();

INSERT INTO public.about_sections (title, body, display_order)
VALUES ('Our History', 'Our church has served this community for generations. Edit this section in the admin settings to share your church''s story.', 10);
