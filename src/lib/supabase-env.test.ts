import { describe, expect, it } from "vitest";
import { supabasePublishableKeyFrom, supabaseUrlFrom } from "./supabase-env";

describe("supabase env names", () => {
  it("prefers this app's own names", () => {
    const env = {
      VITE_SUPABASE_URL: "https://own.supabase.co",
      NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_own",
      SUPABASE_ANON_KEY: "anon",
    };
    expect(supabaseUrlFrom(env)).toBe("https://own.supabase.co");
    expect(supabasePublishableKeyFrom(env)).toBe("sb_publishable_own");
  });

  it("falls back to what the Vercel Supabase integration injects", () => {
    const env = {
      VITE_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
      SUPABASE_ANON_KEY: "  anon-jwt  ",
    };
    expect(supabaseUrlFrom(env)).toBe("https://x.supabase.co");
    expect(supabasePublishableKeyFrom(env)).toBe("anon-jwt");
  });

  it("returns undefined when nothing is set", () => {
    expect(supabaseUrlFrom({})).toBeUndefined();
    expect(supabasePublishableKeyFrom({})).toBeUndefined();
  });
});
