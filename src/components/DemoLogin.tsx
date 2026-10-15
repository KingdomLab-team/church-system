import { Button } from "@/components/ui/button";
import { useDemoSignIn } from "@/hooks/useDemoSignIn";
import { useFeatures } from "@/hooks/useFeatures";
import { DEMO_ACCOUNTS, type DemoRole } from "@/lib/demo";

/** One-click entry to a showcase install. Renders nothing outside demo mode. */
export function DemoLogin() {
  const { busy, signInAs } = useDemoSignIn();
  const { demo } = useFeatures();
  if (!demo) return null;

  return (
    <div className="mt-6 space-y-3 rounded-xl border border-gold/40 bg-gold/10 p-4">
      <p className="text-sm font-medium text-primary">Take a look around, no sign-up needed</p>
      {(Object.keys(DEMO_ACCOUNTS) as DemoRole[]).map((role) => (
        <div key={role}>
          <Button
            type="button"
            className="w-full"
            variant={role === "admin" ? "default" : "outline"}
            disabled={busy !== null}
            onClick={() => void signInAs(role)}
          >
            {busy === role ? "Opening…" : DEMO_ACCOUNTS[role].label}
          </Button>
          <p className="mt-1 text-xs text-muted-foreground">{DEMO_ACCOUNTS[role].description}</p>
        </div>
      ))}
    </div>
  );
}
