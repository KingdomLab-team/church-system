
-- 1. Remove overly permissive member SELECT policies (sensitive contact data)
DROP POLICY IF EXISTS "Members view reservations" ON public.facility_reservations;
DROP POLICY IF EXISTS "Members view signups" ON public.volunteer_signups;
DROP POLICY IF EXISTS "Members view registrations" ON public.program_registrations;

-- 2. Realtime: restrict sms_messages channel subscriptions to staff only
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can subscribe to sms-inbox" ON realtime.messages;
CREATE POLICY "Staff can subscribe to sms-inbox"
  ON realtime.messages
  FOR SELECT
  TO authenticated
  USING (
    public.is_staff(auth.uid())
  );

-- 3. Lock down SECURITY DEFINER functions that don't need to be called by clients.
-- Trigger functions (called only by triggers, never directly) and admin-only helpers.
REVOKE EXECUTE ON FUNCTION public.contacts_dedupe_before_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_assistance_to_contact() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_donation_to_contact() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_friend_invite_to_contact() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_profile_to_contact() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_rental_to_contact() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_volunteer_signup_to_contact() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.touch_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.unfeature_other_sermons() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.upsert_contact_from_source(text, text, text, text, text, contact_type, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.upsert_contact_from_source(text, text, text, text, text, contact_type, text, uuid, text) FROM PUBLIC, anon, authenticated;

-- Roster functions: only staff/server contexts should call these directly. Revoke from anon.
REVOKE EXECUTE ON FUNCTION public.get_program_roster(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_sunday_school_roster(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_volunteer_roster(uuid) FROM PUBLIC, anon;

-- current_household_id: per-user lookup, only authenticated need it.
REVOKE EXECUTE ON FUNCTION public.current_household_id() FROM PUBLIC, anon;
