/**
 * Minimal user-agent classification for QR scan analytics.
 *
 * REL-01: this replaces `ua-parser-js`. That package is MIT at v1 and
 * AGPL-3.0-or-later at v2, and the lockfile resolved to 2.0.10 inside an
 * MIT-licensed project. A church is told it owns this code outright, so an
 * AGPL dependency in the tree is a promise the project cannot keep. Rather than
 * pin v1 forever or take on the AGPL obligations, the two fields actually used
 * are derived here.
 *
 * Scope on purpose. The QR report answers "phone, tablet or desktop, and
 * roughly which platform". It is not device fingerprinting, user-agent strings
 * are self-reported and often lie, and no decision more serious than a bar
 * chart rests on the answer. Order matters in both lists below: the more
 * specific token has to be tested before the more general one it contains.
 */

export type DeviceType = "mobile" | "tablet" | "desktop";

/**
 * Tablets first: an iPad or an Android tablet also matches the mobile tokens.
 * "Android" without "Mobile" is the documented way Android marks a tablet.
 */
export function deviceTypeFromUserAgent(ua: string): DeviceType {
  const s = (ua ?? "").toLowerCase();
  if (!s) return "desktop";

  if (
    s.includes("ipad") ||
    s.includes("tablet") ||
    s.includes("playbook") ||
    s.includes("kindle") ||
    s.includes("silk") ||
    (s.includes("android") && !s.includes("mobi"))
  ) {
    return "tablet";
  }

  // Modern iPadOS reports itself as a Mac and is only distinguishable by
  // touch support, which a server cannot see. Those land in "desktop", which
  // is the honest answer from a user-agent string alone.
  if (
    s.includes("mobi") ||
    s.includes("iphone") ||
    s.includes("ipod") ||
    s.includes("windows phone") ||
    s.includes("blackberry") ||
    s.includes("opera mini")
  ) {
    return "mobile";
  }

  return "desktop";
}

/**
 * The platform name, or null when the string says nothing useful. null is a
 * real answer here: an unknown agent is better recorded as unknown than
 * bucketed into whichever name happens to match first.
 */
export function osFromUserAgent(ua: string): string | null {
  const s = (ua ?? "").toLowerCase();
  if (!s) return null;

  // iOS before macOS: an iPhone string contains "like Mac OS X".
  if (s.includes("iphone") || s.includes("ipad") || s.includes("ipod")) return "iOS";
  if (s.includes("android")) return "Android";
  if (s.includes("windows phone")) return "Windows Phone";
  if (s.includes("windows")) return "Windows";
  // Android and Chrome OS both contain "linux", so both are tested first.
  if (s.includes("cros")) return "Chrome OS";
  if (s.includes("mac os") || s.includes("macintosh")) return "macOS";
  if (s.includes("ubuntu")) return "Ubuntu";
  if (s.includes("linux")) return "Linux";

  return null;
}
