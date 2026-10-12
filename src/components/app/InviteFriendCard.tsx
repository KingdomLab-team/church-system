import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { UserPlus, Mail, MessageSquare, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { useServerFn } from "@tanstack/react-start";
import { inviteFriend, listMyFriendInvites } from "@/utils/friend-invites.functions";
import { useChurchSettings } from "@/hooks/useChurchSettings";

interface SentInvite {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  status: string;
  created_at: string;
}

export function InviteFriendCard() {
  const church = useChurchSettings();
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState<{ first_name: string; email: string } | null>(null);
  const [history, setHistory] = useState<SentInvite[]>([]);
  const [copied, setCopied] = useState(false);

  const inviteFn = useServerFn(inviteFriend);
  const listFn = useServerFn(listMyFriendInvites);

  const refresh = async () => {
    try {
      const rows = await listFn();
      setHistory(rows as SentInvite[]);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      email: String(fd.get("email") ?? "").trim(),
      first_name: String(fd.get("first_name") ?? "").trim(),
      last_name: String(fd.get("last_name") ?? "").trim(),
    };
    if (!payload.email || !payload.first_name || !payload.last_name) {
      toast.error("Please fill in all fields.");
      return;
    }
    if (!isLikelyEmail(payload.email)) {
      toast.error(EMAIL_ERROR);
      return;
    }
    setSubmitting(true);
    try {
      const res = await inviteFn({ data: payload });
      if (res.status === "already_member") {
        toast.info(`${payload.first_name} already has an account.`);
        setOpen(false);
      } else {
        setSent({ first_name: payload.first_name, email: payload.email });
        toast.success("Invitation sent!");
      }
      void refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send invite.");
    } finally {
      setSubmitting(false);
    }
  };

  const nudgeMessage = sent
    ? `Hi ${sent.first_name}, I just invited you to join the ${church.name} app. Check your email (and your spam folder just in case) for the invite link!`
    : "";

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(nudgeMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy.");
    }
  };

  const reset = () => {
    setSent(null);
    setOpen(false);
  };

  const statusLabel = (s: string) => {
    if (s === "sent") return "Sent";
    if (s === "already_member") return "Already a member";
    return "Failed";
  };

  return (
    <section className="mt-14">
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gold/15 text-gold">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl text-primary">Invite a Friend</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Know someone who'd love our church? Send them an invite to the app.
              </p>
            </div>
          </div>
          <Dialog
            open={open}
            onOpenChange={(o) => {
              setOpen(o);
              if (!o) setSent(null);
            }}
          >
            <DialogTrigger asChild>
              <Button variant="hero">
                <UserPlus className="mr-1 h-4 w-4" /> Invite a Friend
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{sent ? "Invitation sent!" : "Invite a Friend"}</DialogTitle>
              </DialogHeader>
              {!sent ? (
                <form onSubmit={onSubmit} className="space-y-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <Input name="first_name" required placeholder="First name" maxLength={80} />
                    <Input name="last_name" required placeholder="Last name" maxLength={80} />
                  </div>
                  <Input
                    name="email"
                    type="email"
                    required
                    placeholder="Email address"
                    maxLength={255}
                  />
                  <p className="text-xs text-muted-foreground">
                    We'll send them an email invite mentioning your name.
                  </p>
                  <Button type="submit" variant="hero" className="w-full" disabled={submitting}>
                    {submitting ? "Sending…" : "Send Invitation"}
                  </Button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-lg border border-gold/40 bg-gold/10 p-4 text-sm">
                    <p className="font-medium text-foreground">
                      We've emailed {sent.first_name} an invite.
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      Please give them a heads-up to check their inbox — and their{" "}
                      <strong>spam/junk folder</strong> — so they don't miss it.
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                    {nudgeMessage}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={copyMessage}>
                      {copied ? (
                        <Check className="mr-1 h-4 w-4" />
                      ) : (
                        <Copy className="mr-1 h-4 w-4" />
                      )}
                      {copied ? "Copied" : "Copy message"}
                    </Button>
                    <Button type="button" variant="outline" size="sm" asChild>
                      <a href={`sms:?body=${encodeURIComponent(nudgeMessage)}`}>
                        <MessageSquare className="mr-1 h-4 w-4" /> Text
                      </a>
                    </Button>
                    <Button type="button" variant="outline" size="sm" asChild>
                      <a
                        href={`mailto:${encodeURIComponent(sent.email)}?subject=${encodeURIComponent(
                          "Check your email for an invite",
                        )}&body=${encodeURIComponent(nudgeMessage)}`}
                      >
                        <Mail className="mr-1 h-4 w-4" /> Email
                      </a>
                    </Button>
                  </div>
                  <Button type="button" variant="hero" className="w-full" onClick={reset}>
                    Done
                  </Button>
                </div>
              )}
            </DialogContent>
          </Dialog>
        </div>

        {history.length > 0 && (
          <div className="mt-6 border-t border-border pt-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Your recent invites
            </div>
            <ul className="mt-2 divide-y divide-border">
              {history.map((h) => (
                <li
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <div>
                    <span className="font-medium">
                      {h.first_name} {h.last_name}
                    </span>{" "}
                    <span className="text-muted-foreground">· {h.email}</span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span
                      className={
                        h.status === "sent"
                          ? "text-emerald-600"
                          : h.status === "already_member"
                            ? "text-muted-foreground"
                            : "text-destructive"
                      }
                    >
                      {statusLabel(h.status)}
                    </span>
                    <span>{new Date(h.created_at).toLocaleDateString()}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
