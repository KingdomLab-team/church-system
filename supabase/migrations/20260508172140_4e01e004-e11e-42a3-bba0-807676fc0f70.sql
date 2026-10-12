
-- Track explicit SMS consent (A2P 10DLC compliance) on profiles & contacts.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS sms_consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sms_consent_source TEXT,
  ADD COLUMN IF NOT EXISTS sms_consent_text TEXT;

ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS sms_consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sms_consent_source TEXT,
  ADD COLUMN IF NOT EXISTS sms_consent_text TEXT;

-- New SMS opt-ins must be explicit (opt-in, unchecked by default).
ALTER TABLE public.communication_preferences
  ALTER COLUMN sms_all SET DEFAULT false,
  ALTER COLUMN sms_prayer_requests SET DEFAULT false,
  ALTER COLUMN sms_program_updates SET DEFAULT false;
