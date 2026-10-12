import { Button } from "@/components/ui/button";
import { Facebook } from "lucide-react";
import { useChurchSettings } from "@/hooks/useChurchSettings";

export function FacebookFeed() {
  const church = useChurchSettings();
  const pageUrl = church.social.facebook;
  // No Facebook page configured -> nothing to embed (a bare facebook.com
  // embed just renders a broken plugin box).
  if (!pageUrl) return null;
  const src =
    `https://www.facebook.com/plugins/page.php?` +
    new URLSearchParams({
      href: pageUrl,
      tabs: "timeline",
      width: "500",
      height: "600",
      small_header: "true",
      adapt_container_width: "true",
      hide_cover: "false",
      show_facepile: "false",
    }).toString();

  return (
    <section className="bg-accent/30 py-20">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 md:grid-cols-2 md:items-center md:px-6">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
            Stay Connected
          </div>
          <h2 className="mt-3 font-display text-4xl text-primary md:text-5xl">
            Latest from Facebook
          </h2>
          <p className="mt-4 text-muted-foreground">
            Follow along with the latest news, photos, and announcements from our church family. New
            posts appear here automatically.
          </p>
          <div className="mt-6">
            <Button asChild variant="hero">
              <a href={pageUrl} target="_blank" rel="noreferrer">
                <Facebook className="mr-2 h-4 w-4" />
                Follow us on Facebook
              </a>
            </Button>
          </div>
        </div>
        <div className="flex justify-center md:justify-end">
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-warm)]">
            <iframe
              src={src}
              title={`${church.name} on Facebook`}
              width={500}
              height={600}
              loading="lazy"
              style={{ border: "none", overflow: "hidden" }}
              scrolling="no"
              allow="encrypted-media"
              className="block max-w-full"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
