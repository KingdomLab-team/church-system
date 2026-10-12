import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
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
import { toast } from "sonner";
import { Send } from "lucide-react";
import { TwilioStatusBanner } from "@/components/admin/sms/TwilioStatusBanner";
import { MessageComposer } from "@/components/admin/sms/MessageComposer";
import { RecipientPicker, type Mode, type Recipient } from "@/components/admin/sms/RecipientPicker";
import { SendsLog } from "@/components/admin/sms/SendsLog";
import { SmsInbox } from "@/components/admin/sms/SmsInbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { sendSms } from "@/utils/sms.functions";
import { getIntegrationStatus } from "@/utils/integration-status.functions";

export const Route = createFileRoute("/admin/sms")({
  head: () => ({ meta: [{ title: "SMS Center · Admin" }] }),
  component: SmsPage,
});

function SmsPage() {
  const sendSmsFn = useServerFn(sendSms);
  const fetchIntegrationStatus = useServerFn(getIntegrationStatus);
  const [twilioConfigured, setTwilioConfigured] = useState<boolean | null>(null);
  const [mode, setMode] = useState<Mode>("individual");
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    void (async () => {
      try {
        const status = await fetchIntegrationStatus();
        setTwilioConfigured(status.twilio);
      } catch {
        setTwilioConfigured(false);
      }
    })();
  }, [fetchIntegrationStatus]);

  const handleRecipientsChange = useCallback((r: Recipient[]) => setRecipients(r), []);

  const canSend =
    !sending && twilioConfigured === true && recipients.length > 0 && body.trim().length > 0;

  async function doSend() {
    setSending(true);
    try {
      const res = await sendSmsFn({
        data: {
          recipients: recipients.map((r) => ({
            phone: r.phone,
            first_name: r.first_name,
            contact_id: r.contact_id,
          })),
          template: body,
        },
      });
      if (!res.ok) {
        if (res.reason === "not_configured") {
          toast.error("Twilio is not configured", {
            description: "Add your credentials in Settings → Integrations.",
          });
          setTwilioConfigured(false);
        } else if (res.reason === "forbidden") {
          toast.error("You don't have permission to send SMS.");
        }
      } else {
        if (res.failed === 0) {
          toast.success(`Sent ${res.sent} message${res.sent === 1 ? "" : "s"}.`);
          setBody("");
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
    if (mode === "all") setConfirmOpen(true);
    else void doSend();
  }

  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Messaging</div>
      <h1 className="mt-2 font-display text-4xl text-primary">SMS Center</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Send text messages, read replies, and manage conversations — powered by Twilio.
      </p>

      {twilioConfigured === false && (
        <div className="mt-6">
          <TwilioStatusBanner />
        </div>
      )}

      <Tabs defaultValue="inbox" className="mt-6">
        <TabsList>
          <TabsTrigger value="inbox">Inbox</TabsTrigger>
          <TabsTrigger value="compose">Compose</TabsTrigger>
          <TabsTrigger value="log">Send Log</TabsTrigger>
        </TabsList>

        <TabsContent value="inbox" className="mt-6">
          <SmsInbox />
        </TabsContent>

        <TabsContent value="compose" className="mt-6">
          <div className="space-y-5 rounded-xl border border-border bg-card p-5">
            <RecipientPicker
              mode={mode}
              onModeChange={setMode}
              onRecipientsChange={handleRecipientsChange}
            />
            <MessageComposer value={body} onChange={setBody} disabled={sending} />
            <div className="flex justify-end">
              <Button onClick={onSendClick} disabled={!canSend} size="lg">
                <Send className="mr-2 h-4 w-4" />
                {sending
                  ? "Sending…"
                  : `Send to ${recipients.length} recipient${recipients.length === 1 ? "" : "s"}`}
              </Button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="log" className="mt-6">
          <SendsLog refreshKey={refreshKey} />
        </TabsContent>
      </Tabs>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send to {recipients.length} contacts?</AlertDialogTitle>
            <AlertDialogDescription>
              This will send your message to every eligible contact with a phone number and SMS
              opt-in. This action can't be undone.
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
