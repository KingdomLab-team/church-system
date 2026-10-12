import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  getMyPreferences,
  updateMyPreferences,
  type PrefsRow,
} from "@/utils/preferences.functions";

export function CommunicationPreferences() {
  const [prefs, setPrefs] = useState<PrefsRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await getMyPreferences();
        setPrefs(res.prefs);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to load preferences");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function update(patch: Partial<PrefsRow>) {
    if (!prefs) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSaving(true);
    try {
      await updateMyPreferences({ data: patch });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <section className="mt-14 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
        Loading preferences…
      </section>
    );
  }
  if (!prefs) return null;

  const Row = ({
    id,
    label,
    checked,
    disabled,
    onChange,
  }: {
    id: string;
    label: string;
    checked: boolean;
    disabled?: boolean;
    onChange: (v: boolean) => void;
  }) => (
    <div className={`flex items-center justify-between py-2 ${disabled ? "opacity-50" : ""}`}>
      <Label htmlFor={id} className="text-sm">
        {label}
      </Label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );

  return (
    <section className="mt-14">
      <div className="flex items-center gap-2">
        <Bell className="h-5 w-5 text-gold" />
        <h2 className="font-display text-2xl text-primary">Communication Preferences</h2>
        {saving && <span className="text-xs text-muted-foreground">Saving…</span>}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose which messages you'd like to receive from the church.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="font-display text-lg text-primary">Email</h3>
          <Row
            id="email_all"
            label="All email"
            checked={prefs.email_all}
            onChange={(v) => update({ email_all: v })}
          />
          <div className="mt-1 border-t border-border pt-2">
            <Row
              id="email_newsletter"
              label="Weekly newsletter"
              checked={prefs.email_newsletter}
              disabled={!prefs.email_all}
              onChange={(v) => update({ email_newsletter: v })}
            />
            <Row
              id="email_prayer"
              label="Prayer requests"
              checked={prefs.email_prayer_requests}
              disabled={!prefs.email_all}
              onChange={(v) => update({ email_prayer_requests: v })}
            />
            <Row
              id="email_programs"
              label="Updates for programs I've registered for"
              checked={prefs.email_program_updates}
              disabled={!prefs.email_all}
              onChange={(v) => update({ email_program_updates: v })}
            />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="font-display text-lg text-primary">Text messages</h3>
          <Row
            id="sms_all"
            label="All text messages"
            checked={prefs.sms_all}
            onChange={(v) => update({ sms_all: v })}
          />
          <div className="mt-1 border-t border-border pt-2">
            <Row
              id="sms_prayer"
              label="Prayer requests"
              checked={prefs.sms_prayer_requests}
              disabled={!prefs.sms_all}
              onChange={(v) => update({ sms_prayer_requests: v })}
            />
            <Row
              id="sms_programs"
              label="Updates for programs I've registered for"
              checked={prefs.sms_program_updates}
              disabled={!prefs.sms_all}
              onChange={(v) => update({ sms_program_updates: v })}
            />
          </div>
        </div>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        You'll still receive critical account messages (sign-in, security).
      </p>
    </section>
  );
}
