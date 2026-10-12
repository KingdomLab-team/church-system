import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_CHURCH, resolveTemplate, type ResolvedChurch } from "@/lib/church-settings";

const Ctx = createContext<ResolvedChurch>(DEFAULT_CHURCH);

/**
 * Provides the resolved church identity to the tree. Seeded in `__root.tsx`
 * from the root route loader (SSR-correct), so consumers read values
 * synchronously with no loading state — generic build-time defaults during
 * first paint, the church's configured values once settings have loaded.
 */
export function ChurchSettingsProvider({
  value,
  children,
}: {
  value: ResolvedChurch;
  children: ReactNode;
}) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The resolved, white-label church identity (name, contact, location, …). */
export function useChurchSettings(): ResolvedChurch {
  return useContext(Ctx);
}

/**
 * Returns a `t()` that substitutes `{{church.*}}` tokens in copy using the
 * current church identity. Lets generic marketing copy carry church-specific
 * bits without hardcoding any one church's name.
 */
export function useTemplate(): (input: string) => string {
  const church = useContext(Ctx);
  return useMemo(() => (input: string) => resolveTemplate(input, church), [church]);
}
