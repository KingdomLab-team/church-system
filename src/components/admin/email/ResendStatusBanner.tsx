import { Link } from "@tanstack/react-router";
import { AlertTriangle } from "lucide-react";

export function ResendStatusBanner() {
  return (
    <div className="flex items-start gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-900 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <div className="font-semibold">Resend isn't configured yet</div>
        <p className="mt-1">
          Add your Resend API key and sender address in{" "}
          <Link to="/admin/settings" className="underline">
            Settings → Integrations
          </Link>{" "}
          before sending email.
        </p>
      </div>
    </div>
  );
}
