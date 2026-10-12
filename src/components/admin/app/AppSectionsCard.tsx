import { useEffect, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { APP_SECTION_LABELS, HIDEABLE_APP_SECTIONS, parseHiddenSections } from "@/lib/app-settings";

/** Admin → App → Sections: hide the app tabs and sections the church does not use. */
export function AppSectionsCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const [hidden, setHidden] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", "app.hidden_sections")
        .maybeSingle();
      setHidden(parseHiddenSections(data?.value));
      setLoaded(true);
    })();
  }, []);

  async function toggle(section: string, visible: boolean) {
    if (readOnly || !user) return;
    const next = visible ? hidden.filter((s) => s !== section) : [...hidden, section];
    const prev = hidden;
    setHidden(next);
    setSaving(true);
    const { error } = await supabase
      .from("app_settings")
      .upsert(
        { key: "app.hidden_sections", value: next.join(","), updated_by: user.id },
        { onConflict: "key" },
      );
    setSaving(false);
    if (error) {
      setHidden(prev);
      toast.error("Could not update sections", { description: error.message });
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="flex items-center gap-2 font-display text-xl text-primary">
        <LayoutGrid className="h-5 w-5 text-gold" /> Sections
        {saving && <span className="text-xs font-normal text-muted-foreground">Saving…</span>}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Hide the parts of the app your church doesn&apos;t use. Home and More are always shown.
        Changes apply the next time someone opens the app.
      </p>
      {loaded && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {HIDEABLE_APP_SECTIONS.map((s) => {
            const meta = APP_SECTION_LABELS[s];
            const visible = !hidden.includes(s);
            return (
              <div
                key={s}
                className="flex items-start justify-between gap-3 rounded-lg border border-border p-3"
              >
                <div>
                  <Label htmlFor={`app-section-${s}`}>{meta.label}</Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">{meta.help}</p>
                </div>
                <Switch
                  id={`app-section-${s}`}
                  checked={visible}
                  disabled={readOnly}
                  onCheckedChange={(v) => void toggle(s, v)}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
