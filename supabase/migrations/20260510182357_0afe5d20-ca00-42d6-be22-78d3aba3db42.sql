DROP TRIGGER IF EXISTS trg_profiles_assign_household ON public.profiles;

CREATE TRIGGER trg_profiles_assign_household
  BEFORE INSERT OR UPDATE OF
    home_address_line1, home_address_line2, home_city, home_state, home_postal_code,
    mailing_address_line1, mailing_address_line2, mailing_city, mailing_state, mailing_postal_code,
    mailing_same_as_home,
    address_line1, address_line2, city, state, postal_code
  ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_assign_household();

UPDATE public.profiles
  SET home_address_line1 = home_address_line1
  WHERE home_address_line1 IS NOT NULL
     OR mailing_address_line1 IS NOT NULL
     OR address_line1 IS NOT NULL;