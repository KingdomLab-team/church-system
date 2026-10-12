// The project's own links: where the source lives, where to report a bug, and
// the community where people learn to run and customize this platform with AI.
//
// This is the ONLY place those links are defined in the app. The "Learn &
// community" card on the admin dashboard reads them, and a church can hide
// that card for good (Admin → the card's "Hide" button, stored in
// `app_settings` as `community.card_hidden`). The card is informational: nothing
// in the platform depends on any of these links.

export const community = {
  projectName: "Church Platform",
  docsUrl: "https://github.com/KingdomLab-team/church-system#readme",
  issuesUrl: "https://github.com/KingdomLab-team/church-system/issues",
  communityName: "Kingdom Lab community",
  communityUrl: "https://kingdomlab.io/community",
} as const;

export const COMMUNITY_CARD_HIDDEN_KEY = "community.card_hidden";

/** True when a church has dismissed the dashboard card. */
export function isCommunityCardHidden(
  settings: Record<string, string | null | undefined>,
): boolean {
  return settings[COMMUNITY_CARD_HIDDEN_KEY] === "true";
}
