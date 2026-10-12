
CREATE OR REPLACE FUNCTION public.current_household_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT household_id FROM public.profiles WHERE id = auth.uid()
$$;

DROP POLICY IF EXISTS "Members view household profiles" ON public.profiles;
CREATE POLICY "Members view household profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    household_id IS NOT NULL
    AND household_id = public.current_household_id()
  );

DROP POLICY IF EXISTS "Members view own household" ON public.households;
CREATE POLICY "Members view own household" ON public.households
  FOR SELECT TO authenticated
  USING (id = public.current_household_id());
