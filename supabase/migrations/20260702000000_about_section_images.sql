-- Optional photo per About-page section (uploaded to the public `site-assets`
-- bucket, same as the logo/hero images). Editors already have full column
-- access via the existing about_sections policies.
ALTER TABLE public.about_sections ADD COLUMN IF NOT EXISTS image_url text;
