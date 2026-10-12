import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_FEATURES, type ResolvedFeatures } from "@/lib/features";

const Ctx = createContext<ResolvedFeatures>(DEFAULT_FEATURES);

/**
 * Provides the resolved product-area flags (crm / website) to the tree. Seeded
 * in `__root.tsx` from the root route loader (SSR-correct), so consumers read
 * the values synchronously with no loading state — the build-time tier default
 * during first paint, the church's runtime override once settings have loaded.
 */
export function FeaturesProvider({
  value,
  children,
}: {
  value: ResolvedFeatures;
  children: ReactNode;
}) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The resolved product-area flags: `{ crm, website }`. */
export function useFeatures(): ResolvedFeatures {
  return useContext(Ctx);
}
