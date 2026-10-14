import { churchConfig } from "@/config/church.config";
import type { ResolvedChurch } from "@/lib/church-settings";

// Canonical site origin, resolved once for SEO, callbacks and anything else
// that needs to name this site.
//
// SETUP-02: this used to be `https://${churchConfig.domain}` alone, and
// church.config.ts is a generated file the setup wizard never rewrites. A
// church that followed the preferred setup path kept the template's example
// domain in every canonical link, sitemap entry, og:url and child link, while
// PUBLIC_SITE_URL held the real address all along.
//
// VITE_PUBLIC_SITE_URL is the same value as PUBLIC_SITE_URL, exposed to the
// client bundle because canonical URLs are rendered there too. The config
// domain stays as the fallback so a hand-provisioned install that sets the
// domain and no env var still works.
const configuredOrigin = (
  (typeof import.meta !== "undefined" ? import.meta.env?.VITE_PUBLIC_SITE_URL : undefined) ??
  (typeof process !== "undefined" ? process.env?.PUBLIC_SITE_URL : undefined) ??
  ""
)
  .toString()
  .trim()
  .replace(/\/+$/, "");

export const SITE_URL = configuredOrigin || `https://${churchConfig.domain}`;

/**
 * True when the site is still naming itself by the template's example domain.
 * Diagnostics surfaces this: every canonical link, sitemap entry and emailed
 * link is wrong until it is false.
 */
export const SITE_URL_IS_PLACEHOLDER = SITE_URL.includes(".example.org");

export function canonical(path: string) {
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${p}`;
}

/** Returns meta + links entries for canonical + og:url for a route path. */
export function seoLinks(path: string) {
  const url = canonical(path);
  return {
    meta: [{ property: "og:url", content: url }],
    links: [{ rel: "canonical", href: url }],
  };
}

/**
 * Robots meta that keeps a page out of search indexes. Add to the `head()` meta
 * of every private route (admin, portal, auth, onboarding, preview) as
 * defense-in-depth alongside the `Disallow` rules in the robots route — so these
 * pages stay out of the index even if linked externally or if a crawler ignores
 * robots.txt.
 */
export const NOINDEX = { name: "robots", content: "noindex, nofollow" } as const;

/** Telephone in schema.org's loose international format (best-effort). */
function telForSchema(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  if (!digits) return "";
  return digits.length === 10
    ? `+1-${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
    : phone;
}

/** schema.org Church JSON-LD built from the runtime-resolved church identity. */
export function churchJsonLd(church: ResolvedChurch) {
  const sameAs = [church.social.facebook, church.social.instagram, church.social.youtube].filter(
    Boolean,
  );
  return {
    "@context": "https://schema.org",
    "@type": "Church",
    name: church.name,
    url: `https://${church.domain}`,
    telephone: telForSchema(church.phone),
    email: church.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: church.address,
      addressCountry: "US",
    },
    ...(sameAs.length ? { sameAs } : {}),
  };
}

/**
 * schema.org WebSite JSON-LD — pairs with the Church node to tell search/AI
 * engines the site's canonical name + origin. Emitted once from the root head.
 */
export function websiteJsonLd(church: ResolvedChurch) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: church.name,
    url: `https://${church.domain}`,
  };
}

/** One crumb in a BreadcrumbList: a human label and the path it links to. */
export interface Crumb {
  name: string;
  path: string;
}

/**
 * schema.org BreadcrumbList JSON-LD for a deep page. Pass the trail from the
 * site root, e.g. `[{ name: "Events", path: "/events" }, { name: title, path }]`.
 * Positions are 1-indexed and each item URL is made canonical.
 */
export function breadcrumbJsonLd(crumbs: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: canonical(c.path),
    })),
  };
}

/** A single frequently-asked question and its answer (plain text). */
export interface QA {
  question: string;
  answer: string;
}

/**
 * schema.org FAQPage JSON-LD built from question/answer pairs. Render the same
 * pairs visibly on the page (an accordion) so the markup matches the structured
 * data — required for Google's FAQ rich results and useful for AI answer engines.
 */
export function faqJsonLd(items: QA[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((qa) => ({
      "@type": "Question",
      name: qa.question,
      acceptedAnswer: { "@type": "Answer", text: qa.answer },
    })),
  };
}
