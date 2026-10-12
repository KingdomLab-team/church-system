import { ReactNode } from "react";

export function AdminPlaceholder({
  eyebrow,
  title,
  description,
  checklist,
}: {
  eyebrow: string;
  title: string;
  description: string;
  checklist?: string[];
}) {
  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">{eyebrow}</div>
      <h1 className="mt-2 font-display text-4xl text-primary">{title}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">{description}</p>

      <div className="mt-10 max-w-2xl rounded-xl border border-dashed border-border bg-card p-8">
        <div className="text-sm font-semibold text-primary">Coming in the next iteration</div>
        {checklist && (
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            {checklist.map((c) => (
              <li key={c}>• {c}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
