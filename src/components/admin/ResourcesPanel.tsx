import { ExternalLink } from "lucide-react";
import { resolveResources, hasResources } from "@/lib/resources";

/**
 * The read-only face of Settings → Training & Resources, shown on the admin
 * dashboard. Renders nothing at all until a church has filled it in, so a fresh
 * install has no empty box and no vendor's name on it.
 */
export function ResourcesPanel({ settings }: { settings: Record<string, string> }) {
  const resources = resolveResources(settings);
  if (!hasResources(resources)) return null;

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="font-display text-xl text-primary">{resources.title}</h2>
      {resources.description && (
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{resources.description}</p>
      )}
      {resources.links.length > 0 && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {resources.links.map((link) => (
            <li key={link.url}>
              <a
                href={link.url}
                target="_blank"
                rel="noreferrer noopener"
                className="flex items-start gap-2 rounded-md border border-border px-3 py-2 text-sm transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>
                  <span className="font-medium">{link.label}</span>
                  {link.description && (
                    <span className="block text-xs text-muted-foreground">{link.description}</span>
                  )}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
