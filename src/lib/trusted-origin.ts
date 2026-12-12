// Which origin may this site put into a link it hands back to someone?
//
// SEC-08. Several server functions built return links (Stripe success and
// cancel pages, receipt links, check-in links, consent links, unsubscribe
// links) from the request's own `Origin` or `Host` header. Those headers are
// whatever the caller says they are. Anyone could call the public giving
// function from their own site and get back a genuine Stripe checkout for the
// church that, once paid, sends the giver on to a lookalike page on the
// caller's domain.
//
// The rule now: a request origin is used only when it is one this deploy can
// vouch for. That means the configured site address (PUBLIC_SITE_URL), this
// deployment's own Vercel addresses, or localhost during development.
// Anything else falls back to the configured site address.
//
// When the site address is still the template placeholder there is nothing
// better to fall back to, so the request origin is used as before.
// Diagnostics already reports the placeholder as something to fix.
//
// Pure, so the whole matrix can be unit-tested.

export interface TrustedOriginInput {
  /** The request's Origin header, if any. */
  origin?: string | null;
  /** The request's Referer header, if any. Used only when Origin is absent. */
  referer?: string | null;
  /** The request's Host header, if any. */
  host?: string | null;
  /** The configured canonical site origin (SITE_URL). */
  siteUrl: string;
  /** True when siteUrl is still the template's example domain. */
  siteUrlIsPlaceholder: boolean;
  /** Hostnames Vercel assigned to this deployment (VERCEL_URL and friends). */
  deploymentHosts?: Array<string | null | undefined>;
}

function normalize(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return `${u.protocol}//${u.host}`.toLowerCase();
  } catch {
    return null;
  }
}

function hostOf(origin: string): string {
  return new URL(origin).hostname.toLowerCase();
}

function isLocalhost(origin: string): boolean {
  const h = hostOf(origin);
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
}

/** The origin a server function may safely use to build a link it returns. */
export function trustedOrigin(input: TrustedOriginInput): string {
  const site = normalize(input.siteUrl) ?? "";

  const claimed =
    normalize(input.origin) ??
    normalize(input.referer) ??
    (input.host ? normalize(`https://${input.host.trim()}`) : null);

  if (!claimed) return site;

  // Nothing configured yet: keep the old behaviour rather than emit links to
  // the template's example domain.
  if (!site || input.siteUrlIsPlaceholder) return claimed;

  if (claimed === site) return claimed;

  // The same site reached as www. or without it.
  const siteHost = hostOf(site).replace(/^www\./, "");
  const claimedHost = hostOf(claimed).replace(/^www\./, "");
  if (siteHost === claimedHost && claimed.startsWith("https://")) return claimed;

  // This deployment's own Vercel addresses (preview and production).
  const deployment = new Set(
    (input.deploymentHosts ?? [])
      .filter((h): h is string => Boolean(h && h.trim()))
      .map((h) =>
        h
          .trim()
          .toLowerCase()
          .replace(/^https?:\/\//, "")
          .replace(/\/.*$/, ""),
      ),
  );
  if (deployment.has(hostOf(claimed)) && claimed.startsWith("https://")) return claimed;

  if (isLocalhost(claimed)) return claimed;

  return site;
}
