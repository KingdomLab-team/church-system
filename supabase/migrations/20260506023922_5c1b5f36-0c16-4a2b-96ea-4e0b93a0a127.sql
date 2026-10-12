
REVOKE EXECUTE ON FUNCTION public.get_sunday_school_roster(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_program_roster(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_volunteer_roster(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sunday_school_roster(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_program_roster(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_volunteer_roster(uuid) TO authenticated;
