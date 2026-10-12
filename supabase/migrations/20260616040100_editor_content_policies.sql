-- Phase 1: locked-down "Church Editor" role — content access policies.
--
-- An `editor` can manage public-facing CONTENT (church info, homepage hero,
-- about sections, events, sermons, ministries/programs, leadership & staff) but
-- CANNOT touch users/roles, integration secrets (Twilio/Resend/Stripe keys),
-- CRM contacts, giving, check-in, or other administrative surfaces. Admins keep
-- full access; these policies are additive (RLS is permissive — OR'd together —
-- so they only grant, never revoke).

-- True for admins and editors: the "can edit site content" capability.
CREATE OR REPLACE FUNCTION public.can_edit_content(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('admin', 'editor')
  )
$$;

-- Allowlist of app_settings keys an editor may read/write. Deny-by-default:
-- only church profile + public site content keys are editable. Secret keys
-- (twilio.*, resend.*, stripe.*, youtube.*) and operational keys (checkin.*)
-- are intentionally excluded and remain admin-only.
CREATE OR REPLACE FUNCTION public.is_editable_setting_key(_key text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT _key LIKE 'church.%' OR _key LIKE 'site.%'
$$;

-- app_settings: editors may read/write only allowlisted content keys.
CREATE POLICY "Editors read content settings" ON public.app_settings
  FOR SELECT USING (
    public.can_edit_content(auth.uid()) AND public.is_editable_setting_key(key)
  );
CREATE POLICY "Editors insert content settings" ON public.app_settings
  FOR INSERT WITH CHECK (
    public.can_edit_content(auth.uid()) AND public.is_editable_setting_key(key)
  );
CREATE POLICY "Editors update content settings" ON public.app_settings
  FOR UPDATE USING (
    public.can_edit_content(auth.uid()) AND public.is_editable_setting_key(key)
  ) WITH CHECK (
    public.can_edit_content(auth.uid()) AND public.is_editable_setting_key(key)
  );

-- about_sections: editors manage (read all incl. inactive, plus write).
CREATE POLICY "Editors read about_sections" ON public.about_sections
  FOR SELECT USING (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors insert about_sections" ON public.about_sections
  FOR INSERT WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors update about_sections" ON public.about_sections
  FOR UPDATE USING (public.can_edit_content(auth.uid()))
  WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors delete about_sections" ON public.about_sections
  FOR DELETE USING (public.can_edit_content(auth.uid()));

-- events: editors read all (incl. unpublished drafts) and manage.
CREATE POLICY "Editors read all events" ON public.events
  FOR SELECT USING (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors insert events" ON public.events
  FOR INSERT WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors update events" ON public.events
  FOR UPDATE USING (public.can_edit_content(auth.uid()))
  WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors delete events" ON public.events
  FOR DELETE USING (public.can_edit_content(auth.uid()));

-- sermons: editors read all (incl. hidden) and manage.
CREATE POLICY "Editors read all sermons" ON public.sermons
  FOR SELECT USING (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors insert sermons" ON public.sermons
  FOR INSERT WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors update sermons" ON public.sermons
  FOR UPDATE USING (public.can_edit_content(auth.uid()))
  WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors delete sermons" ON public.sermons
  FOR DELETE USING (public.can_edit_content(auth.uid()));

-- programs (ministries / Sunday School): editors read all and manage.
CREATE POLICY "Editors read all programs" ON public.programs
  FOR SELECT USING (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors insert programs" ON public.programs
  FOR INSERT WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors update programs" ON public.programs
  FOR UPDATE USING (public.can_edit_content(auth.uid()))
  WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors delete programs" ON public.programs
  FOR DELETE USING (public.can_edit_content(auth.uid()));

-- people (leadership & staff directory): public-readable already; editors write.
CREATE POLICY "Editors insert people" ON public.people
  FOR INSERT WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors update people" ON public.people
  FOR UPDATE USING (public.can_edit_content(auth.uid()))
  WITH CHECK (public.can_edit_content(auth.uid()));
CREATE POLICY "Editors delete people" ON public.people
  FOR DELETE USING (public.can_edit_content(auth.uid()));
