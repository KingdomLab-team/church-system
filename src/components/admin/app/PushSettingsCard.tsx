import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, KeyRound, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { getPushStatus, generateVapidKeys, sendTestPush } from "@/utils/push.functions";

/**
 * Admin → App → Push notifications. Generates the VAPID keypair (owner-only;
 * the private key is a secret) and shows how many devices are subscribed.
 */
export function PushSettingsCard() {
  const { isSuperadmin } = useAuth();
  const fetchStatus = useServerFn(getPushStatus);
  const generate = useServerFn(generateVapidKeys);
  const test = useServerFn(sendTestPush);
  const [status, setStatus] = useState<{
    configured: boolean;
    publicKey: string;
    subscriptions: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetchStatus();
      if (r.ok)
        setStatus({
          configured: r.configured,
          publicKey: r.publicKey,
          subscriptions: r.subscriptions,
        });
    } catch {
      /* not staff */
    }
  }, [fetchStatus]);
  useEffect(() => {
    void load();
  }, [load]);

  async function doGenerate(rotate: boolean) {
    setBusy(true);
    try {
      const r = await generate({ data: { rotate } });
      if (!r.ok) {
        toast.error(
          r.reason === "forbidden" ? "Only the owner can generate keys." : String(r.reason),
        );
        return;
      }
      toast.success(rotate ? "Keys rotated" : "Push notifications are ready");
      await load();
    } finally {
      setBusy(false);
      setConfirmRotate(false);
    }
  }

  async function doTest() {
    setBusy(true);
    try {
      const r = await test();
      if (!r.ok) return toast.error("Generate keys first.");
      if (r.sent === 0) {
        toast.info("No subscribed devices for your account yet", {
          description:
            "Open the app on your phone and turn on notifications under More → Notifications.",
        });
      } else {
        toast.success(`Sent to ${r.sent} device${r.sent === 1 ? "" : "s"}`);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="flex items-center gap-2 font-display text-xl text-primary">
        <BellRing className="h-5 w-5 text-gold" /> Push notifications
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Announcements, group updates, serve reminders, and check-in confirmations can reach phones
        that have the app installed. A one-time key generation turns this on.
      </p>

      {status && (
        <div className="mt-5 space-y-3">
          <div className="flex items-start gap-3 rounded-lg border border-border p-4">
            {status.configured ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            )}
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-medium">
                {status.configured ? "Keys generated" : "Not set up yet"}
              </div>
              <div className="mt-0.5 text-muted-foreground">
                {status.configured
                  ? `${status.subscriptions} device${status.subscriptions === 1 ? "" : "s"} subscribed.`
                  : "No one can subscribe until the owner generates keys."}
              </div>
              {status.configured && (
                <div className="mt-2 break-all font-mono text-[11px] text-muted-foreground">
                  Public key: {status.publicKey}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {!status.configured ? (
              <Button disabled={!isSuperadmin || busy} onClick={() => void doGenerate(false)}>
                <KeyRound className="mr-2 h-4 w-4" /> Generate keys
              </Button>
            ) : (
              <>
                <Button variant="outline" disabled={busy} onClick={() => void doTest()}>
                  Send me a test notification
                </Button>
                <Button
                  variant="ghost"
                  disabled={!isSuperadmin || busy}
                  onClick={() => setConfirmRotate(true)}
                >
                  Rotate keys
                </Button>
              </>
            )}
          </div>
          {!isSuperadmin && (
            <p className="text-xs text-muted-foreground">
              Only the owner (super admin) can generate or rotate keys.
            </p>
          )}
        </div>
      )}

      <AlertDialog open={confirmRotate} onOpenChange={setConfirmRotate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rotate push keys?</AlertDialogTitle>
            <AlertDialogDescription>
              Every phone currently subscribed ({status?.subscriptions ?? 0}) will stop receiving
              notifications until the person turns them back on in the app. Only do this if the
              private key was exposed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void doGenerate(true)}>Rotate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
