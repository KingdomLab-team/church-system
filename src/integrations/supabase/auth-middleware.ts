// Originally scaffolded by a generator that is no longer part of this repo;
// there is nothing left that regenerates it, so it is edited by hand.
import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

export const requireSupabaseAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    // VITE_* is inlined at build time and covers a Deploy-button install whose
    // runtime env only has the Supabase integration's names (src/lib/supabase-env.ts).
    const SUPABASE_URL = process.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL;
    const SUPABASE_PUBLISHABLE_KEY =
      process.env.SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      const missing = [
        ...(!SUPABASE_URL ? ["SUPABASE_URL"] : []),
        ...(!SUPABASE_PUBLISHABLE_KEY ? ["SUPABASE_PUBLISHABLE_KEY"] : []),
      ];
      const message = `Missing Supabase environment variable(s): ${missing.join(", ")}. Set them in .env locally and in your host's environment variables (see .env.example).`;
      console.error(`[Supabase] ${message}`);
      throw new Error(message);
    }

    const request = getRequest();

    if (!request?.headers) {
      throw new Error("Unauthorized: No request headers available");
    }

    const authHeader = request.headers.get("authorization");

    if (!authHeader) {
      throw new Error("Unauthorized: No authorization header provided");
    }

    if (!authHeader.startsWith("Bearer ")) {
      throw new Error("Unauthorized: Only Bearer tokens are supported");
    }

    const token = authHeader.replace("Bearer ", "");
    if (!token) {
      throw new Error("Unauthorized: No token provided");
    }

    const supabase = createClient<Database>(SUPABASE_URL!, SUPABASE_PUBLISHABLE_KEY!, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        storage: undefined,
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data, error } = await supabase.auth.getClaims(token);
    if (error || !data?.claims) {
      throw new Error("Unauthorized: Invalid token");
    }

    if (!data.claims.sub) {
      throw new Error("Unauthorized: No user ID found in token");
    }

    // SEC-06: a valid token is not the same as an active account. Suspension
    // was enforced in the UI only, so a suspended user holding an unexpired
    // token kept every server function. Signing someone out is not revoking
    // their access.
    //
    // Read with the caller's own token: a profile is readable by its owner
    // under RLS, so this needs no service-role key. A failed read is treated
    // as suspended rather than waved through, because this check exists for
    // the case where somebody has been removed from a position of trust.
    const { data: account, error: accountError } = await supabase
      .from("profiles")
      .select("is_suspended, archived_at")
      .eq("id", data.claims.sub)
      .maybeSingle();

    if (accountError) {
      throw new Error("Unauthorized: Could not verify account status");
    }
    if (account?.is_suspended || account?.archived_at) {
      throw new Error("Unauthorized: This account is no longer active");
    }

    return next({
      context: {
        supabase,
        userId: data.claims.sub,
        claims: data.claims,
      },
    });
  },
);
