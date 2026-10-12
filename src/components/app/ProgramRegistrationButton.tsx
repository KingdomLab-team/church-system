import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { setProgramRegistration, getMyProgramRegistrations } from "@/utils/preferences.functions";

export function ProgramRegistrationButton({ programId }: { programId: string }) {
  const { user } = useAuth();
  const [registered, setRegistered] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) {
      setLoaded(true);
      return;
    }
    void (async () => {
      try {
        const res = await getMyProgramRegistrations();
        setRegistered(res.ids.includes(programId));
      } catch {
        /* ignore */
      } finally {
        setLoaded(true);
      }
    })();
  }, [user, programId]);

  if (!user) return null;
  if (!loaded) return null;

  async function toggle() {
    setBusy(true);
    try {
      await setProgramRegistration({ data: { program_id: programId, register: !registered } });
      setRegistered(!registered);
      toast.success(!registered ? "You'll receive updates" : "Updates turned off");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button size="sm" variant={registered ? "outline" : "default"} disabled={busy} onClick={toggle}>
      {registered ? (
        <>
          <BellOff className="mr-1 h-4 w-4" /> Unsubscribe
        </>
      ) : (
        <>
          <Bell className="mr-1 h-4 w-4" /> Get updates
        </>
      )}
    </Button>
  );
}
