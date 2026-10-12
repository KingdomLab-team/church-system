// Attach the current Supabase session token to all TanStack server-fn requests.
// Server functions live under /_serverFn/* and the auth middleware requires
// a Bearer token in the Authorization header.
import { supabase } from "./client";

let installed = false;

export function installServerFnAuthFetch() {
  if (installed || typeof window === "undefined") return;
  installed = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input, init) => {
    try {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url && url.includes("/_serverFn/")) {
        const headers = new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined),
        );
        if (!headers.has("authorization") && !headers.has("Authorization")) {
          const { data } = await supabase.auth.getSession();
          const token = data.session?.access_token;
          if (token) {
            headers.set("Authorization", `Bearer ${token}`);
            return originalFetch(input, { ...(init ?? {}), headers });
          }
        }
      }
    } catch {
      // fall through to default fetch
    }
    return originalFetch(input, init);
  };
}
