-- Lock WRITES of the product-area feature flags to super admins (instance owners).
--
-- `features.crm` and `features.website` in app_settings decide which whole
-- areas of the product exist (website-only / CRM-only / both). Flipping them is
-- a PLAN/packaging decision — the owner's call, not something a regular admin
-- (church staff) should be able to do. So writes get the same owner-only
-- treatment as the integration secrets locked down in
-- 20260624000000_lock_integration_secrets.sql.
--
-- Approach (RLS is permissive — policies are OR'd together):
--   1. Classify the flag keys with is_feature_flag_key() (prefix `features.`).
--   2. Narrow the admin WRITE policies (already secret-aware) so admins can
--      write everything EXCEPT secret keys AND feature-flag keys.
--   3. The super-admin policies from the previous migration already cover ALL
--      keys, so owners keep full write of the flags. Owners hold both the
--      superadmin and admin roles.
--
-- READS are intentionally left untouched: these flags are NON-SECRET (they're in
-- PUBLIC_SETTING_KEYS and read with the service-role client for SSR so the right
-- areas render), so any admin reading them is harmless. We only restrict who can
-- FLIP them via the browser. Editors are unaffected — their allowlist is
-- church.*/site.* only, so `features.*` was never writable by them.
--
-- Product gating itself is enforced in app code (route guards + nav); RLS on the
-- CRM tables still independently restricts data by staff role.

CREATE OR REPLACE FUNCTION public.is_feature_flag_key(_key text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT _key LIKE 'features.%'
$$;

-- Replace the secret-aware admin WRITE policies with secret-AND-feature-aware ones.
DROP POLICY IF EXISTS "Admins insert non-secret settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins update non-secret settings" ON public.app_settings;
DROP POLICY IF EXISTS "Admins delete non-secret settings" ON public.app_settings;

CREATE POLICY "Admins insert non-secret settings" ON public.app_settings
  FOR INSERT WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role)
    AND NOT public.is_secret_setting_key(key)
    AND NOT public.is_feature_flag_key(key)
  );
CREATE POLICY "Admins update non-secret settings" ON public.app_settings
  FOR UPDATE USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    AND NOT public.is_secret_setting_key(key)
    AND NOT public.is_feature_flag_key(key)
  ) WITH CHECK (
    public.has_role(auth.uid(), 'admin'::app_role)
    AND NOT public.is_secret_setting_key(key)
    AND NOT public.is_feature_flag_key(key)
  );
CREATE POLICY "Admins delete non-secret settings" ON public.app_settings
  FOR DELETE USING (
    public.has_role(auth.uid(), 'admin'::app_role)
    AND NOT public.is_secret_setting_key(key)
    AND NOT public.is_feature_flag_key(key)
  );
