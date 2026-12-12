import { getRequestHeader } from "@tanstack/react-start/server";
import { SITE_URL, SITE_URL_IS_PLACEHOLDER } from "@/lib/seo";
import { trustedOrigin } from "@/lib/trusted-origin";

/**
 * The origin to build returned links from, for the request being handled.
 * Never trusts a caller-supplied Origin or Host that is not this site's own.
 * See src/lib/trusted-origin.ts (SEC-08).
 */
export function requestOrigin(): string {
  return trustedOrigin({
    origin: getRequestHeader("origin"),
    referer: getRequestHeader("referer"),
    host: getRequestHeader("host"),
    siteUrl: SITE_URL,
    siteUrlIsPlaceholder: SITE_URL_IS_PLACEHOLDER,
    deploymentHosts: [
      process.env.VERCEL_URL,
      process.env.VERCEL_BRANCH_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ],
  });
}
