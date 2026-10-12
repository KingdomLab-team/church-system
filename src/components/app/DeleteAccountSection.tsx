import { useState } from "react";
import { Trash2 } from "lucide-react";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { archiveOwnProfile } from "@/utils/account.functions";
import { supabase } from "@/integrations/supabase/client";

export function DeleteAccountSection() {
  const [busy, setBusy] = useState(false);

  async function onDelete() {
    setBusy(true);
    try {
      await archiveOwnProfile();
      toast.success("Your account has been deleted.");
      await supabase.auth.signOut();
      window.location.href = "/";
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete account");
      setBusy(false);
    }
  }

  return (
    <section className="mt-14 rounded-xl border border-destructive/30 bg-destructive/5 p-6">
      <div className="flex items-center gap-2">
        <Trash2 className="h-5 w-5 text-destructive" />
        <h2 className="font-display text-xl text-destructive">Delete my account</h2>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Removes your profile from the church app and signs you out. The church office keeps an
        archived record for historical purposes.
      </p>
      <div className="mt-4">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" disabled={busy}>
              Delete my account
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete your account?</AlertDialogTitle>
              <AlertDialogDescription>
                This will remove your name, contact info, and household link from the app, and sign
                you out. An archived record stays with the church office for reference.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={onDelete}>Delete account</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </section>
  );
}
