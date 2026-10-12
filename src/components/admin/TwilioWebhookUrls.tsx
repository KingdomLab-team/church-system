import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Copy, Zap, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { configureTwilioWebhooks } from "@/utils/sms.functions";
import { SITE_URL } from "@/lib/seo";

export function TwilioWebhookUrls({ secret }: { secret: string }) {
  const configureFn = useServerFn(configureTwilioWebhooks);
  const defaultBase = typeof window !== "undefined" ? window.location.origin : SITE_URL;
  const [baseUrl, setBaseUrl] = useState(defaultBase);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    phoneSid: string;
    smsUrl: string;
    voiceUrl: string;
  } | null>(null);

  const smsUrl = secret ? `${baseUrl.replace(/\/+$/, "")}/api/public/twilio-sms/${secret}` : "";
  const voiceUrl = secret ? `${baseUrl.replace(/\/+$/, "")}/api/public/twilio-voice/${secret}` : "";

  const copy = (v: string) => {
    if (!v) return;
    void navigator.clipboard.writeText(v);
    toast.success("Copied");
  };

  const configure = async () => {
    setBusy(true);
    try {
      const res = await configureFn({ data: { baseUrl } });
      if (!res.ok) {
        toast.error(res.error ?? "Failed to configure Twilio");
      } else {
        setResult({ phoneSid: res.phoneSid, smsUrl: res.smsUrl, voiceUrl: res.voiceUrl });
        toast.success("Twilio webhooks configured");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to configure Twilio");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl text-primary">Twilio Webhooks</CardTitle>
        <p className="text-sm text-muted-foreground">
          Click the button to push these webhook URLs directly to your Twilio phone number using the
          saved credentials. No need to log into the Twilio Console.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="twilio-base-url">Public base URL</Label>
          <Input
            id="twilio-base-url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://your-site.com"
          />
          <p className="text-xs text-muted-foreground">
            Defaults to this site. Override only if you publish on a different domain.
          </p>
        </div>

        <Button onClick={configure} disabled={busy} className="gap-2">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
          Configure Webhooks Automatically
        </Button>

        {result && (
          <div className="rounded-md border border-border bg-muted/30 p-3 text-sm space-y-1">
            <div>
              <span className="text-muted-foreground">Phone SID:</span>{" "}
              <code>{result.phoneSid}</code>
            </div>
            <div className="break-all">
              <span className="text-muted-foreground">SMS:</span> {result.smsUrl}
            </div>
            <div className="break-all">
              <span className="text-muted-foreground">Voice:</span> {result.voiceUrl}
            </div>
          </div>
        )}

        {secret ? (
          <div className="space-y-3 pt-2 border-t border-border">
            <p className="text-xs text-muted-foreground">
              Manual fallback — paste these into the Twilio Console if needed:
            </p>
            <div className="space-y-1.5">
              <Label>Messaging webhook (incoming SMS)</Label>
              <div className="flex gap-2">
                <Input readOnly value={smsUrl} />
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => copy(smsUrl)}
                  aria-label="Copy"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Voice webhook (forwards calls)</Label>
              <div className="flex gap-2">
                <Input readOnly value={voiceUrl} />
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => copy(voiceUrl)}
                  aria-label="Copy"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Webhook secret will be generated automatically the first time you click Configure.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
