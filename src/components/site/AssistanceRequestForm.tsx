import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { notifyAssistanceRequest } from "@/utils/notifications.functions";
import { Link } from "@tanstack/react-router";
import { HandHeart, HelpingHand, Heart } from "lucide-react";
import { SmsConsentCheckbox } from "@/components/site/SmsConsentDisclosure";
import { buildSmsConsentText } from "@/lib/sms-consent";
import { useChurchSettings } from "@/hooks/useChurchSettings";

type Kind = "prayer" | "financial" | "resource";

export function AssistanceRequestForm() {
  const church = useChurchSettings();
  const smsConsentText = buildSmsConsentText(church.name, church.phone);
  const { user } = useAuth();
  const [kind, setKind] = useState<Kind>("prayer");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if ((kind === "financial" || kind === "resource") && !user) {
      toast.error("Please sign in to submit this kind of request.");
      return;
    }
    const fd = new FormData(e.currentTarget);
    const phone = String(fd.get("phone") || "").trim() || null;
    const smsConsent = fd.get("sms_consent") === "on";
    const payload = {
      user_id: user?.id ?? null,
      submitter_name: String(fd.get("name") || "").trim(),
      submitter_email: String(fd.get("email") || "").trim() || null,
      submitter_phone: phone,
      kind,
      subject: String(fd.get("subject") || "").trim(),
      details: String(fd.get("details") || "").trim() || null,
      is_confidential: true,
    };
    if (!payload.submitter_name || !payload.subject) {
      toast.error("Name and subject are required.");
      return;
    }
    if (payload.submitter_email && !isLikelyEmail(payload.submitter_email)) {
      toast.error(EMAIL_ERROR);
      return;
    }
    setBusy(true);
    const { data: inserted, error } = await supabase
      .from("assistance_requests")
      .insert(payload)
      .select("id")
      .single();

    // Record SMS consent on the matching contact record (if any) when phone + consent given.
    if (!error && phone && smsConsent) {
      const nowIso = new Date().toISOString();
      await supabase
        .from("contacts")
        .update({
          sms_consent_at: nowIso,
          sms_consent_source: "assistance_request_form",
          sms_consent_text: smsConsentText,
        })
        .eq("phone", phone);
    }

    setBusy(false);
    if (error) {
      toast.error("Couldn't submit", { description: error.message });
      return;
    }
    setDone(true);
    toast.success("Submitted — our pastoral care team will be in touch.");
    if (inserted?.id) {
      notifyAssistanceRequest({ data: { request_id: inserted.id } }).catch(() => {});
    }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm">
        Thank you. Your request has been received and will be handled confidentially.
        <Button className="ml-3" size="sm" variant="outline" onClick={() => setDone(false)}>
          Submit another
        </Button>
      </div>
    );
  }

  return (
    <Tabs value={kind} onValueChange={(v) => setKind(v as Kind)}>
      <TabsList className="grid w-full grid-cols-3">
        <TabsTrigger value="prayer">
          <Heart className="mr-1 h-3.5 w-3.5" /> Prayer
        </TabsTrigger>
        <TabsTrigger value="financial">
          <HandHeart className="mr-1 h-3.5 w-3.5" /> Financial
        </TabsTrigger>
        <TabsTrigger value="resource">
          <HelpingHand className="mr-1 h-3.5 w-3.5" /> Resource
        </TabsTrigger>
      </TabsList>

      {(["prayer", "financial", "resource"] as Kind[]).map((k) => (
        <TabsContent key={k} value={k} className="mt-4">
          {(k === "financial" || k === "resource") && !user ? (
            <div className="rounded-md border border-gold/40 bg-gold/10 p-4 text-sm">
              Financial and resource assistance requests require a member account.{" "}
              <Link to="/login" className="text-gold underline">
                Sign in or create an account
              </Link>{" "}
              to submit.
            </div>
          ) : (
            <form className="space-y-3" onSubmit={submit}>
              <p className="text-xs text-muted-foreground">
                {k === "prayer" &&
                  "Tell us how we can pray for you. Visible only to pastoral care staff."}
                {k === "financial" &&
                  "Confidential. Used to coordinate help from the church benevolence fund."}
                {k === "resource" &&
                  "Need food, transportation, child care, household help, etc.? Let us know."}
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <Label>Name *</Label>
                  <Input name="name" required defaultValue={user ? "" : ""} />
                </div>
                <div>
                  <Label>Email</Label>
                  <Input name="email" type="email" defaultValue={user?.email ?? ""} />
                </div>
              </div>
              <div>
                <Label>Phone</Label>
                <Input name="phone" type="tel" />
              </div>
              <SmsConsentCheckbox />
              <div>
                <Label>Subject *</Label>
                <Input
                  name="subject"
                  required
                  placeholder={
                    k === "prayer"
                      ? "Prayer for…"
                      : k === "financial"
                        ? "What kind of help is needed?"
                        : "What resource is needed?"
                  }
                />
              </div>
              <div>
                <Label>Details</Label>
                <Textarea
                  name="details"
                  rows={5}
                  placeholder="Share as much as you'd like — kept confidential."
                />
              </div>
              <Button type="submit" variant="hero" disabled={busy} className="w-full">
                {busy ? "Submitting…" : "Submit request"}
              </Button>
            </form>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
