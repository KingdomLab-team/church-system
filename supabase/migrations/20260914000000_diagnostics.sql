-- Read-only facts the Diagnostics panel needs that PostgREST cannot reach.
--
-- Admin → Settings → Diagnostics exists so a church's own tech person can see
-- what is wrong without emailing anyone. Two of the things they most need are
-- in schemas PostgREST does not expose: the applied-migration ledger
-- (supabase_migrations) and the email queues (pgmq). Both get a narrow
-- SECURITY DEFINER function here, granted to service_role only — every caller
-- goes through the admin-only `getDiagnostics` server function, which uses the
-- service-role client.
--
-- Both functions are written to return an empty/zero answer rather than raise
-- when the underlying object is missing, so Diagnostics degrades to "unknown"
-- instead of erroring on a database that was restored without the ledger.

-- How many migrations this database has actually applied. Compared against the
-- count the build shipped with, so "the deploy is ahead of the database" — the
-- single most common broken state after an update — is visible on the panel.
CREATE OR REPLACE FUNCTION public.applied_migration_count()
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  n integer;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE 'SELECT count(*)::int FROM supabase_migrations.schema_migrations' INTO n;
  RETURN n;
END;
$$;

-- Explicit revokes as well as PUBLIC: Supabase projects grant EXECUTE on new
-- public functions to anon/authenticated by default, and the default privilege
-- is not removed by revoking from PUBLIC alone.
REVOKE EXECUTE ON FUNCTION public.applied_migration_count() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.applied_migration_count() FROM anon;
REVOKE EXECUTE ON FUNCTION public.applied_migration_count() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.applied_migration_count() TO service_role;

-- Depth of each email queue and its dead-letter queue. A queue that is growing
-- means the email worker has stopped; a dead-letter queue with anything in it
-- means mail was dropped. Neither is visible anywhere in the product today.
CREATE OR REPLACE FUNCTION public.email_queue_depths()
RETURNS TABLE (queue_name text, depth integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  q text;
  n integer;
BEGIN
  FOREACH q IN ARRAY ARRAY[
    'auth_emails', 'auth_emails_dlq', 'transactional_emails', 'transactional_emails_dlq'
  ] LOOP
    IF to_regclass('pgmq.q_' || q) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('SELECT count(*)::int FROM pgmq.%I', 'q_' || q) INTO n;
    queue_name := q;
    depth := n;
    RETURN NEXT;
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.email_queue_depths() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.email_queue_depths() FROM anon;
REVOKE EXECUTE ON FUNCTION public.email_queue_depths() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.email_queue_depths() TO service_role;
