import { useState } from "react";
import { BookOpen, Bug, GraduationCap, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { COMMUNITY_CARD_HIDDEN_KEY, community, isCommunityCardHidden } from "@/config/community";

/**
 * A small, dismissable "Docs & help" card on the admin dashboard: the docs,
 * where to report a bug, Kingdom Lab's paid setup for churches that would
 * rather not do it themselves, and its free community for those who want to
 * learn. Hiding it writes
 * `community.card_hidden=true` to app_settings (admins only), so it stays
 * hidden for everyone on this install.
 */
export function CommunityCard({
  settings,
  onHidden,
}: {
  settings: Record<string, string>;
  onHidden: () => void;
}) {
  const { user, isAdmin } = useAuth();
  const [hiding, setHiding] = useState(false);
  if (isCommunityCardHidden(settings)) return null;

  async function hide() {
    if (!user || !isAdmin) return;
    setHiding(true);
    const { error } = await supabase
      .from("app_settings")
      .upsert([{ key: COMMUNITY_CARD_HIDDEN_KEY, value: "true", updated_by: user.id }], {
        onConflict: "key",
      });
    setHiding(false);
    if (error) {
      toast.error("Could not hide this card", { description: error.message });
      return;
    }
    onHidden();
  }

  const rows = [
    {
      icon: BookOpen,
      label: "Docs and source",
      description: "Every guide, from first-week checks to customizing.",
      href: community.docsUrl,
    },
    {
      icon: Bug,
      label: "Report a bug",
      description: "Something in the platform itself is broken? Open an issue.",
      href: community.issuesUrl,
    },
    {
      icon: Wrench,
      label: community.setupName,
      description:
        "Kingdom Lab can set this platform up for your church for a one-time fee. Optional.",
      href: community.setupUrl,
    },
    {
      icon: GraduationCap,
      label: community.learnName,
      description:
        "Hand It to AI is Kingdom Lab's free community. It has a free course on this setup. A paid membership adds live calls. Optional.",
      href: community.learnUrl,
    },
  ];

  return (
    <div className="relative rounded-xl border border-border bg-card p-6">
      {isAdmin && (
        <button
          type="button"
          onClick={hide}
          disabled={hiding}
          aria-label="Hide this card"
          title="Hide this card for everyone on this install"
          className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      <h2 className="font-display text-xl text-primary">Docs &amp; help</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        This platform is free and community-maintained. Here is where to read, where to report, and
        where to get help setting it up.
      </p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {rows.map((r) => (
          <li key={r.href}>
            <a
              href={r.href}
              target="_blank"
              rel="noreferrer"
              className="flex h-full flex-col gap-1 rounded-lg border border-border p-3 text-sm hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="flex items-center gap-2 font-medium text-foreground">
                <r.icon className="h-4 w-4 text-primary" /> {r.label}
              </span>
              <span className="text-xs text-muted-foreground">{r.description}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
