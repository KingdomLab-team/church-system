import { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Trash2, Plus, ArrowUp, ArrowDown, Upload, Loader2 } from "lucide-react";
import { MARKDOWN_LITE_HINT } from "@/components/site/MarkdownLite";

interface AboutSection {
  id: string;
  title: string;
  body: string;
  image_url: string | null;
  display_order: number;
  is_active: boolean;
}

interface Props {
  readOnly?: boolean;
}

export function AboutSectionsCard({ readOnly }: Props) {
  const { user } = useAuth();
  const [sections, setSections] = useState<AboutSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  async function load() {
    const { data, error } = await supabase
      .from("about_sections")
      .select("*")
      .order("display_order");
    if (error) toast.error("Could not load sections", { description: error.message });
    else setSections((data as AboutSection[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  function update(id: string, patch: Partial<AboutSection>) {
    setSections((p) => p.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  async function save(s: AboutSection) {
    if (readOnly) return;
    setSavingId(s.id);
    const { error } = await supabase
      .from("about_sections")
      .update({
        title: s.title,
        body: s.body,
        image_url: s.image_url,
        display_order: s.display_order,
        is_active: s.is_active,
      })
      .eq("id", s.id);
    setSavingId(null);
    if (error) toast.error("Save failed", { description: error.message });
    else toast.success("Section saved");
  }

  // The visibility switch looks live, so it IS live — persisted on flip.
  async function toggleActive(s: AboutSection, next: boolean) {
    if (readOnly) return;
    update(s.id, { is_active: next });
    const { error } = await supabase
      .from("about_sections")
      .update({ is_active: next })
      .eq("id", s.id);
    if (error) {
      update(s.id, { is_active: !next });
      toast.error("Could not update visibility", { description: error.message });
    }
  }

  async function remove(section: AboutSection) {
    if (readOnly) return;
    const { error } = await supabase.from("about_sections").delete().eq("id", section.id);
    if (error) return toast.error("Delete failed", { description: error.message });
    setSections((p) => p.filter((s) => s.id !== section.id));
    toast.success(`Deleted “${section.title}”`, {
      action: {
        label: "Undo",
        onClick: () => {
          void (async () => {
            const { data, error: insErr } = await supabase
              .from("about_sections")
              .insert({
                title: section.title,
                body: section.body,
                image_url: section.image_url,
                display_order: section.display_order,
                is_active: section.is_active,
                created_by: user?.id,
              })
              .select()
              .single();
            if (insErr || !data) {
              toast.error("Could not restore", { description: insErr?.message });
              return;
            }
            setSections((p) =>
              [...p, data as AboutSection].sort((a, b) => a.display_order - b.display_order),
            );
          })();
        },
      },
    });
  }

  async function add() {
    if (readOnly) return;
    const nextOrder = (sections.at(-1)?.display_order ?? 0) + 10;
    const { data, error } = await supabase
      .from("about_sections")
      .insert({ title: "New Section", body: "", display_order: nextOrder, created_by: user?.id })
      .select()
      .single();
    if (error || !data) return toast.error("Could not add", { description: error?.message });
    setSections((p) => [...p, data as AboutSection]);
  }

  async function move(id: string, dir: -1 | 1) {
    const idx = sections.findIndex((s) => s.id === id);
    const swap = sections[idx + dir];
    if (!swap) return;
    const a = sections[idx];
    const aOrder = a.display_order;
    const bOrder = swap.display_order;
    update(a.id, { display_order: bOrder });
    update(swap.id, { display_order: aOrder });
    await Promise.all([
      supabase.from("about_sections").update({ display_order: bOrder }).eq("id", a.id),
      supabase.from("about_sections").update({ display_order: aOrder }).eq("id", swap.id),
    ]);
    setSections((p) => [...p].sort((x, y) => x.display_order - y.display_order));
  }

  async function uploadImage(s: AboutSection, file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Please choose an image file");
    if (file.size > 10 * 1024 * 1024) return toast.error("Image must be under 10MB");
    setUploadingId(s.id);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `about/section-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("site-assets")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) return toast.error("Upload failed", { description: upErr.message });
      const { data: pub } = supabase.storage.from("site-assets").getPublicUrl(path);
      update(s.id, { image_url: pub.publicUrl });
      const { error } = await supabase
        .from("about_sections")
        .update({ image_url: pub.publicUrl })
        .eq("id", s.id);
      if (error) toast.error("Could not save image", { description: error.message });
      else toast.success("Image added");
    } finally {
      setUploadingId(null);
      const input = fileInputs.current[s.id];
      if (input) input.value = "";
    }
  }

  async function removeImage(s: AboutSection) {
    update(s.id, { image_url: null });
    const { error } = await supabase
      .from("about_sections")
      .update({ image_url: null })
      .eq("id", s.id);
    if (error) toast.error("Could not remove image", { description: error.message });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="font-display text-xl text-primary">About Page Sections</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Add custom content sections (church history, mission story, etc.) shown on the public
            About page. Each section can include an optional photo.
          </p>
        </div>
        {!readOnly && (
          <Button size="sm" onClick={add}>
            <Plus className="mr-1 h-4 w-4" /> Add section
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-6">
        {loading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : sections.length === 0 ? (
          <div className="text-sm text-muted-foreground">No sections yet.</div>
        ) : (
          sections.map((s, i) => (
            <div key={s.id} className="rounded-lg border border-border p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={readOnly || i === 0}
                    onClick={() => move(s.id, -1)}
                    aria-label="Move up"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={readOnly || i === sections.length - 1}
                    onClick={() => move(s.id, 1)}
                    aria-label="Move down"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <div className="flex items-center gap-2 ml-2">
                    <Switch
                      checked={s.is_active}
                      disabled={readOnly}
                      onCheckedChange={(v) => void toggleActive(s, v)}
                    />
                    <Label className="text-xs text-muted-foreground">
                      {s.is_active ? "Visible" : "Hidden"}
                    </Label>
                  </div>
                </div>
                {!readOnly && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => void remove(s)}
                    aria-label="Delete section"
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
              <div className="space-y-1.5">
                <Label>Title</Label>
                <Input
                  value={s.title}
                  disabled={readOnly}
                  onChange={(e) => update(s.id, { title: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Body</Label>
                <Textarea
                  rows={6}
                  value={s.body}
                  disabled={readOnly}
                  onChange={(e) => update(s.id, { body: e.target.value })}
                  placeholder="Write the section content."
                />
                <p className="text-xs text-muted-foreground">{MARKDOWN_LITE_HINT}</p>
              </div>
              <div className="flex items-center gap-3">
                {s.image_url && (
                  <img
                    src={s.image_url}
                    alt=""
                    className="h-14 w-24 rounded-md border border-border object-cover"
                  />
                )}
                <input
                  ref={(el) => {
                    fileInputs.current[s.id] = el;
                  }}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadImage(s, f);
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={readOnly || uploadingId === s.id}
                  onClick={() => fileInputs.current[s.id]?.click()}
                >
                  {uploadingId === s.id ? (
                    <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="mr-1 h-4 w-4" />
                  )}
                  {s.image_url ? "Replace photo" : "Add photo"}
                </Button>
                {s.image_url && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={readOnly}
                    onClick={() => void removeImage(s)}
                  >
                    Remove photo
                  </Button>
                )}
              </div>
              {!readOnly && (
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => save(s)} disabled={savingId === s.id}>
                    {savingId === s.id ? "Saving…" : "Save"}
                  </Button>
                </div>
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
