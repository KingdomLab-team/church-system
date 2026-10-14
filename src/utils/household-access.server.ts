import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/**
 * The caller's household, as far as AUTHORIZATION is concerned.
 *
 * SEC-02b: never read `profiles.household_id` to decide what someone may do.
 * That column is still filled in by the address-match trigger, so it is
 * exactly as trustworthy as an address somebody typed. The SEC-02 gate lives in
 * `current_household_id()`: it returns the household only when the link has
 * been confirmed by staff or the household has no children, and nothing for a
 * suspended or archived account. Server code that used the service-role client
 * to read the raw column skipped all of that.
 *
 * Call this with the caller's OWN client (the one `requireSupabaseAuth` puts on
 * context), never the service-role client: the function keys on `auth.uid()`,
 * which the service role does not have. A failed call counts as no household.
 */
export async function verifiedHouseholdId(
  supabase: SupabaseClient<Database>,
): Promise<string | null> {
  const { data, error } = await supabase.rpc("current_household_id");
  if (error) return null;
  return (data as string | null) ?? null;
}
