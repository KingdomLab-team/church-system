import { defineConfig } from "vitest/config";
import tsConfigPaths from "vite-tsconfig-paths";

// Standalone test config: the app's vite.config.ts loads the TanStack Start +
// Nitro deploy plugins, which tests don't need (and which slow startup).
export default defineConfig({
  plugins: [tsConfigPaths({ projects: ["./tsconfig.json"] })],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "scripts/**/*.test.mjs"],
  },
});
