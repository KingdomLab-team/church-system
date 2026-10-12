// /portal is retired: the member portal was rebuilt inside the church app.
// These helpers map every old link (emails, bookmarks, `#anchor` deep links)
// to the equivalent app screen. Used by the /portal redirect route (server
// side, 301) and by the app Home screen (client side, for hashes, which never
// reach the server).
export const LEGACY_PORTAL_HASHES: Record<string, string> = {
  profile: "/app/profile",
  children: "/app/children",
  giving: "/app/giving",
  volunteer: "/app/serve",
  missions: "/app/serve",
  sermons: "/app/sermons",
};

export function legacyPortalTarget(pathname: string, hash: string): string {
  if (pathname.replace(/\/$/, "") === "/portal/sermon-notes") return "/app/sermon-notes";
  const h = hash.replace(/^#/, "");
  return LEGACY_PORTAL_HASHES[h] ?? "/app";
}
