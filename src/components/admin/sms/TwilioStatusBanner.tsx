import { Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";

export function TwilioStatusBanner() {
  return (
    <div className="flex items-start gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        Twilio is not yet configured. Add your credentials in{" "}
        <Link to="/admin/settings" className="font-semibold underline">
          Settings → Integrations
        </Link>
        , then update the Supabase secrets.
      </div>
    </div>
  );
}
