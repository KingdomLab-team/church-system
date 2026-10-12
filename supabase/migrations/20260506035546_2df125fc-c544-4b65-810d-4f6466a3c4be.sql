
ALTER TABLE public.sms_messages
  ADD COLUMN IF NOT EXISTS direction text NOT NULL DEFAULT 'outbound',
  ADD COLUMN IF NOT EXISTS from_phone text,
  ADD COLUMN IF NOT EXISTS read_at timestamptz,
  ADD COLUMN IF NOT EXISTS contact_id uuid,
  ADD COLUMN IF NOT EXISTS profile_id uuid;

DO $$
DECLARE v_from text;
BEGIN
  SELECT value INTO v_from FROM public.app_settings WHERE key = 'twilio.from_number';
  UPDATE public.sms_messages SET from_phone = v_from WHERE from_phone IS NULL AND direction = 'outbound';
END $$;

CREATE INDEX IF NOT EXISTS sms_messages_thread_idx
  ON public.sms_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS sms_messages_to_phone_idx ON public.sms_messages (to_phone);
CREATE INDEX IF NOT EXISTS sms_messages_from_phone_idx ON public.sms_messages (from_phone);

CREATE POLICY "Staff update sms" ON public.sms_messages
  FOR UPDATE USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

INSERT INTO public.app_settings (key, value) VALUES
  ('twilio.voice_forward_to', ''),
  ('twilio.public_webhook_secret', encode(gen_random_bytes(24), 'hex'))
ON CONFLICT (key) DO NOTHING;

ALTER PUBLICATION supabase_realtime ADD TABLE public.sms_messages;
