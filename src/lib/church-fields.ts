// Shared church-identity field definitions.
//
// Single source of truth for the editable `church.*` / `site.*` identity keys,
// rendered by BOTH the onboarding wizard (/onboarding) and Admin → Settings →
// Church Info, so everything collected at setup stays editable later — the two
// surfaces can never drift apart again.

import { TIMEZONE_OPTIONS } from "@/lib/timezone";

export type ChurchField = {
  key: string;
  label: string;
  type?: "text" | "tel" | "email" | "url" | "textarea" | "select";
  placeholder?: string;
  help?: string;
  /** Required for `type: "select"`; ignored otherwise. */
  options?: { value: string; label: string }[];
};

export type ChurchFieldSection = {
  id: string;
  title: string;
  description: string;
  fields: ChurchField[];
};

export const CHURCH_INFO_SECTIONS: ChurchFieldSection[] = [
  {
    id: "identity",
    title: "Identity",
    description: "How your church is named across the site, header, and church app.",
    fields: [
      { key: "church.name", label: "Full church name", placeholder: "Grace Community Church" },
      {
        key: "church.short_name",
        label: "Short name (header wordmark)",
        placeholder: "Grace Community",
      },
      {
        key: "church.initials",
        label: "Logo initials",
        placeholder: "GC",
        help: "Shown in the round badge when no logo image is set.",
      },
      { key: "church.portal_name", label: "Church app name", placeholder: "Our Church App" },
      { key: "church.location", label: "Location line", placeholder: "Franklin, Tennessee" },
      {
        key: "church.tagline",
        label: "Footer tagline",
        type: "textarea",
        placeholder: "A welcoming family of faith. Come as you are.",
      },
    ],
  },
  {
    id: "contact",
    title: "Contact & services",
    description: "Used on the contact page, footer, vCard QR codes, and email/SMS signatures.",
    fields: [
      { key: "church.phone", label: "Phone", type: "tel", placeholder: "(615) 555-0100" },
      {
        key: "church.email",
        label: "Office email",
        type: "email",
        placeholder: "hello@yourchurch.org",
      },
      {
        key: "church.website_url",
        label: "Website URL",
        type: "url",
        placeholder: "https://yourchurch.org",
      },
      {
        key: "church.ein",
        label: "Tax ID (EIN)",
        placeholder: "12-3456789",
        help: "Printed on giving receipts and year-end statements.",
      },
      {
        key: "church.address",
        label: "Street address",
        placeholder: "100 Main Street, Franklin, TN 37064",
      },
      {
        key: "church.mailing_address",
        label: "Mailing address (if different)",
        placeholder: "P.O. Box 000, Franklin, TN 37064",
      },
      {
        key: "church.timezone",
        label: "Time zone",
        type: "select",
        options: TIMEZONE_OPTIONS,
        help: "Reminders, scheduled announcements and the check-in service day all follow this clock. Set it once; nothing else in the product needs a time zone.",
      },
      {
        key: "church.service_times",
        label: "Service times (one per line)",
        type: "textarea",
        placeholder: "Sunday School · 9:00 AM\nWorship Service · 10:30 AM",
        help: "Shown in the footer and on the homepage. Use a “·” between name and time (e.g. “Worship · 10:30 AM”) so the homepage can lay them out nicely.",
      },
    ],
  },
  {
    id: "online",
    title: "Online presence",
    description: "Social links for the footer and the YouTube channel used for sermons.",
    fields: [
      {
        key: "church.youtube_channel",
        label: "YouTube channel ID or @handle",
        placeholder: "@yourchurch or UCxxxxxxxx",
      },
      {
        key: "church.facebook_url",
        label: "Facebook URL",
        type: "url",
        placeholder: "https://facebook.com/yourchurch",
      },
      {
        key: "church.instagram_url",
        label: "Instagram URL",
        type: "url",
        placeholder: "https://instagram.com/yourchurch",
      },
      {
        key: "church.youtube_url",
        label: "YouTube URL",
        type: "url",
        placeholder: "https://youtube.com/@yourchurch",
      },
    ],
  },
];

export const SEO_SECTION: ChurchFieldSection = {
  id: "seo",
  title: "Search & sharing (SEO)",
  description:
    "How your site appears in search results and social previews. Leave blank to use sensible defaults built from your name and location.",
  fields: [
    { key: "site.domain", label: "Primary domain (no https://)", placeholder: "yourchurch.org" },
    {
      key: "site.seo_title",
      label: "Page title",
      placeholder: "Grace Community Church · Franklin, TN",
    },
    {
      key: "site.seo_description",
      label: "Meta description",
      type: "textarea",
      placeholder: "A warm, welcoming community of faith. Join us this Sunday.",
    },
  ],
};

/** The share-image key gets a dedicated upload control instead of a URL field. */
export const SEO_OG_IMAGE_KEY = "site.seo_og_image";

export const ALL_CHURCH_INFO_KEYS = CHURCH_INFO_SECTIONS.flatMap((s) => s.fields.map((f) => f.key));

export const ALL_SEO_KEYS = [...SEO_SECTION.fields.map((f) => f.key), SEO_OG_IMAGE_KEY];
