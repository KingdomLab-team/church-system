-- Bug found by npm run db:verify: two overloads of upsert_contact_from_source
-- exist (8 args from 20260506045119, 9 args with defaults from
-- 20260506052130). Callers that pass 8 positional arguments with untyped
-- NULLs (sync_donation_to_contact, sync_friend_invite_to_contact) match both,
-- and Postgres raises "function ... is not unique". That fires on EVERY
-- donation insert (Stripe webhook, manual gifts) and every friend invite.
--
-- The 9-argument version defaults its extra parameter, so dropping the old
-- one makes every existing call resolve unambiguously.
DROP FUNCTION IF EXISTS public.upsert_contact_from_source(text, text, text, text, text, public.contact_type, text, uuid);
