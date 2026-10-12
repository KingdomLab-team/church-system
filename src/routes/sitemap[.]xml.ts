import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { SITE_URL } from "@/lib/seo";
import { getPublicChurchSettings } from "@/utils/church-settings.functions";
import { resolveFeatures } from "@/lib/features";

const BASE_URL = SITE_URL;

interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

const ENTRIES: SitemapEntry[] = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/about", changefreq: "monthly", priority: "0.8" },
  { path: "/visit", changefreq: "monthly", priority: "0.8" },
  { path: "/sermons", changefreq: "weekly", priority: "0.9" },
  { path: "/events", changefreq: "weekly", priority: "0.8" },
  { path: "/retreats", changefreq: "weekly", priority: "0.7" },
  { path: "/ministries", changefreq: "monthly", priority: "0.7" },
  { path: "/sunday-school", changefreq: "monthly", priority: "0.7" },
  { path: "/missions", changefreq: "monthly", priority: "0.7" },
  { path: "/serve", changefreq: "monthly", priority: "0.6" },
  { path: "/give", changefreq: "monthly", priority: "0.7" },
  { path: "/facilities", changefreq: "monthly", priority: "0.6" },
  { path: "/requests", changefreq: "monthly", priority: "0.5" },
  { path: "/contact", changefreq: "monthly", priority: "0.7" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
];

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        // A CRM-only clone (features.website = false) exposes no public marketing
        // pages, so emit an empty (but valid) urlset rather than advertising routes
        // that 404 or redirect.
        let websiteEnabled = true;
        try {
          websiteEnabled = resolveFeatures(await getPublicChurchSettings()).website;
        } catch {
          websiteEnabled = true;
        }
        const entries = websiteEnabled ? ENTRIES : [];

        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${BASE_URL}${e.path}</loc>`,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n"),
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
