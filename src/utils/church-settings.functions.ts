import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PUBLIC_SETTING_KEYS } from "@/lib/church-settings";

/**
 * Public church identity (name, contact, location, SEO) for the storefront.
 *
 * Read with the service-role client and filtered to the `PUBLIC_SETTING_KEYS`
 * allowlist, so the whole `app_settings` table (which also holds integration
 * secrets) never reaches the browser. Called from the root route loader so the
 * values are available during SSR for `<head>` and first paint.
 */
export const getPublicChurchSettings = createServerFn({ method: "GET" }).handler(
  async (): Promise<Record<string, string>> => {
    const { data, error } = await supabaseAdmin
      .from("app_settings")
      .select("key, value")
      .in("key", PUBLIC_SETTING_KEYS as unknown as string[]);

    if (error) {
      // Never block rendering on a settings read — fall back to build-time defaults.
      console.error("[church-settings] load failed:", error.message);
      return {};
    }

    const map: Record<string, string> = {};
    for (const row of data ?? []) {
      if (row.value != null) map[row.key] = row.value;
    }
    return map;
  },
);
