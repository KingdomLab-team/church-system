import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles, X, Minimize2, GripHorizontal, Send, Loader2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { askAdminAssistant } from "@/utils/admin-assistant.functions";
import { cn } from "@/lib/utils";

type Msg = { role: "user" | "assistant"; content: string };

const STORAGE_POS = "church-platform-admin-assistant-pos";

export function AdminAssistantWidget() {
  const ask = useServerFn(askAdminAssistant);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ dx: number; dy: number; w: number; h: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const widgetRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // restore position
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(STORAGE_POS);
      if (raw) setPos(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  function beginDrag(clientX: number, clientY: number, el: HTMLElement | null) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      dx: clientX - rect.left,
      dy: clientY - rect.top,
      w: rect.width,
      h: rect.height,
    };
    let latest = { x: rect.left, y: rect.top };
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const x = Math.max(8, Math.min(window.innerWidth - d.w - 8, ev.clientX - d.dx));
      const y = Math.max(8, Math.min(window.innerHeight - d.h - 8, ev.clientY - d.dy));
      latest = { x, y };
      setPos(latest);
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      try {
        localStorage.setItem(STORAGE_POS, JSON.stringify(latest));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function startDragHeader(e: React.PointerEvent) {
    e.preventDefault();
    beginDrag(e.clientX, e.clientY, widgetRef.current);
  }

  // For the closed (button) state — drag if user moves more than a few px,
  // otherwise treat as a click to open.
  function buttonPointerDown(e: React.PointerEvent) {
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    const move = (ev: PointerEvent) => {
      if (dragging) return;
      if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > 6) {
        dragging = true;
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        beginDrag(ev.clientX, ev.clientY, buttonRef.current);
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!dragging) setOpen(true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    const next: Msg[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await ask({
        data: { messages: next.map((m) => ({ role: m.role, content: m.content })) },
      });
      if ("error" in res && res.error) {
        setMessages((m) => [...m, { role: "assistant", content: `⚠️ ${res.error}` }]);
      } else if ("reply" in res) {
        setMessages((m) => [...m, { role: "assistant", content: res.reply || "(no answer)" }]);
      }
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: `⚠️ ${(e as Error).message}` }]);
    } finally {
      setBusy(false);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }

  // Position styles
  const style: React.CSSProperties = pos
    ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }
    : { right: 24, bottom: 24 };

  if (!open) {
    return (
      <button
        ref={buttonRef}
        type="button"
        onPointerDown={buttonPointerDown}
        style={{ ...style, touchAction: "none" }}
        className="fixed z-50 flex h-12 w-12 cursor-grab items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition hover:scale-105 hover:shadow-xl active:cursor-grabbing"
        aria-label="Open admin assistant"
        title="Admin assistant (drag to move)"
      >
        <Sparkles className="h-5 w-5" />
      </button>
    );
  }

  return (
    <div
      ref={widgetRef}
      style={style}
      className="fixed z-50 flex h-[520px] w-[380px] max-w-[calc(100vw-16px)] flex-col rounded-xl border border-border bg-card text-card-foreground shadow-2xl"
    >
      <div
        onPointerDown={startDragHeader}
        style={{ touchAction: "none" }}
        className="flex cursor-grab select-none items-center gap-2 border-b border-border px-3 py-2 active:cursor-grabbing"
      >
        <GripHorizontal className="h-4 w-4 text-muted-foreground" />
        <Sparkles className="h-4 w-4 text-primary" />
        <div className="flex-1 text-sm font-medium">Admin Assistant</div>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setOpen(false)}
          className="rounded p-1 text-muted-foreground hover:bg-accent"
          title="Minimize"
          aria-label="Minimize"
        >
          <Minimize2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            setOpen(false);
            setMessages([]);
          }}
          className="rounded p-1 text-muted-foreground hover:bg-accent"
          title="Close & clear"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-3 py-3 text-sm">
        {messages.length === 0 && (
          <div className="space-y-2 text-muted-foreground">
            <p>Hi! Ask me anything about the system.</p>
            <ul className="ml-4 list-disc space-y-1 text-xs">
              <li>"Where do I edit a contact's tags?"</li>
              <li>"Who's checked in right now?"</li>
              <li>"Find John Smith"</li>
              <li>"Giving total for the past 7 days"</li>
              <li>"Upcoming events this week"</li>
            </ul>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div
              className={cn(
                "max-w-[85%] rounded-lg px-3 py-2",
                m.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground",
              )}
            >
              {m.role === "assistant" ? (
                <div className="prose prose-sm dark:prose-invert max-w-none [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                </div>
              ) : (
                <span className="whitespace-pre-wrap">{m.content}</span>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Thinking…
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="flex items-end gap-2 border-t border-border p-2"
      >
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder="Ask the assistant…"
          rows={1}
          disabled={busy}
          className="max-h-32 min-h-[36px] flex-1 resize-none rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
          aria-label="Send"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}
