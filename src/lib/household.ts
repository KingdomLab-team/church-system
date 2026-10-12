import { supabase } from "@/integrations/supabase/client";
import {
  normalizeAddress,
  formatAddressDisplay,
  isAddressComplete,
  type AddressParts,
} from "@/lib/address";

export async function upsertHouseholdFromAddress(
  parts: AddressParts,
): Promise<{ householdId: string | null; normalized: string | null; error?: string }> {
  if (!isAddressComplete(parts)) return { householdId: null, normalized: null };
  const normalized = normalizeAddress(parts);
  const display = formatAddressDisplay(parts);
  const { data: existing } = await supabase
    .from("households")
    .select("id")
    .eq("address_normalized", normalized)
    .maybeSingle();
  if (existing) return { householdId: existing.id, normalized };
  const { data: created, error } = await supabase
    .from("households")
    .insert({ address_normalized: normalized, address_display: display })
    .select("id")
    .single();
  if (error) return { householdId: null, normalized, error: error.message };
  return { householdId: created!.id, normalized };
}
