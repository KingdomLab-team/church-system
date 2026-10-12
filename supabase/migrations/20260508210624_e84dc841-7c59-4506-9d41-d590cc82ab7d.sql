CREATE OR REPLACE FUNCTION public.unanswered_sms_count()
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)::int FROM (
    SELECT DISTINCT ON (from_phone) direction
    FROM public.sms_messages
    WHERE from_phone IS NOT NULL
    ORDER BY from_phone, created_at DESC
  ) t WHERE direction = 'inbound';
$$;

REVOKE ALL ON FUNCTION public.unanswered_sms_count() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unanswered_sms_count() TO authenticated;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sms_messages'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.sms_messages';
  END IF;
END $$;