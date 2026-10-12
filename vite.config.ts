import { defineConfig, loadEnv, type PluginOption } from "vite";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import react from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { execSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { supabasePublishableKeyFrom, supabaseUrlFrom } from "./src/lib/supabase-env";

// Plain TanStack Start + Vite config.
//
// Deploy target is Vercel: at build time the Nitro `vercel` preset emits the
// Vercel Build Output API into .vercel/output, which Vercel deploys natively
// (both `vercel deploy --prebuilt` and Git auto-deploy). Override the target
// with NITRO_PRESET if ever needed.

function readPackageVersion(): string {
  try {
    return String(JSON.parse(readFileSync(`${process.cwd()}/package.json`, "utf8")).version ?? "");
  } catch {
    return "";
  }
}

/**
 * How many migrations this build expects the database to have. Diagnostics
 * compares it against what the database actually applied, so "the deploy is
 * ahead of the database" — the usual broken state after an update — is visible
 * to a church without anyone reading logs.
 */
function readMigrationCount(): number {
  try {
    return readdirSync(`${process.cwd()}/supabase/migrations`).filter((f) => f.endsWith(".sql"))
      .length;
  } catch {
    return 0;
  }
}

function readBuildCommit(): string {
  const fromHost = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA ?? "";
  if (fromHost) return fromHost;
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
}

export default defineConfig(async ({ command, mode }) => {
  const plugins: PluginOption[] = [
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      importProtection: {
        behavior: "error",
        client: { files: ["**/server/**"], specifiers: ["server-only"] },
      },
    }),
  ];

  // Nitro deploy plugin runs at build time only.
  if (command === "build") {
    const { nitro } = await import("nitro/vite");
    plugins.push(
      nitro({
        preset: "vercel",
        output: {
          dir: ".vercel/output",
          serverDir: ".vercel/output/functions/__server.func",
          publicDir: ".vercel/output/static",
        },
      }) as PluginOption,
    );
  }

  plugins.push(react());

  // Statically inline VITE_* env into client + server bundles.
  const env = loadEnv(mode, process.cwd(), "VITE_");
  // A deploy made with the README's "Deploy with Vercel" button has the
  // Supabase integration's variable names (NEXT_PUBLIC_SUPABASE_URL,
  // SUPABASE_ANON_KEY, ...) until `npm run setup` adds ours; accept those too.
  const allEnv = { ...loadEnv(mode, process.cwd(), ""), ...process.env };
  const supabaseUrl = supabaseUrlFrom(allEnv);
  const supabaseKey = supabasePublishableKeyFrom(allEnv);
  if (!env.VITE_SUPABASE_URL && supabaseUrl) env.VITE_SUPABASE_URL = supabaseUrl;
  if (!env.VITE_SUPABASE_PUBLISHABLE_KEY && supabaseKey) {
    env.VITE_SUPABASE_PUBLISHABLE_KEY = supabaseKey;
  }
  const define: Record<string, string> = {
    // Versions the service-worker cache per deploy (see src/lib/build-id.ts).
    // Vercel exposes the commit SHA at build time; elsewhere fall back to a
    // per-build timestamp so a fresh build always invalidates the old cache.
    __BUILD_ID__: JSON.stringify(
      (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 12) || Date.now().toString(36),
    ),
    // Version stamp (src/lib/version.ts): template release from package.json,
    // commit from the host or git, build time. Surfaced at /api/version and
    // in Admin → Settings → Ownership so whoever maintains several churches
    // can tell which are behind.
    __TEMPLATE_VERSION__: JSON.stringify(readPackageVersion()),
    __BUILD_COMMIT__: JSON.stringify(readBuildCommit()),
    __BUILT_AT__: JSON.stringify(new Date().toISOString()),
    __MIGRATION_COUNT__: JSON.stringify(readMigrationCount()),
  };
  for (const [key, value] of Object.entries(env)) {
    define[`import.meta.env.${key}`] = JSON.stringify(value);
  }

  return {
    define,
    resolve: {
      alias: { "@": `${process.cwd()}/src` },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    plugins,
    server: { host: "::", port: 8080 },
  };
});
