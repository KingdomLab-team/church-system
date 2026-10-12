ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS share_phone_in_directory boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS share_email_in_directory boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS share_address_in_directory boolean NOT NULL DEFAULT false;