// The project's own links: where the source lives, where to report a bug, and
// where a church can have Kingdom Lab set the platform up for it (a paid,
// one-time setup; optional, since everything needed to do it yourself is in
// the docs), and Kingdom Lab's free community for people who want to learn to
// use AI in their church (free setup course, optional paid membership).
//
// This is the ONLY place those links are defined in the app. The "Learn &
// community" card on the admin dashboard reads them, and a church can hide
// that card for good (Admin → the card's "Hide" button, stored in
// `app_settings` as `community.card_hidden`). The card is informational: nothing
// in the platform depends on any of these links. Since
// 2026-12 it points to the setup offer and to the "Hand It to AI" community.

export const community = {
  projectName: "Church Platform",
  docsUrl: "https://github.com/KingdomLab-team/church-system#readme",
  issuesUrl: "https://github.com/KingdomLab-team/church-system/issues",
  setupName: "Have it set up for you",
  setupUrl: "https://www.kingdomlab.io/church-setup",
  learnName: "Learn to do it yourself",
  learnUrl: "https://www.kingdomlab.io/community",
} as const;

export const COMMUNITY_CARD_HIDDEN_KEY = "community.card_hidden";

/** True when a church has dismissed the dashboard card. */
export function isCommunityCardHidden(
  settings: Record<string, string | null | undefined>,
): boolean {
  return settings[COMMUNITY_CARD_HIDDEN_KEY] === "true";
}
