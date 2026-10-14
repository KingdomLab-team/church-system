-- SEC-01: lock the privileged email-queue RPCs to the service role.
--
-- 20260509015021_email_infra.sql revoked these four SECURITY DEFINER functions
-- FROM PUBLIC and granted service_role. That is not sufficient on a real
-- Supabase project. Supabase ships
--
--   ALTER DEFAULT PRIVILEGES ... GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role
--
-- so every function created in public carries an EXPLICIT grant to anon and to
-- authenticated. REVOKE ... FROM PUBLIC removes the implicit world grant and
-- leaves those two untouched, so both roles kept EXECUTE.
--
-- The auth_emails queue holds rendered confirmation and password-recovery
-- emails. Read access to it is an account-takeover path; write access is email
-- injection sent from the church's own verified domain.
--
-- Idempotent and safe to re-run.

REVOKE EXECUTE ON FUNCTION public.enqueue_email(TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.enqueue_email(TEXT, JSONB) TO service_role;

REVOKE EXECUTE ON FUNCTION public.read_email_batch(TEXT, INT, INT) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.read_email_batch(TEXT, INT, INT) TO service_role;

REVOKE EXECUTE ON FUNCTION public.delete_email(TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.delete_email(TEXT, BIGINT) TO service_role;

REVOKE EXECUTE ON FUNCTION public.move_to_dlq(TEXT, TEXT, BIGINT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.move_to_dlq(TEXT, TEXT, BIGINT, JSONB) TO service_role;

-- The underlying queue tables must not be reachable either. pgmq keeps its
-- queues as tables in the pgmq schema; the API roles have no business there.
REVOKE ALL ON SCHEMA pgmq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA pgmq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA pgmq TO service_role;

-- Defence in depth: trigger functions can never be called usefully by a client
-- (PostgREST does not expose them and a direct call errors), so no API role
-- needs EXECUTE on any of them. Revoking by return type rather than by name
-- means a trigger function added later is covered the next time this runs.
--
-- Deliberately scoped to RETURNS trigger. Do NOT extend this to helpers such as
-- is_staff(), is_superadmin() or has_role(): RLS policy expressions are
-- evaluated with the privileges of the querying role, so authenticated must
-- keep EXECUTE on the helpers its policies call.
DO $$
DECLARE
  fn record;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype = 'pg_catalog.trigger'::regtype
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn.sig);
  END LOOP;
END $$;
