/**
 * The Supabase URL and publishable key under whichever name the host provides.
 *
 * This app reads VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY (browser)
 * and SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY (server). The Vercel Marketplace
 * Supabase integration, which the README's "Deploy with Vercel" button
 * installs, injects NEXT_PUBLIC_SUPABASE_URL / SUPABASE_ANON_KEY and friends
 * instead. vite.config.ts uses these to fill the VITE_* values at build time,
 * so the very first deploy from the button renders before `npm run setup` has
 * written the canonical names.
 */
type EnvLike = Record<string, string | undefined>;

function first(env: EnvLike, names: string[]): string | undefined {
  for (const name of names) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}

export function supabaseUrlFrom(env: EnvLike): string | undefined {
  return first(env, ["VITE_SUPABASE_URL", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]);
}

export function supabasePublishableKeyFrom(env: EnvLike): string | undefined {
  return first(env, [
    "VITE_SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_ANON_KEY",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  ]);
}
