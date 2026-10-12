
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS newsletter_opt_in boolean NOT NULL DEFAULT false;

INSERT INTO storage.buckets (id, name, public)
VALUES ('newsletters', 'newsletters', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read newsletters"
ON storage.objects FOR SELECT
USING (bucket_id = 'newsletters');

CREATE POLICY "Staff upload newsletters"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'newsletters' AND public.is_staff(auth.uid()));

CREATE POLICY "Staff update newsletters"
ON storage.objects FOR UPDATE
USING (bucket_id = 'newsletters' AND public.is_staff(auth.uid()))
WITH CHECK (bucket_id = 'newsletters' AND public.is_staff(auth.uid()));

CREATE POLICY "Staff delete newsletters"
ON storage.objects FOR DELETE
USING (bucket_id = 'newsletters' AND public.is_staff(auth.uid()));
