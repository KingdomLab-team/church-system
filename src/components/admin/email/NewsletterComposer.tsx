import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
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
import { toast } from "sonner";
import { Send, FileText } from "lucide-react";
import { sendEmail } from "@/utils/email.functions";

interface Subscriber {
  id: string;
  email: string;
  first_name: string | null;
}

interface Props {
  refresh: () => void;
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "newsletter"
  );
}

export function NewsletterComposer({ refresh }: Props) {
  const sendEmailFn = useServerFn(sendEmail);
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [issueLabel, setIssueLabel] = useState("");
  const [intro, setIntro] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("contacts")
        .select("id, first_name, email")
        .not("email", "is", null)
        .eq("unsubscribed_email", false)
        .eq("newsletter_opt_in", true);
      setSubscribers(
        ((data ?? []) as Array<{ id: string; first_name: string | null; email: string | null }>)
          .filter((c) => !!c.email)
          .map((c) => ({ id: c.id, email: c.email!, first_name: c.first_name })),
      );
      setLoading(false);
    })();
  }, []);

  const canSend = !sending && !!file && subscribers.length > 0;

  async function doSend() {
    if (!file) return;
    setSending(true);
    try {
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, "0");
      const dd = String(today.getDate()).padStart(2, "0");
      const labelSlug = slugify(issueLabel || `${yyyy}-${mm}-${dd}`);
      const path = `${yyyy}/${yyyy}-${mm}-${dd}-${labelSlug}.pdf`;

      const upload = await supabase.storage
        .from("newsletters")
        .upload(path, file, { contentType: "application/pdf", upsert: true });
      if (upload.error) throw upload.error;

      const { data: pub } = supabase.storage.from("newsletters").getPublicUrl(path);
      const url = pub.publicUrl;

      const issue = issueLabel.trim() || `${yyyy}-${mm}-${dd}`;
      const subject = `Weekly Newsletter — ${issue}`;
      const introHtml = intro.trim()
        ? `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#333">${escapeHtml(intro).replace(/\n/g, "<br/>")}</p>`
        : "";
      const html = `
        <div style="font-family:Georgia,serif;max-width:600px;margin:0 auto;padding:24px">
          <h1 style="font-size:22px;color:#1e3a5f;margin:0 0 8px">Hello {{first_name}},</h1>
          <p style="margin:0 0 16px;font-size:15px;color:#444">Here's the latest weekly newsletter (${escapeHtml(issue)}).</p>
          ${introHtml}
          <p style="margin:24px 0">
            <a href="${url}" style="display:inline-block;background:#1e3a5f;color:#fff;text-decoration:none;padding:12px 24px;border-radius:6px;font-weight:600">
              Read the Newsletter (PDF)
            </a>
          </p>
          <p style="margin:24px 0 0;font-size:13px;color:#777">Or open directly: <a href="${url}" style="color:#1e3a5f">${url}</a></p>
        </div>
      `.trim();

      const res = await sendEmailFn({
        data: {
          recipients: subscribers.map((s) => ({
            email: s.email,
            first_name: s.first_name,
            contact_id: s.id,
          })),
          subject,
          html,
        },
      });
      if (!res.ok) {
        if (res.reason === "not_configured") {
          toast.error("Resend isn't configured", {
            description: "Add your API key and sender address in Settings → Integrations.",
          });
        } else if (res.reason === "forbidden") {
          toast.error("You don't have permission to send email.");
        }
      } else {
        toast.success(`Newsletter sent to ${res.sent} subscriber${res.sent === 1 ? "" : "s"}.`, {
          description: res.failed > 0 ? `${res.failed} failed — see log.` : undefined,
        });
        setFile(null);
        setIssueLabel("");
        setIntro("");
        refresh();
      }
    } catch (e) {
      toast.error("Failed to send newsletter", {
        description: e instanceof Error ? e.message : "Unknown error",
      });
    } finally {
      setSending(false);
      setConfirmOpen(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-sm">
        <Badge variant="secondary">{loading ? "…" : subscribers.length}</Badge>
        <span className="text-muted-foreground">
          newsletter subscriber{subscribers.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="space-y-2">
        <Label htmlFor="newsletter-file">Newsletter PDF</Label>
        <Input
          id="newsletter-file"
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            if (f && f.size > 10 * 1024 * 1024) {
              toast.error("PDF must be 10MB or smaller.");
              return;
            }
            setFile(f);
          }}
          disabled={sending}
        />
        {file && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <FileText className="h-3.5 w-3.5" />
            {file.name} · {(file.size / 1024).toFixed(0)} KB
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="newsletter-issue">Issue label (optional)</Label>
        <Input
          id="newsletter-issue"
          placeholder='e.g. "May 6, 2026"'
          value={issueLabel}
          onChange={(e) => setIssueLabel(e.target.value)}
          maxLength={120}
          disabled={sending}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="newsletter-intro">Intro message (optional)</Label>
        <Textarea
          id="newsletter-intro"
          placeholder="A short note to include above the download button…"
          value={intro}
          onChange={(e) => setIntro(e.target.value)}
          rows={4}
          disabled={sending}
        />
      </div>

      <div className="flex justify-end">
        <Button onClick={() => setConfirmOpen(true)} disabled={!canSend} size="lg">
          <Send className="mr-2 h-4 w-4" />
          {sending
            ? "Sending…"
            : `Send to ${subscribers.length} subscriber${subscribers.length === 1 ? "" : "s"}`}
        </Button>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Send newsletter to {subscribers.length} subscribers?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The PDF will be uploaded and emailed to every contact opted in to the newsletter. This
              action can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void doSend()}>Send</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
