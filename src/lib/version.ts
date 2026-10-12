// Version stamp: which template release and which commit this build came
// from. Injected by vite.config.ts (`define`); see docs/UPDATING.md.
declare const __TEMPLATE_VERSION__: string | undefined;
declare const __BUILD_COMMIT__: string | undefined;
declare const __BUILT_AT__: string | undefined;
declare const __MIGRATION_COUNT__: number | undefined;

export const TEMPLATE_VERSION: string =
  typeof __TEMPLATE_VERSION__ === "string" && __TEMPLATE_VERSION__
    ? __TEMPLATE_VERSION__
    : "0.0.0-dev";
export const BUILD_COMMIT: string =
  typeof __BUILD_COMMIT__ === "string" && __BUILD_COMMIT__ ? __BUILD_COMMIT__ : "unknown";
export const BUILT_AT: string =
  typeof __BUILT_AT__ === "string" && __BUILT_AT__ ? __BUILT_AT__ : "";

/**
 * Migrations this build shipped with. Diagnostics compares it against the count
 * the database reports so an un-migrated deploy is visible in the admin UI.
 * 0 means the build could not read the folder — treated as "unknown", never as
 * "no migrations".
 */
export const MIGRATION_COUNT: number =
  typeof __MIGRATION_COUNT__ === "number" ? __MIGRATION_COUNT__ : 0;

export interface VersionStamp {
  template_version: string;
  commit: string;
  built_at: string;
}

export function versionStamp(): VersionStamp {
  return { template_version: TEMPLATE_VERSION, commit: BUILD_COMMIT, built_at: BUILT_AT };
}

/** Compare two dotted versions; negative when a < b, 0 when equal, positive when a > b. */
export function compareVersions(a: string, b: string): number {
  const pa = a
    .replace(/^v/, "")
    .split(/[.-]/)
    .map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  const pb = b
    .replace(/^v/, "")
    .split(/[.-]/)
    .map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    // A numeric part outranks a pre-release tag ("1.2.0" > "1.2.0-beta").
    if (typeof x === "number") return 1;
    if (typeof y === "number") return -1;
    return String(x).localeCompare(String(y));
  }
  return 0;
}

export function isBehind(local: string, template: string): boolean {
  return compareVersions(local, template) < 0;
}

export function shortCommit(commit: string): string {
  return commit === "unknown" ? commit : commit.slice(0, 7);
}
