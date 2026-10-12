# SEO / AEO Implementation

How search-engine optimization (SEO) and answer-engine optimization (AEO — Google
AI Overviews, ChatGPT, Perplexity, etc.) are wired into the public church website,
and how it is configured per church.

## Per-church SEO is data-driven

Each clone is its own deploy on its own domain, so per-request tenant resolution
isn't needed — the canonical origin is baked from `church.config.domain` into
`SITE_URL` (`src/lib/seo.ts`) at provision time. Everything else churches can edit
live (no rebuild) via `app_settings`, surfaced in onboarding / Admin → Settings:

| Setting key                                             | Drives                                          |
| ------------------------------------------------------- | ----------------------------------------------- |
| `church.name`, `church.location`                        | `<title>` fallback, Organization/WebSite schema |
| `site.seo_title`                                        | `<title>` + `og:title` / `twitter:title`        |
| `site.seo_description`                                  | meta description + `og:description`             |
| `site.seo_og_image`                                     | `og:image` / `twitter:image`                    |
| `church.address`, `church.phone`, `church.email`        | Church (LocalBusiness) schema                   |
| `church.facebook_url` / `instagram_url` / `youtube_url` | `sameAs` social links                           |
| `site.domain`                                           | canonical host (overrides build default if set) |

These are resolved in `src/lib/church-settings.ts` (`resolveChurchSettings`) and
applied during SSR in the root route (`src/routes/__root.tsx`), so the `<head>` and
first paint are correct for crawlers.

## Page metadata

- The **root head** sets charset/viewport, title, description, Open Graph, and
  Twitter card tags from the resolved church identity.
- Each **public page** adds its own title/description/OG via its `head()` and
  `seoLinks(path)`, which emits the **canonical** `<link>` and `og:url`.
- **Private pages** (`/admin`, `/portal`, `/login`, `/forgot-password`,
  `/reset-password`, `/onboarding`, `/unsubscribe`) carry
  `NOINDEX` (`noindex, nofollow`) — defense-in-depth alongside the robots route.

## robots.txt & sitemap.xml (dynamic, per-deploy)

Both are **route handlers**, not static files, so they're always correct per
clone with no hand-editing:

- `src/routes/robots[.]txt.ts` — emits `Sitemap: ${SITE_URL}/sitemap.xml` and the
  private-area `Disallow` list. If the clone is **CRM-only**
  (`features.website = false`), it returns `Disallow: /` (no public site to index).
- `src/routes/sitemap[.]xml.ts` — lists the public marketing pages. Returns an
  empty (valid) urlset when `features.website = false`.

> The old static `public/robots.txt` (which hard-coded an example domain) was
> removed in favor of the route handler.

## Structured data (JSON-LD)

Reusable builders live in `src/lib/seo.ts` and are emitted via each route's `head()`
`scripts`:

| Builder            | Type             | Where                                        |
| ------------------ | ---------------- | -------------------------------------------- |
| `churchJsonLd`     | `Church`         | root head (every page)                       |
| `websiteJsonLd`    | `WebSite`        | root head (every page)                       |
| `faqJsonLd`        | `FAQPage`        | `/visit`, `/give`                            |
| `breadcrumbJsonLd` | `BreadcrumbList` | `/events/$id`, `/retreats/$id`, sermon notes |
| (inline)           | `Event` ItemList | `/events`                                    |

To add FAQ schema to another page: define a `QA[]` array, render it with
`<FaqSection items={...} />` (`src/components/site/FaqSection.tsx`) **and** emit
`faqJsonLd(thatSameArray)` in the route's `head()` scripts. Keeping one array for
both guarantees the visible text matches the structured data — a requirement for
Google's FAQ rich results.

### Not included on the church site, by design

`SoftwareApplication` / `Product` schema describes _the software product_, not a
church. It belongs on a project or vendor marketing site, **not** on a church's
site, so it is intentionally omitted here.

## AEO (answer-engine) content

- Visible, accessible **FAQ sections** on `/visit` (first-visit questions) and
  `/give` (giving questions) give AI assistants clean, quotable Q&A blocks. Copy is
  generic starter content and is meant to be edited per church.
- Clear single `H1` + `H2` hierarchy on public pages (verified in the audit).
- `public/llms.txt` is present for LLM crawlers.

## Verifying

```bash
npm run build && npm run preview
```

Then:

- `GET /robots.txt` → correct `Sitemap:` line (your domain, not example.org).
- `GET /sitemap.xml` → public pages (empty urlset if website feature is off).
- View-source `/admin`, `/login` → `noindex, nofollow` present.
- View-source `/`, `/visit`, `/give` → WebSite + FAQPage JSON-LD; paste into the
  [Rich Results Test](https://search.google.com/test/rich-results) to validate.

## Recommended future enhancements (not yet implemented)

- Add per-item sitemap URLs (individual sermons/events/retreats) generated from the
  database for deeper indexing.
- Per-page Open Graph images (currently one global `site.seo_og_image`).
- A `manifest.webmanifest` if PWA install is desired.
