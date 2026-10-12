import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Send } from "lucide-react";
import { ResendStatusBanner } from "@/components/admin/email/ResendStatusBanner";
import {
  RecipientPicker,
  type Mode,
  type EmailRecipient,
} from "@/components/admin/email/RecipientPicker";
import { RichTextEditor } from "@/components/admin/email/RichTextEditor";
import { TemplateManager } from "@/components/admin/email/TemplateManager";
import { EmailLog } from "@/components/admin/email/EmailLog";
import { NewsletterComposer } from "@/components/admin/email/NewsletterComposer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { sendEmail } from "@/utils/email.functions";
import { getIntegrationStatus } from "@/utils/integration-status.functions";

export const Route = createFileRoute("/admin/email")({
  head: () => ({ meta: [{ title: "Email Center · Admin" }] }),
  component: EmailPage,
});

function EmailPage() {
  const sendEmailFn = useServerFn(sendEmail);
  const fetchIntegrationStatus = useServerFn(getIntegrationStatus);
  const [resendConfigured, setResendConfigured] = useState<boolean | null>(null);

  const [mode, setMode] = useState<Mode>("individual");
  const [recipients, setRecipients] = useState<EmailRecipient[]>([]);
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [templateId, setTemplateId] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    void (async () => {
      try {
        const status = await fetchIntegrationStatus();
        setResendConfigured(status.resend);
      } catch {
        setResendConfigured(false);
      }
    })();
  }, [fetchIntegrationStatus]);

  const handleRecipientsChange = useCallback((r: EmailRecipient[]) => setRecipients(r), []);

  const bodyText = html.replace(/<[^>]+>/g, "").trim();
  const canSend =
    !sending &&
    resendConfigured === true &&
    recipients.length > 0 &&
    subject.trim().length > 0 &&
    bodyText.length > 0;

  async function doSend() {
    setSending(true);
    try {
      const res = await sendEmailFn({
        data: {
          recipients: recipients.map((r) => ({
            email: r.email,
            first_name: r.first_name,
            contact_id: r.contact_id,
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
          setResendConfigured(false);
        } else if (res.reason === "forbidden") {
          toast.error("You don't have permission to send email.");
        }
      } else {
        if (res.failed === 0) {
          toast.success(`Sent ${res.sent} email${res.sent === 1 ? "" : "s"}.`);
        } else {
          toast.warning(`Sent ${res.sent}, ${res.failed} failed.`, {
            description: "Check the log below for details.",
          });
        }
        setRefreshKey((k) => k + 1);
      }
    } catch (e) {
      toast.error("Send failed", {
        description: e instanceof Error ? e.message : "Unknown error",
      });
    } finally {
      setSending(false);
    }
  }

  function onSendClick() {
    if (mode === "all" || mode === "newsletter") setConfirmOpen(true);
    else void doSend();
  }

  function handleLoadTemplate(s: string, h: string, id: string | null) {
    setSubject(s);
    setHtml(h);
    setTemplateId(id);
  }

  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Messaging</div>
      <h1 className="mt-2 font-display text-4xl text-primary">Email Center</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Send rich-text emails to individual contacts, tagged segments, or your full list — powered
        by Resend.
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="space-y-5 rounded-xl border border-border bg-card p-5">
          <Tabs defaultValue="compose">
            <TabsList>
              <TabsTrigger value="compose">Compose Email</TabsTrigger>
              <TabsTrigger value="newsletter">Weekly Newsletter</TabsTrigger>
            </TabsList>

            <TabsContent value="compose" className="mt-5 space-y-5">
              <h2 className="font-display text-xl text-primary">Compose</h2>

              {resendConfigured === false && <ResendStatusBanner />}

              <TemplateManager
                currentSubject={subject}
                currentHtml={html}
                onLoad={handleLoadTemplate}
                selectedId={templateId}
                onSelectedIdChange={setTemplateId}
              />

              <RecipientPicker
                mode={mode}
                onModeChange={setMode}
                onRecipientsChange={handleRecipientsChange}
              />

              <div className="space-y-2">
                <Label htmlFor="email-subject">Subject</Label>
                <Input
                  id="email-subject"
                  placeholder="Subject — supports {{first_name}}"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  maxLength={500}
                  disabled={sending}
                />
              </div>

              <div className="space-y-2">
                <Label>Message</Label>
                <RichTextEditor value={html} onChange={setHtml} disabled={sending} />
                <p className="text-xs text-muted-foreground">
                  Use <code>{"{{first_name}}"}</code> to personalize. Replaced with the contact's
                  first name, or "Friend" if blank. An unsubscribe link is added automatically.
                </p>
              </div>

              <div className="flex justify-end">
                <Button onClick={onSendClick} disabled={!canSend} size="lg">
                  <Send className="mr-2 h-4 w-4" />
                  {sending
                    ? "Sending…"
                    : `Send to ${recipients.length} recipient${recipients.length === 1 ? "" : "s"}`}
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="newsletter" className="mt-5 space-y-5">
              <h2 className="font-display text-xl text-primary">Weekly Newsletter</h2>
              {resendConfigured === false && <ResendStatusBanner />}
              <NewsletterComposer refresh={() => setRefreshKey((k) => k + 1)} />
            </TabsContent>
          </Tabs>
        </div>

        <EmailLog refreshKey={refreshKey} />
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send to {recipients.length} contacts?</AlertDialogTitle>
            <AlertDialogDescription>
              This will email every eligible contact with an email address who hasn't unsubscribed.
              This action can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmOpen(false);
                void doSend();
              }}
            >
              Send
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
