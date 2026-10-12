import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { churchConfig } from "@/config/church.config";
import { generateSermonContent, listSermonContent } from "@/utils/sermon-content.functions";
import { Sparkles, Copy, ChevronDown, ChevronRight } from "lucide-react";

export const Route = createFileRoute("/admin/sermon-content")({
  head: () => ({ meta: [{ title: "Sermon Content · Admin" }] }),
  component: SermonContentPage,
});

type Content = {
  generation_status: string;
  blog_markdown: string | null;
  social_posts: { facebook?: string; instagram?: string; x?: string } | null;
  discussion_guide_markdown: string | null;
  error_message: string | null;
  generated_at: string | null;
  model_used: string | null;
} | null;

type Row = { id: string; title: string | null; preached_on: string | null; content: Content };

function copy(text: string) {
  void navigator.clipboard?.writeText(text);
  toast.success("Copied");
}

function CopyBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="rounded-md border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <button
          onClick={() => copy(text)}
          className="inline-flex items-center gap-1 text-xs text-primary hover:text-gold"
        >
          <Copy className="h-3.5 w-3.5" /> Copy
        </button>
      </div>
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap px-3 py-2 text-sm">{text}</pre>
    </div>
  );
}

function SermonContentPage() {
  const { isStaff } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const gen = useServerFn(generateSermonContent);
  const list = useServerFn(listSermonContent);

  const enabled = churchConfig.features.sermonContent;

  async function refresh() {
    try {
      const res = await list();
      setRows((res?.sermons ?? []) as Row[]);
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (isStaff && enabled) void refresh();
  }, [isStaff, enabled]);

  async function run(id: string) {
    setBusy(id);
    try {
      const res = await gen({ data: { sermonId: id } });
      if ("error" in res) toast.error("Generation failed", { description: res.error });
      else {
        toast.success("Content pack ready");
        setOpen((o) => ({ ...o, [id]: true }));
      }
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  if (!enabled) {
    return (
      <div className="p-6 md:p-10">
        <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Sermons</div>
        <h1 className="mt-2 font-display text-4xl text-primary">Sermon Content</h1>
        <p className="mt-3 max-w-xl text-muted-foreground">
          Sermon Content turns your sermons into a blog post, social captions, and a small-group
          discussion guide. It is turned off in this install. Turn on `features.sermonContent` in
          `src/config/church.config.ts` (or your church definition JSON) and redeploy to use it.
        </p>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Sermons</div>
      <h1 className="mt-2 font-display text-4xl text-primary">Sermon Content</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Repurpose each sermon into a ready-to-publish blog post, Facebook / Instagram / X captions,
        and a small-group discussion guide, generated from the YouTube transcript.
      </p>

      <div className="mt-8 space-y-3">
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No sermons found.</p>}
        {rows.map((s) => {
          const status = s.content?.generation_status;
          const isOpen = open[s.id];
          return (
            <div key={s.id} className="rounded-lg border border-border">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <button
                  className="flex flex-1 items-center gap-2 text-left"
                  onClick={() => setOpen((o) => ({ ...o, [s.id]: !o[s.id] }))}
                >
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                  <span className="font-medium text-foreground">
                    {s.title || "Untitled sermon"}
                  </span>
                  {status === "ready" && (
                    <span className="rounded-full bg-green-500/15 px-2 py-0.5 text-[10px] font-semibold text-green-700 dark:text-green-400">
                      Ready
                    </span>
                  )}
                  {status === "failed" && (
                    <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                      Failed
                    </span>
                  )}
                  {status === "processing" && (
                    <span className="text-[10px] text-muted-foreground">Processing…</span>
                  )}
                </button>
                <Button
                  size="sm"
                  variant={status === "ready" ? "outline" : "default"}
                  disabled={busy === s.id}
                  onClick={() => run(s.id)}
                >
                  <Sparkles className="h-4 w-4" />
                  {busy === s.id ? "Generating…" : status === "ready" ? "Regenerate" : "Generate"}
                </Button>
              </div>

              {isOpen && (
                <div className="space-y-3 border-t border-border px-4 py-4">
                  {s.content?.error_message && (
                    <p className="text-sm text-destructive">{s.content.error_message}</p>
                  )}
                  {s.content?.blog_markdown && (
                    <CopyBlock label="Blog post" text={s.content.blog_markdown} />
                  )}
                  {s.content?.social_posts?.facebook && (
                    <CopyBlock label="Facebook" text={s.content.social_posts.facebook} />
                  )}
                  {s.content?.social_posts?.instagram && (
                    <CopyBlock label="Instagram" text={s.content.social_posts.instagram} />
                  )}
                  {s.content?.social_posts?.x && (
                    <CopyBlock label="X / Twitter" text={s.content.social_posts.x} />
                  )}
                  {s.content?.discussion_guide_markdown && (
                    <CopyBlock
                      label="Discussion guide"
                      text={s.content.discussion_guide_markdown}
                    />
                  )}
                  {!s.content && (
                    <p className="text-sm text-muted-foreground">
                      No content yet — click Generate.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
