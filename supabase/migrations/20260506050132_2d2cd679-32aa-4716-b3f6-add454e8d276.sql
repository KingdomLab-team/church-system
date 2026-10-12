ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS do_not_call boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS do_not_mail boolean NOT NULL DEFAULT false;