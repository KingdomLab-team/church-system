import { useEffect, useState } from "react";
import { AlertTriangle, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getImpersonationOrigin,
  exitImpersonation,
  type ImpersonationOrigin,
} from "@/lib/impersonation";

export function ImpersonationBanner() {
  const [origin, setOrigin] = useState<ImpersonationOrigin | null>(null);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    setOrigin(getImpersonationOrigin());
    const onStorage = () => setOrigin(getImpersonationOrigin());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  if (!origin) return null;

  return (
    <div className="sticky top-0 z-[100] flex items-center justify-between gap-3 border-b-2 border-destructive/40 bg-destructive px-4 py-2 text-sm text-destructive-foreground shadow-md">
      <div className="flex items-center gap-2 font-medium">
        <AlertTriangle className="h-4 w-4" />
        <span>
          Impersonating <strong>{origin.target_name}</strong>
          <span className="hidden sm:inline"> ({origin.target_email})</span>
        </span>
      </div>
      <Button
        size="sm"
        variant="secondary"
        disabled={exiting}
        onClick={async () => {
          setExiting(true);
          await exitImpersonation();
        }}
      >
        <LogOut className="h-3.5 w-3.5" />
        Exit impersonation
      </Button>
    </div>
  );
}
