import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, BellOff, BellRing, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useInstallPrompt } from "@/hooks/useInstallPrompt";
import { usePushSubscription } from "@/hooks/usePushSubscription";
import {
  getMyPreferences,
  updateMyPreferences,
  type PrefsRow,
} from "@/utils/preferences.functions";
import { sendTestPush } from "@/utils/push.functions";
import { PUSH_CATEGORIES, PUSH_CATEGORY_META, type PushCategory } from "@/lib/push";
import { InstallInstructions } from "@/components/app/InstallPrompt";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

const COLUMN: Record<PushCategory, keyof PrefsRow> = {
  announcements: "push_announcements",
  group_updates: "push_group_updates",
  serve: "push_serve",
  checkin: "push_checkin",
  staff: "push_staff",
};

/**
 * Push notifications: the device switch plus per-category preferences.
 * The permission prompt is only ever triggered by a tap on the switch, after
 * a pre-prompt explaining what arrives, because a denied permission is
 * permanent in most browsers.
 */
export function NotificationSettings() {
  const { isStaff } = useAuth();
  const queryClient = useQueryClient();
  const { state, subscribe, unsubscribe } = usePushSubscription();
  const install = useInstallPrompt();
  const test = useServerFn(sendTestPush);
  const [prefs, setPrefs] = useState<PrefsRow | null>(null);
  const [pre, setPre] = useState(false);

  const q = useQuery({
    queryKey: ["app", "prefs"],
    queryFn: () => getMyPreferences(),
    staleTime: 60_000,
  });
  useEffect(() => {
    if (q.data) setPrefs(q.data.prefs);
  }, [q.data]);

  async function update(patch: Partial<PrefsRow>) {
    if (!prefs) return;
    const prev = prefs;
    setPrefs({ ...prefs, ...patch });
    try {
      await updateMyPreferences({ data: patch });
      void queryClient.invalidateQueries({ queryKey: ["app", "prefs"] });
    } catch (e) {
      setPrefs(prev);
      toast.error(e instanceof Error ? e.message : "Could not save");
    }
  }

  async function turnOn() {
    setPre(false);
    const r = await subscribe();
    if (r.ok) toast.success("Notifications are on for this device");
    else toast.error(r.reason ?? "Could not turn on notifications");
  }

  const deviceOn = state.support === "ready" && state.subscribed;

  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <BellRing className="h-5 w-5 text-gold" />
        <h2 className="font-display text-xl text-primary">Push notifications</h2>
      </div>

      {state.configured === false && (
        <div className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
          The church hasn&apos;t turned on push notifications yet. Email and text preferences below
          still apply.
        </div>
      )}

      {state.configured !== false && state.support === "needs_install" && (
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <p className="text-muted-foreground">
              On iPhone and iPad, notifications only work once the app is on your home screen. Add
              it first, open it from there, then come back here to turn notifications on.
            </p>
          </div>
          {install.state && <InstallInstructions state={install.state} nativeReady={false} />}
        </div>
      )}

      {state.configured !== false && state.support === "unsupported" && (
        <div className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
          This browser doesn&apos;t support push notifications. Try the app on your phone.
        </div>
      )}

      {state.configured !== false && state.support === "denied" && (
        <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
          <BellOff className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
          <p className="text-muted-foreground">
            Notifications are blocked for this app in your browser settings. Allow them for this
            site, then come back and try again.
          </p>
        </div>
      )}

      {state.configured !== false && state.support === "ready" && (
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor="push-device" className="text-base">
                Notifications on this device
              </Label>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {deviceOn ? "You'll get notifications here." : "Off for this device."}
              </p>
            </div>
            <Switch
              id="push-device"
              checked={deviceOn}
              disabled={state.busy}
              onCheckedChange={(v) => {
                if (v) setPre(true);
                else void unsubscribe();
              }}
            />
          </div>
          {pre && !deviceOn && (
            <div className="mt-4 rounded-xl bg-muted/60 p-4 text-sm">
              <div className="flex items-center gap-2 font-medium">
                <Bell className="h-4 w-4 text-gold" /> What you&apos;ll receive
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Announcements from the church</li>
                <li>Updates about groups you&apos;re in</li>
                <li>Confirmations for serving and check-in</li>
              </ul>
              <p className="mt-2 text-muted-foreground">
                Your phone will ask once. You can turn any category off below at any time.
              </p>
              <div className="mt-3 flex gap-2">
                <Button
                  className="h-11 flex-1"
                  variant="hero"
                  disabled={state.busy}
                  onClick={() => void turnOn()}
                >
                  Allow notifications
                </Button>
                <Button className="h-11" variant="ghost" onClick={() => setPre(false)}>
                  Not now
                </Button>
              </div>
            </div>
          )}
          {deviceOn && (
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() =>
                void test().then((r) =>
                  r.ok && r.sent > 0
                    ? toast.success("Test sent")
                    : toast.info("Nothing sent", {
                        description: "Try turning notifications off and on.",
                      }),
                )
              }
            >
              Send a test
            </Button>
          )}
        </div>
      )}

      {/* Categories */}
      {q.isPending || !prefs ? (
        <Skeleton className="mt-4 h-40 w-full rounded-2xl" />
      ) : (
        <div className="mt-4 rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between py-1">
            <Label htmlFor="push_all" className="text-sm">
              All push notifications
            </Label>
            <Switch
              id="push_all"
              checked={prefs.push_all}
              onCheckedChange={(v) => void update({ push_all: v })}
            />
          </div>
          <div className="mt-1 border-t border-border pt-1">
            {PUSH_CATEGORIES.filter((c) => !PUSH_CATEGORY_META[c].staffOnly || isStaff).map((c) => (
              <div
                key={c}
                className={`flex items-center justify-between py-2 ${prefs.push_all ? "" : "opacity-50"}`}
              >
                <div>
                  <Label htmlFor={`push-${c}`} className="text-sm">
                    {PUSH_CATEGORY_META[c].label}
                  </Label>
                  <p className="text-xs text-muted-foreground">{PUSH_CATEGORY_META[c].help}</p>
                </div>
                <Switch
                  id={`push-${c}`}
                  checked={Boolean(prefs[COLUMN[c]])}
                  disabled={!prefs.push_all}
                  onCheckedChange={(v) => void update({ [COLUMN[c]]: v } as Partial<PrefsRow>)}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
