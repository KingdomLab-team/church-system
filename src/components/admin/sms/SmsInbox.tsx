import { useEffect, useState, useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listSmsThreads, getSmsThread, markThreadRead, sendSms } from "@/utils/sms.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Send, RefreshCw } from "lucide-react";

interface Thread {
  phone: string;
  name: string | null;
  last_body: string;
  last_at: string;
  last_direction: "inbound" | "outbound";
  unread: number;
  contact_id: string | null;
  profile_id: string | null;
}

interface Msg {
  id: string;
  direction: "inbound" | "outbound";
  body: string;
  status: string;
  error_message: string | null;
  created_at: string;
}

export function SmsInbox() {
  const listFn = useServerFn(listSmsThreads);
  const threadFn = useServerFn(getSmsThread);
  const markFn = useServerFn(markThreadRead);
  const sendFn = useServerFn(sendSms);

  const [threads, setThreads] = useState<Thread[]>([]);
  const [active, setActive] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const refresh = useCallback(async () => {
    const res = await listFn();
    if (res.ok) setThreads(res.threads as Thread[]);
    setLoading(false);
  }, [listFn]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const ch = supabase
      .channel("sms-inbox")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "sms_messages" }, () => {
        void refresh();
        if (active) void loadThread(active.phone, false);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.phone]);

  async function loadThread(phone: string, mark: boolean) {
    const res = await threadFn({ data: { phone } });
    if (res.ok) setMessages(res.messages as Msg[]);
    if (mark) {
      await markFn({ data: { phone } });
      void refresh();
    }
  }

  async function open(t: Thread) {
    setActive(t);
    setMessages([]);
    await loadThread(t.phone, t.unread > 0);
  }

  async function send() {
    if (!active || !reply.trim()) return;
    setSending(true);
    try {
      const res = await sendFn({
        data: {
          recipients: [
            {
              phone: active.phone,
              first_name: active.name?.split(" ")[0] ?? null,
              contact_id: active.contact_id,
            },
          ],
          template: reply,
        },
      });
      if (!res.ok) {
        toast.error(res.reason === "not_configured" ? "Twilio not configured" : "Send failed");
      } else if (res.failed > 0) {
        toast.warning("Send failed");
      } else {
        setReply("");
        await loadThread(active.phone, false);
        await refresh();
      }
    } finally {
      setSending(false);
    }
  }

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <div className="rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border p-3">
          <h3 className="font-display text-sm text-primary">Conversations</h3>
          <Button size="icon" variant="ghost" onClick={() => void refresh()} aria-label="Refresh">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
        <div className="max-h-[600px] overflow-y-auto">
          {loading ? (
            <div className="p-4 text-sm text-muted-foreground">Loading…</div>
          ) : threads.length === 0 ? (
            <div className="p-4 text-sm text-muted-foreground">No conversations yet.</div>
          ) : (
            threads.map((t) => (
              <button
                key={t.phone}
                onClick={() => void open(t)}
                className={`block w-full border-b border-border px-3 py-3 text-left hover:bg-accent/40 ${active?.phone === t.phone ? "bg-accent/60" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="truncate font-medium text-sm">{t.name || t.phone}</div>
                  {t.unread > 0 && (
                    <Badge className="bg-primary text-primary-foreground">{t.unread}</Badge>
                  )}
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">{t.phone}</div>
                <div className="mt-1 truncate text-xs text-muted-foreground">
                  {t.last_direction === "inbound" ? "← " : "→ "}
                  {t.last_body}
                </div>
                <div className="mt-0.5 text-[10px] text-muted-foreground">{fmt(t.last_at)}</div>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card">
        {!active ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            Select a conversation.
          </div>
        ) : (
          <div className="flex h-[640px] flex-col">
            <div className="border-b border-border p-3">
              <div className="font-medium">{active.name || active.phone}</div>
              <div className="text-xs text-muted-foreground">
                {active.phone}
                {active.contact_id ? " · linked contact" : active.profile_id ? " · member" : ""}
              </div>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.direction === "outbound" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[75%] rounded-lg px-3 py-2 text-sm ${m.direction === "outbound" ? "bg-primary text-primary-foreground" : "bg-muted"}`}
                  >
                    <div className="whitespace-pre-wrap">{m.body}</div>
                    <div
                      className={`mt-1 text-[10px] ${m.direction === "outbound" ? "text-primary-foreground/70" : "text-muted-foreground"}`}
                    >
                      {fmt(m.created_at)}
                      {m.status === "failed" ? " · failed" : ""}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-border p-3">
              <Textarea
                rows={2}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Type a reply…"
                maxLength={1600}
              />
              <div className="mt-2 flex justify-end">
                <Button onClick={() => void send()} disabled={sending || !reply.trim()}>
                  <Send className="mr-2 h-4 w-4" /> {sending ? "Sending…" : "Reply"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
