-- Phase 3: AI website-cloner. Stores generated website previews so each one has
-- a shareable link (/preview/<id>). The config is a ChurchConfig snapshot
-- (brand + content) extracted from a prospect church's existing site.

CREATE TABLE public.site_previews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_url text NOT NULL,
  church_name text,
  config jsonb NOT NULL,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.site_previews ENABLE ROW LEVEL SECURITY;

-- Anyone with the link can view the preview (these are marketing assets).
CREATE POLICY "Public read site_previews" ON public.site_previews
  FOR SELECT USING (true);

-- Only admins create/delete previews (the internal sales tool).
CREATE POLICY "Admins insert site_previews" ON public.site_previews
  FOR INSERT WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete site_previews" ON public.site_previews
  FOR DELETE USING (public.has_role(auth.uid(), 'admin'));

CREATE INDEX site_previews_created_at_idx ON public.site_previews (created_at DESC);
