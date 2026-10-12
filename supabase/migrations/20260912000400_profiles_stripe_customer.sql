-- In-app giving: remember each person's Stripe customer so returning givers
-- get their saved payment methods at checkout and can open the Stripe
-- billing portal to manage or cancel a recurring gift.
--
-- Written only by the server (service role) after a checkout is created; the
-- existing profiles RLS already lets a person read their own row. Not a
-- secret (it is an opaque `cus_…` id), but nothing in the browser needs it.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS stripe_customer_id text;
