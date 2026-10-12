import { useEffect, useState } from "react";
import { seoLinks } from "@/lib/seo";
import { useChurchSettings, useTemplate } from "@/hooks/useChurchSettings";
import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { MarkdownLite } from "@/components/site/MarkdownLite";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Us" },
      { name: "description", content: "Our history, mission, leadership, trustees, and staff." },
      { property: "og:title", content: "About Us" },
      { property: "og:description", content: "A community of faith, family, and service." },
      ...seoLinks("/about").meta,
    ],
    links: seoLinks("/about").links,
  }),
  component: AboutPage,
});

type Category =
  | "leadership"
  | "trustees"
  | "staff"
  | "church_council"
  | "finance_committee"
  | "parish_relations_committee";

interface Person {
  id: string;
  first_name: string;
  last_name: string;
  title: string;
  description: string | null;
  bio: string | null;
  photo_url: string | null;
  category: Category;
  categories: Category[] | null;
  display_order: number;
}

const CATEGORY_ORDER: Category[] = [
  "leadership",
  "trustees",
  "staff",
  "church_council",
  "finance_committee",
  "parish_relations_committee",
];

const CATEGORY_LABELS: Record<Category, string> = {
  leadership: "Leadership",
  trustees: "Trustees",
  staff: "Staff",
  church_council: "Church Council",
  finance_committee: "Finance Committee",
  parish_relations_committee: "Parish Relations Committee",
};

interface AboutSection {
  id: string;
  title: string;
  body: string;
  image_url: string | null;
  display_order: number;
}

function AboutPage() {
  const church = useChurchSettings();
  const t = useTemplate();
  // Editable About content (Admin → Settings → About Page) with generic
  // defaults — mission and beliefs are the church's own words, never fixed
  // template copy.
  const { aboutMission, aboutBeliefs } = church.content;
  const [people, setPeople] = useState<Person[]>([]);
  const [sections, setSections] = useState<AboutSection[]>([]);
  const [selected, setSelected] = useState<Person | null>(null);

  useEffect(() => {
    void (async () => {
      const [{ data: peopleData }, { data: sectionsData }] = await Promise.all([
        supabase
          .from("people")
          .select("*")
          .eq("is_active", true)
          .order("display_order")
          .order("last_name"),
        supabase
          .from("about_sections")
          .select("id, title, body, image_url, display_order")
          .eq("is_active", true)
          .order("display_order"),
      ]);
      setPeople((peopleData as Person[]) ?? []);
      setSections((sectionsData as AboutSection[]) ?? []);
    })();
  }, []);

  const grouped = CATEGORY_ORDER.map((c) => ({
    category: c,
    items: people.filter((p) => {
      const cats = p.categories && p.categories.length > 0 ? p.categories : [p.category];
      return cats.includes(c);
    }),
  })).filter((g) => g.items.length > 0);

  return (
    <PublicLayout>
      <PageHero pageKey="about" />

      {(aboutMission.title.trim() || aboutMission.body.trim()) && (
        <section className="mx-auto max-w-4xl px-4 py-20 md:px-6">
          <h2 className="font-display text-3xl text-primary">{t(aboutMission.title)}</h2>
          <MarkdownLite
            text={t(aboutMission.body)}
            className="mt-4 whitespace-pre-line text-lg leading-relaxed text-muted-foreground"
          />
        </section>
      )}

      {sections.length > 0 && (
        <section className="border-t border-border/60 bg-accent/20">
          <div className="mx-auto max-w-4xl px-4 py-20 md:px-6 space-y-14">
            {sections.map((s, i) => (
              <article
                key={s.id}
                className={s.image_url ? "grid items-start gap-8 md:grid-cols-2" : undefined}
              >
                {s.image_url && (
                  <img
                    src={s.image_url}
                    alt={s.title}
                    loading="lazy"
                    className={`w-full rounded-xl border border-border object-cover ${
                      i % 2 === 1 ? "md:order-last" : ""
                    }`}
                  />
                )}
                <div>
                  <h2 className="font-display text-3xl text-primary">{s.title}</h2>
                  <div className="mt-4 space-y-4">
                    <MarkdownLite
                      text={s.body}
                      className="whitespace-pre-line text-lg leading-relaxed text-muted-foreground"
                    />
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {grouped.length > 0 && (
        <section className="bg-accent/30 py-20">
          <div className="mx-auto max-w-7xl px-4 md:px-6">
            <h2 className="text-center font-display text-4xl text-primary">Our People</h2>
            <p className="mt-3 text-center text-muted-foreground">
              Click anyone to read their full bio.
            </p>

            <div className="mt-12 space-y-14">
              {grouped.map(({ category, items }) => (
                <div key={category}>
                  <h3 className="text-center text-xs uppercase tracking-[0.25em] text-gold">
                    {CATEGORY_LABELS[category]}
                  </h3>
                  <div className="mt-6 grid gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                    {items.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setSelected(p)}
                        className="group rounded-xl border border-border bg-card p-6 text-center transition-all hover:-translate-y-1 hover:shadow-lg"
                      >
                        {p.photo_url ? (
                          <img
                            src={p.photo_url}
                            alt={`${p.first_name} ${p.last_name}`}
                            className="mx-auto h-24 w-24 rounded-full object-cover"
                          />
                        ) : (
                          <div className="mx-auto h-24 w-24 rounded-full bg-gradient-to-br from-gold to-primary" />
                        )}
                        <h4 className="mt-5 font-display text-xl text-primary">
                          {p.first_name} {p.last_name}
                        </h4>
                        <div className="text-xs uppercase tracking-widest text-gold">{p.title}</div>
                        {p.description && (
                          <p className="mt-3 text-sm text-muted-foreground">{p.description}</p>
                        )}
                        {p.bio && (
                          <div className="mt-3 text-xs text-primary opacity-0 transition-opacity group-hover:opacity-100">
                            Read bio →
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {aboutBeliefs.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-20 md:px-6">
          <h2 className="text-center font-display text-4xl text-primary">What We Believe</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {aboutBeliefs.map((b) => (
              <div
                key={b.title}
                className="rounded-xl border-l-4 border-gold bg-card p-6 shadow-sm"
              >
                <h3 className="font-display text-2xl text-primary">{t(b.title)}</h3>
                <p className="mt-2 text-muted-foreground">{t(b.body)}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex flex-col items-center text-center">
                  {selected.photo_url ? (
                    <img
                      src={selected.photo_url}
                      alt={`${selected.first_name} ${selected.last_name}`}
                      className="h-28 w-28 rounded-full object-cover"
                    />
                  ) : (
                    <div className="h-28 w-28 rounded-full bg-gradient-to-br from-gold to-primary" />
                  )}
                  <DialogTitle className="mt-4 font-display text-2xl text-primary">
                    {selected.first_name} {selected.last_name}
                  </DialogTitle>
                  <div className="text-xs uppercase tracking-widest text-gold">
                    {selected.title}
                  </div>
                </div>
              </DialogHeader>
              {selected.description && (
                <p className="text-sm font-medium text-foreground">{selected.description}</p>
              )}
              {selected.bio && (
                <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {selected.bio}
                </p>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </PublicLayout>
  );
}
