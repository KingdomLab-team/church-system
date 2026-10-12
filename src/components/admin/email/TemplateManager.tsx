import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { saveTemplate, deleteTemplate } from "@/utils/email.functions";
import { toast } from "sonner";
import { Save, Trash2, FilePlus2 } from "lucide-react";

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  html: string;
  updated_at: string;
}

interface Props {
  currentSubject: string;
  currentHtml: string;
  onLoad: (subject: string, html: string, id: string | null) => void;
  selectedId: string | null;
  onSelectedIdChange: (id: string | null) => void;
}

export function TemplateManager({
  currentSubject,
  currentHtml,
  onLoad,
  selectedId,
  onSelectedIdChange,
}: Props) {
  const saveFn = useServerFn(saveTemplate);
  const deleteFn = useServerFn(deleteTemplate);

  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [saveOpen, setSaveOpen] = useState(false);
  const [newName, setNewName] = useState("");

  async function refresh() {
    setLoading(true);
    const { data } = await supabase
      .from("email_templates")
      .select("id, name, subject, html, updated_at")
      .order("updated_at", { ascending: false });
    setTemplates((data as EmailTemplate[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    void refresh();
  }, []);

  function handleSelect(id: string) {
    if (id === "__none") {
      onSelectedIdChange(null);
      return;
    }
    const t = templates.find((x) => x.id === id);
    if (t) {
      onSelectedIdChange(t.id);
      onLoad(t.subject, t.html, t.id);
    }
  }

  async function handleSaveAsNew() {
    if (!newName.trim()) {
      toast.error("Template name is required");
      return;
    }
    if (!currentSubject.trim() || !currentHtml.trim()) {
      toast.error("Add a subject and body before saving a template");
      return;
    }
    setBusy(true);
    try {
      const res = await saveFn({
        data: { id: null, name: newName.trim(), subject: currentSubject, html: currentHtml },
      });
      if (res.ok && res.template) {
        toast.success(`Saved template "${res.template.name}"`);
        setSaveOpen(false);
        setNewName("");
        onSelectedIdChange(res.template.id);
        await refresh();
      } else {
        toast.error("Could not save template");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateCurrent() {
    if (!selectedId) return;
    const existing = templates.find((t) => t.id === selectedId);
    if (!existing) return;
    if (!currentSubject.trim() || !currentHtml.trim()) {
      toast.error("Subject and body cannot be empty");
      return;
    }
    setBusy(true);
    try {
      const res = await saveFn({
        data: { id: selectedId, name: existing.name, subject: currentSubject, html: currentHtml },
      });
      if (res.ok) {
        toast.success("Template updated");
        await refresh();
      } else {
        toast.error("Could not update template");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!selectedId) return;
    setBusy(true);
    try {
      const res = await deleteFn({ data: { id: selectedId } });
      if (res.ok) {
        toast.success("Template deleted");
        onSelectedIdChange(null);
        await refresh();
      } else {
        toast.error("Could not delete template");
      }
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={selectedId ?? "__none"}
          onValueChange={handleSelect}
          disabled={loading || busy}
        >
          <SelectTrigger className="w-[260px]">
            <SelectValue placeholder="Load a template…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">— No template —</SelectItem>
            {templates.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setSaveOpen(true)}
          disabled={busy}
        >
          <FilePlus2 className="mr-1 h-4 w-4" /> Save as new
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleUpdateCurrent}
          disabled={busy || !selectedId}
        >
          <Save className="mr-1 h-4 w-4" /> Update current
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setConfirmDelete(true)}
          disabled={busy || !selectedId}
        >
          <Trash2 className="mr-1 h-4 w-4" /> Delete
        </Button>
      </div>

      <AlertDialog open={saveOpen} onOpenChange={setSaveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save as new template</AlertDialogTitle>
            <AlertDialogDescription>
              Give this template a name so you can reuse it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input
            placeholder="e.g. Weekly newsletter"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            autoFocus
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleSaveAsNew} disabled={busy}>
              Save
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this template?</AlertDialogTitle>
            <AlertDialogDescription>
              This can't be undone. Already-sent emails using this template are unaffected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={busy}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
