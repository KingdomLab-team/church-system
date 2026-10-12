-- Lock third-party integration credentials to super admins (instance owners).
--
-- Previously ANY `admin` could read and write every app_settings row, including
-- secret integration credentials: Twilio auth token, Resend API key, Stripe
-- secret key, and the LLM/AI key. The owner asked for these to be owner-only —
-- visible and editable to super admins, not to regular admins.
--
-- Approach (RLS is permissive — policies are OR'd together):
--   1. Classify the integration-credential keys with is_secret_setting_key().
--   2. Narrow the admin policies so admins can read/write everything EXCEPT
--      those secret keys.
--   3. Add super-admin policies covering ALL keys (including secrets). Owners
--      hold both the superadmin and admin roles, so they keep full access.
-- Editors keep their existing church.*/site.* content allowlist untouched.
--
-- Server code reads these keys with the service-role client, which BYPASSES RLS,
-- so SMS / email / giving / sermons / the AI assistant keep working for everyone
-- regardless of role — only direct client (browser) reads are restricted.

-- Integration-credential keys, by prefix: Twilio, Resend, Stripe, and the
-- AI/LLM provider key. These are the actual secrets the owner asked to lock.
--
-- NOTE: youtube.* is deliberately NOT included. The YouTube channel ID and
-- featured-video ID are public identifiers (shown on the public homepage, which
-- reads them with the anonymous client) — not credentials — so locking them
-- would break the public site for no security gain. YouTube config still lives
-- in the super-admin-only Integrations tab, so only owners edit it via the UI.
CREATE OR REPLACE FUNCTION public.is_secret_setting_key(_key text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT _key LIKE 'twilio.%'
      OR _key LIKE 'resend.%'
      OR _key LIKE 'stripe.%'
      OR _key LIKE 'llm.%'
$$;

-- Replace the broad admin policies with secret-aware versions.
DROP POLICY IF EXISTS "Admins read settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins insert settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins update settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins delete settings" ON public.app_settings;

CREATE POLICY "Admins read non-secret settings" ON public.app_settings
  FOR SELECT USING (
    public.has_role(auth.uid(), 'admin'::app_role) AND NOT public.is_secret_setting_key(key)
  );
CREATE POLICY "Admins insert non-secret settings" ON public.app_settings
  FOR INSERT WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role) AND NOT public.is_secret_setting_key(key)
  );
CREATE POLICY "Admins update non-secret settings" ON public.app_settings
  FOR UPDATE USING (
    public.has_role(auth.uid(), 'admin'::app_role) AND NOT public.is_secret_setting_key(key)
  ) WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role) AND NOT public.is_secret_setting_key(key)
  );
CREATE POLICY "Admins delete non-secret settings" ON public.app_settings
  FOR DELETE USING (
    public.has_role(auth.uid(), 'admin'::app_role) AND NOT public.is_secret_setting_key(key)
  );

-- Super admins (owners) get full access to every setting, including secrets.
CREATE POLICY "Superadmins read settings" ON public.app_settings
  FOR SELECT USING (public.has_role(auth.uid(), 'superadmin'::app_role));
CREATE POLICY "Superadmins insert settings" ON public.app_settings
  FOR INSERT WITH CHECK (public.has_role(auth.uid(), 'superadmin'::app_role));
CREATE POLICY "Superadmins update settings" ON public.app_settings
  FOR UPDATE USING (public.has_role(auth.uid(), 'superadmin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'superadmin'::app_role));
CREATE POLICY "Superadmins delete settings" ON public.app_settings
  FOR DELETE USING (public.has_role(auth.uid(), 'superadmin'::app_role));

-- Website Cloner previews are part of the internal owner tool: restrict writes
-- to super admins (were 'admin'). Public SELECT stays — preview links are
-- shareable marketing assets.
DROP POLICY IF EXISTS "Admins insert site_previews" ON public.site_previews;
DROP POLICY IF EXISTS "Admins delete site_previews" ON public.site_previews;

CREATE POLICY "Superadmins insert site_previews" ON public.site_previews
  FOR INSERT WITH CHECK (public.has_role(auth.uid(), 'superadmin'::app_role));
CREATE POLICY "Superadmins delete site_previews" ON public.site_previews
  FOR DELETE USING (public.has_role(auth.uid(), 'superadmin'::app_role));

-- Close the privilege-escalation hole: previously "Admins manage roles" (FOR
-- ALL) let ANY admin insert a `superadmin` role row — including for themselves —
-- which would defeat the owner-only boundary above. Now admins may manage every
-- role EXCEPT superadmin, and only existing super admins can grant or revoke
-- super admin (owner) access. (SELECT is unchanged: "Admins view all roles" and
-- "Users view own roles" still apply, so admins can still see who owners are.)
DROP POLICY IF EXISTS "Admins manage roles" ON public.user_roles;

CREATE POLICY "Admins insert non-owner roles" ON public.user_roles
  FOR INSERT WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role) AND role <> 'superadmin'::app_role
  );
CREATE POLICY "Admins update non-owner roles" ON public.user_roles
  FOR UPDATE USING (
    public.has_role(auth.uid(), 'admin'::app_role) AND role <> 'superadmin'::app_role
  ) WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role) AND role <> 'superadmin'::app_role
  );
CREATE POLICY "Admins delete non-owner roles" ON public.user_roles
  FOR DELETE USING (
    public.has_role(auth.uid(), 'admin'::app_role) AND role <> 'superadmin'::app_role
  );

-- Only owners can grant/revoke owner (superadmin) access — and manage any role.
CREATE POLICY "Superadmins manage roles" ON public.user_roles
  FOR ALL USING (public.has_role(auth.uid(), 'superadmin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'superadmin'::app_role));
