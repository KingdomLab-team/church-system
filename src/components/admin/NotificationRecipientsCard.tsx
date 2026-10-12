import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  listNotificationConfig,
  saveNotificationRecipient,
  saveOfficeEmail,
  sendTestNotification,
} from "@/utils/notifications.functions";
import { ALL_TRIGGER_KEYS, TRIGGER_LABELS, type TriggerKey } from "@/utils/notifications.shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { ChevronDown, Send, Save } from "lucide-react";

interface StaffMember {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
}

interface RecipientConfig {
  staff_user_ids: string[];
  extra_emails: string[];
  forward_to_office: boolean;
}

export function NotificationRecipientsCard({ readOnly }: { readOnly: boolean }) {
  const list = useServerFn(listNotificationConfig);
  const save = useServerFn(saveNotificationRecipient);
  const saveOffice = useServerFn(saveOfficeEmail);
  const test = useServerFn(sendTestNotification);

  const [loading, setLoading] = useState(true);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [office, setOffice] = useState("");
  const [config, setConfig] = useState<Record<TriggerKey, RecipientConfig>>(
    {} as Record<TriggerKey, RecipientConfig>,
  );
  const [extraInput, setExtraInput] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const r = await list();
      if (r.ok) {
        setStaff(r.staff as StaffMember[]);
        setOffice(r.officeEmail);
        setConfig(r.recipients as Record<TriggerKey, RecipientConfig>);
      } else {
        toast.error("Could not load notification settings");
      }
      setLoading(false);
    })();
  }, [list]);

  const staffName = (s: StaffMember) =>
    [s.first_name, s.last_name].filter(Boolean).join(" ") || s.email || s.id.slice(0, 8);

  const toggleStaff = (key: TriggerKey, id: string) => {
    setConfig((c) => {
      const cur = c[key];
      const ids = cur.staff_user_ids.includes(id)
        ? cur.staff_user_ids.filter((x) => x !== id)
        : [...cur.staff_user_ids, id];
      return { ...c, [key]: { ...cur, staff_user_ids: ids } };
    });
  };

  const addExtraEmail = (key: TriggerKey) => {
    const raw = (extraInput[key] ?? "").trim().toLowerCase();
    if (!raw) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
      toast.error("Invalid email");
      return;
    }
    setConfig((c) => ({
      ...c,
      [key]: {
        ...c[key],
        extra_emails: c[key].extra_emails.includes(raw)
          ? c[key].extra_emails
          : [...c[key].extra_emails, raw],
      },
    }));
    setExtraInput((s) => ({ ...s, [key]: "" }));
  };

  const removeExtraEmail = (key: TriggerKey, email: string) => {
    setConfig((c) => ({
      ...c,
      [key]: { ...c[key], extra_emails: c[key].extra_emails.filter((e) => e !== email) },
    }));
  };

  const setForward = (key: TriggerKey, value: boolean) => {
    setConfig((c) => ({ ...c, [key]: { ...c[key], forward_to_office: value } }));
  };

  const handleSave = async (key: TriggerKey) => {
    setSavingKey(key);
    const cur = config[key];
    const r = await save({ data: { trigger_key: key, ...cur } });
    setSavingKey(null);
    if (r.ok) toast.success("Saved");
    else toast.error("Could not save", { description: r.reason });
  };

  const handleTest = async (key: TriggerKey) => {
    const r = await test({ data: { trigger_key: key } });
    if (r.ok) {
      const sent = (r as { sent?: number }).sent ?? 0;
      const skipped = (r as { skipped?: boolean }).skipped;
      if (skipped) toast.warning("Test skipped — no recipients or email not configured");
      else toast.success(`Test sent to ${sent} recipient${sent === 1 ? "" : "s"}`);
    } else {
      toast.error("Test failed");
    }
  };

  const handleSaveOffice = async () => {
    const r = await saveOffice({ data: { email: office.trim() } });
    if (r.ok) toast.success("Office email saved");
    else toast.error("Could not save", { description: r.reason });
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-border bg-card p-6">
        <p className="text-sm text-muted-foreground">Loading notification settings…</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="font-display text-xl text-primary">Notification Recipients</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Choose which admins (and optional extra addresses) receive an email when each form is
        submitted or a child check-out override is performed. Optionally forward to the church
        office email.
      </p>

      <div className="mt-6 border-t border-border pt-6">
        <Label htmlFor="office-email" className="text-sm">
          Church office email
        </Label>
        <p className="text-xs text-muted-foreground">
          Used when "Forward to office" is enabled below.
        </p>
        <div className="mt-2 flex gap-2">
          <Input
            id="office-email"
            type="email"
            value={office}
            disabled={readOnly}
            onChange={(e) => setOffice(e.target.value)}
            placeholder="office@yourchurch.org"
            className="max-w-md"
          />
          <Button onClick={handleSaveOffice} disabled={readOnly} size="sm">
            <Save className="mr-1 h-4 w-4" /> Save
          </Button>
        </div>
      </div>

      <div className="mt-6 space-y-6 border-t border-border pt-6">
        {ALL_TRIGGER_KEYS.map((key) => {
          const cur = config[key] ?? {
            staff_user_ids: [],
            extra_emails: [],
            forward_to_office: false,
          };
          const selectedNames = staff
            .filter((s) => cur.staff_user_ids.includes(s.id))
            .map(staffName);

          return (
            <div key={key} className="rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-primary">{TRIGGER_LABELS[key]}</h3>
                  <p className="text-xs text-muted-foreground">Trigger: {key}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleTest(key)}
                    disabled={readOnly}
                  >
                    <Send className="mr-1 h-4 w-4" /> Test
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleSave(key)}
                    disabled={readOnly || savingKey === key}
                  >
                    <Save className="mr-1 h-4 w-4" />
                    {savingKey === key ? "Saving…" : "Save"}
                  </Button>
                </div>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div>
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                    Staff recipients
                  </Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        disabled={readOnly}
                        className="mt-2 w-full justify-between font-normal"
                      >
                        <span className="truncate text-left">
                          {selectedNames.length === 0
                            ? "Select staff…"
                            : `${selectedNames.length} selected`}
                        </span>
                        <ChevronDown className="ml-2 h-4 w-4 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-72 p-0" align="start">
                      <div className="max-h-64 overflow-auto p-2">
                        {staff.length === 0 ? (
                          <p className="p-2 text-sm text-muted-foreground">
                            No staff/admin users found.
                          </p>
                        ) : (
                          staff.map((s) => (
                            <label
                              key={s.id}
                              className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted"
                            >
                              <Checkbox
                                checked={cur.staff_user_ids.includes(s.id)}
                                onCheckedChange={() => toggleStaff(key, s.id)}
                              />
                              <span className="flex-1 text-sm">
                                {staffName(s)}
                                {s.email ? (
                                  <span className="ml-1 text-xs text-muted-foreground">
                                    {s.email}
                                  </span>
                                ) : null}
                              </span>
                            </label>
                          ))
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
                  {selectedNames.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {selectedNames.map((n) => (
                        <Badge key={n} variant="secondary">
                          {n}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                    Extra emails
                  </Label>
                  <div className="mt-2 flex gap-2">
                    <Input
                      type="email"
                      placeholder="name@example.com"
                      value={extraInput[key] ?? ""}
                      disabled={readOnly}
                      onChange={(e) => setExtraInput((s) => ({ ...s, [key]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addExtraEmail(key);
                        }
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => addExtraEmail(key)}
                      disabled={readOnly}
                    >
                      Add
                    </Button>
                  </div>
                  {cur.extra_emails.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {cur.extra_emails.map((e) => (
                        <Badge
                          key={e}
                          variant="outline"
                          className="cursor-pointer"
                          onClick={() => !readOnly && removeExtraEmail(key, e)}
                          title="Click to remove"
                        >
                          {e} ×
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-4">
                <div>
                  <Label htmlFor={`forward-${key}`} className="text-sm">
                    Forward to church office
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Also send a copy to the office email above.
                  </p>
                </div>
                <Switch
                  id={`forward-${key}`}
                  checked={cur.forward_to_office}
                  disabled={readOnly}
                  onCheckedChange={(v) => setForward(key, v)}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
