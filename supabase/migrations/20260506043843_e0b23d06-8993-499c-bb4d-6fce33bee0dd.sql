
-- Donations
CREATE TABLE public.donations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  donor_name text NOT NULL,
  donor_email text,
  donor_phone text,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  fund text NOT NULL DEFAULT 'General Fund',
  is_recurring boolean NOT NULL DEFAULT false,
  payment_method text,
  stripe_payment_intent_id text,
  stripe_subscription_id text,
  receipt_sent_at timestamptz,
  notes text,
  donated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_donations_donated_at ON public.donations(donated_at DESC);
CREATE INDEX idx_donations_fund ON public.donations(fund);
CREATE INDEX idx_donations_user_id ON public.donations(user_id);

ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff manage donations" ON public.donations
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Donors view own donations" ON public.donations
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TRIGGER donations_touch_updated_at
  BEFORE UPDATE ON public.donations
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- QR Codes
CREATE TABLE public.qr_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  type text NOT NULL,
  slug text UNIQUE,
  target text NOT NULL,
  payload jsonb,
  fg_color text NOT NULL DEFAULT '#000000',
  bg_color text NOT NULL DEFAULT '#ffffff',
  logo_url text,
  ec_level text NOT NULL DEFAULT 'M',
  is_archived boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_qr_codes_slug ON public.qr_codes(slug);

ALTER TABLE public.qr_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff manage qr_codes" ON public.qr_codes
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
-- Public can read by slug for redirect endpoint
CREATE POLICY "Public read qr_codes by slug" ON public.qr_codes
  FOR SELECT USING (slug IS NOT NULL AND is_archived = false);

CREATE TRIGGER qr_codes_touch_updated_at
  BEFORE UPDATE ON public.qr_codes
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- QR Scans
CREATE TABLE public.qr_scans (
  id bigserial PRIMARY KEY,
  qr_code_id uuid NOT NULL REFERENCES public.qr_codes(id) ON DELETE CASCADE,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  user_agent text,
  device_type text,
  os text,
  referrer text,
  ip_hash text
);
CREATE INDEX idx_qr_scans_code_time ON public.qr_scans(qr_code_id, scanned_at DESC);

ALTER TABLE public.qr_scans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone log scan" ON public.qr_scans
  FOR INSERT WITH CHECK (true);
CREATE POLICY "Staff view scans" ON public.qr_scans
  FOR SELECT USING (public.is_staff(auth.uid()));

-- Storage bucket for QR logos
INSERT INTO storage.buckets (id, name, public) VALUES ('qr-logos', 'qr-logos', true)
  ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read qr-logos" ON storage.objects
  FOR SELECT USING (bucket_id = 'qr-logos');
CREATE POLICY "Staff upload qr-logos" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'qr-logos' AND public.is_staff(auth.uid()));
CREATE POLICY "Staff update qr-logos" ON storage.objects
  FOR UPDATE USING (bucket_id = 'qr-logos' AND public.is_staff(auth.uid()));
CREATE POLICY "Staff delete qr-logos" ON storage.objects
  FOR DELETE USING (bucket_id = 'qr-logos' AND public.is_staff(auth.uid()));
