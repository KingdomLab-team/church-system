import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  getContactDetail,
  updateContactDnd,
  addContactNote,
  updateContact,
  deleteContact,
} from "@/utils/contact-detail.functions";
import { sendSms } from "@/utils/sms.functions";
import { sendEmail } from "@/utils/email.functions";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  ArrowLeft,
  Mail,
  MessageSquare,
  Heart,
  HandHelping,
  BookOpen,
  Building2,
  UserPlus,
  Phone,
  FileText,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { CustomFieldsPanel } from "@/components/admin/CustomFieldsPanel";
import { BackgroundCheckCard } from "@/components/admin/BackgroundCheckCard";

export const Route = createFileRoute("/admin/contacts/$id")({
  head: () => ({ meta: [{ title: "Contact · Admin" }] }),
  component: ContactDetailPage,
});

function fmtDate(d: string) {
  return new Date(d).toLocaleString();
}
function money(c: number) {
  return `$${(c / 100).toFixed(2)}`;
}

function ContactDetailPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [smsOpen, setSmsOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteContact({ data: { contact_id: id } });
      toast.success("Contact deleted");
      navigate({ to: "/admin/contacts" });
    } catch (e: any) {
      toast.error(e.message ?? "Failed to delete");
      setDeleting(false);
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await getContactDetail({ data: { contact_id: id } });
      setData(res);
    } catch (e: any) {
      toast.error(e.message ?? "Failed to load");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, [id]);

  const toggleDnd = async (field: string, value: boolean) => {
    try {
      await updateContactDnd({ data: { contact_id: id, [field]: value } as any });
      setData((d: any) => ({ ...d, contact: { ...d.contact, [field]: value } }));
      toast.success("Updated");
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const submitNote = async () => {
    if (!note.trim()) return;
    try {
      await addContactNote({ data: { contact_id: id, description: note.trim() } });
      setNote("");
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  if (loading || !data) {
    return <div className="p-12 text-center text-muted-foreground">Loading…</div>;
  }
  const c = data.contact;
  const p = data.profile;

  return (
    <div className="p-6 md:p-10">
      <Link
        to="/admin/contacts"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> All contacts
      </Link>

      <div className="mt-4 grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* Sidebar */}
        <aside className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h1 className="font-display text-2xl text-primary">
                  {c.first_name} {c.last_name}
                </h1>
                <div className="mt-2 inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs capitalize text-primary">
                  {c.contact_type}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setEditOpen(true)}
                  title="Edit contact"
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Delete contact"
                      className="text-destructive hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this contact?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This permanently removes {c.first_name} {c.last_name} and all their notes,
                        tags, and activity history. Messages, donations, and form submissions are
                        kept. This cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={handleDelete}
                        disabled={deleting}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        {deleting ? "Deleting…" : "Delete"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
            <div className="mt-4 space-y-1.5 text-sm text-muted-foreground">
              {c.email && (
                <div className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5" />
                  {c.email}
                </div>
              )}
              {c.phone && (
                <div className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5" />
                  {c.phone}
                </div>
              )}
              {c.address && <div>{c.address}</div>}
              <div className="text-xs">
                Source: {c.source ?? "—"} · Added {new Date(c.created_at).toLocaleDateString()}
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!c.phone || c.opted_out_sms}
                onClick={() => setSmsOpen(true)}
              >
                <MessageSquare className="mr-1 h-3.5 w-3.5" /> Text
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!c.email || c.unsubscribed_email}
                onClick={() => setEmailOpen(true)}
              >
                <Mail className="mr-1 h-3.5 w-3.5" /> Email
              </Button>
            </div>
            {p && (
              <div className="mt-4 rounded-md bg-muted/40 p-3 text-xs">
                <div className="font-medium text-foreground">Linked portal account</div>
                <div className="mt-1 text-muted-foreground">
                  Affiliation: <span className="capitalize">{p.affiliation}</span>
                  {data.roles.length > 0 && <> · Roles: {data.roles.join(", ")}</>}
                </div>
                {data.sundaySchool && (
                  <div className="mt-1 text-muted-foreground">
                    Sunday School: {data.sundaySchool.title}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
              Do Not Disturb
            </h2>
            <div className="mt-3 space-y-3 text-sm">
              {[
                { key: "unsubscribed_email", label: "Email" },
                { key: "opted_out_sms", label: "SMS" },
                { key: "do_not_call", label: "Phone calls" },
                { key: "do_not_mail", label: "Postal mail" },
              ].map((r) => (
                <div key={r.key} className="flex items-center justify-between">
                  <span>{r.label}</span>
                  <Switch checked={!!c[r.key]} onCheckedChange={(v) => toggleDnd(r.key, v)} />
                </div>
              ))}
            </div>
          </div>

          <CustomFieldsPanel entity="contact" entityId={id} />

          <BackgroundCheckCard
            contactId={id}
            contactName={`${c.first_name} ${c.last_name ?? ""}`.trim()}
          />

          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Add Note</h2>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              className="mt-2"
              placeholder="Conversation, follow-up, etc."
            />
            <Button onClick={submitNote} variant="hero" size="sm" className="mt-2 w-full">
              Save Note
            </Button>
          </div>
        </aside>

        {/* Main */}
        <main>
          <Tabs defaultValue="timeline">
            <TabsList className="flex-wrap">
              <TabsTrigger value="timeline">Timeline</TabsTrigger>
              <TabsTrigger value="messages">
                <MessageSquare className="mr-1 h-3 w-3" />
                Messages ({data.sms.length + data.emails.length})
              </TabsTrigger>
              <TabsTrigger value="forms">
                <FileText className="mr-1 h-3 w-3" />
                Forms ({data.requests.length + data.rentals.length})
              </TabsTrigger>
              <TabsTrigger value="involvement">
                <HandHelping className="mr-1 h-3 w-3" />
                Involvement
              </TabsTrigger>
              <TabsTrigger value="giving">
                <Heart className="mr-1 h-3 w-3" />
                Giving ({data.donations.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="timeline" className="mt-4 space-y-2">
              <TimelineList items={buildTimeline(data)} />
            </TabsContent>

            <TabsContent value="messages" className="mt-4 space-y-3">
              <Section title="SMS">
                {data.sms.length === 0 ? (
                  <Empty />
                ) : (
                  data.sms.map((m: any) => (
                    <Row
                      key={m.id}
                      icon={<MessageSquare className="h-3.5 w-3.5" />}
                      when={m.created_at}
                      title={`${m.direction === "inbound" ? "From" : "To"} ${m.direction === "inbound" ? m.from_phone : m.to_phone}`}
                      body={m.body}
                      meta={m.status}
                    />
                  ))
                )}
              </Section>
              <Section title="Email">
                {data.emails.length === 0 ? (
                  <Empty />
                ) : (
                  data.emails.map((m: any) => (
                    <Row
                      key={m.id}
                      icon={<Mail className="h-3.5 w-3.5" />}
                      when={m.created_at}
                      title={m.subject}
                      body={m.body_preview}
                      meta={m.status}
                    />
                  ))
                )}
              </Section>
            </TabsContent>

            <TabsContent value="forms" className="mt-4 space-y-3">
              <Section title="Prayer & Assistance">
                {data.requests.length === 0 ? (
                  <Empty />
                ) : (
                  data.requests.map((r: any) => (
                    <Row
                      key={r.id}
                      when={r.created_at}
                      title={`${r.kind} · ${r.subject}`}
                      meta={r.status}
                    />
                  ))
                )}
              </Section>
              <Section title="Facility Rentals">
                {data.rentals.length === 0 ? (
                  <Empty />
                ) : (
                  data.rentals.map((r: any) => (
                    <Row
                      key={r.id}
                      icon={<Building2 className="h-3.5 w-3.5" />}
                      when={r.created_at}
                      title={r.facility_name_snapshot ?? "Rental"}
                      body={`${fmtDate(r.starts_at)} → ${fmtDate(r.ends_at)}`}
                      meta={r.status}
                    />
                  ))
                )}
              </Section>
              <Section title="Friend Invites">
                {data.invites.length === 0 ? (
                  <Empty />
                ) : (
                  data.invites.map((r: any) => (
                    <Row
                      key={r.id}
                      icon={<UserPlus className="h-3.5 w-3.5" />}
                      when={r.created_at}
                      title={`${r.first_name} ${r.last_name}`}
                      body={r.email}
                      meta={r.status}
                    />
                  ))
                )}
              </Section>
            </TabsContent>

            <TabsContent value="involvement" className="mt-4 space-y-3">
              <Section title="Volunteer Signups">
                {data.volunteerSignups.length === 0 ? (
                  <Empty />
                ) : (
                  data.volunteerSignups.map((s: any) => (
                    <Row
                      key={s.id}
                      icon={<HandHelping className="h-3.5 w-3.5" />}
                      when={s.created_at}
                      title={s.opportunity?.title ?? "Volunteer slot"}
                      body={s.opportunity?.starts_at ? fmtDate(s.opportunity.starts_at) : null}
                      meta={s.notes ?? undefined}
                    />
                  ))
                )}
              </Section>
              <Section title="Programs (Missions, Ministries, Sunday School)">
                {data.programRegistrations.length === 0 && !data.sundaySchool ? (
                  <Empty />
                ) : (
                  <>
                    {data.sundaySchool && (
                      <Row
                        icon={<BookOpen className="h-3.5 w-3.5" />}
                        title={data.sundaySchool.title}
                        meta="Sunday School"
                      />
                    )}
                    {data.programRegistrations.map((r: any) => (
                      <Row
                        key={r.program_id}
                        when={r.created_at}
                        title={r.program?.title ?? "Program"}
                        meta={r.program?.kind}
                      />
                    ))}
                  </>
                )}
              </Section>
            </TabsContent>

            <TabsContent value="giving" className="mt-4 space-y-2">
              {data.donations.length === 0 ? (
                <Empty />
              ) : (
                data.donations.map((d: any) => (
                  <Row
                    key={d.id}
                    icon={<Heart className="h-3.5 w-3.5" />}
                    when={d.donated_at}
                    title={`${money(d.amount_cents)} · ${d.fund}`}
                    meta={`${d.payment_method ?? ""}${d.is_recurring ? " · recurring" : ""}`}
                  />
                ))
              )}
            </TabsContent>
          </Tabs>

          {data.activity.length > 0 && (
            <div className="mt-8">
              <h2 className="font-display text-lg text-primary">Notes</h2>
              <div className="mt-2 space-y-2">
                {data.activity
                  .filter((a: any) => a.activity_type === "note")
                  .map((a: any) => (
                    <Row key={a.id} when={a.created_at} title="Staff note" body={a.description} />
                  ))}
              </div>
            </div>
          )}
        </main>
      </div>

      <EditContactDialog open={editOpen} onOpenChange={setEditOpen} contact={c} onSaved={load} />
      <SendSmsDialog open={smsOpen} onOpenChange={setSmsOpen} contact={c} onSent={load} />
      <SendEmailDialog open={emailOpen} onOpenChange={setEmailOpen} contact={c} onSent={load} />
    </div>
  );
}

function EditContactDialog({ open, onOpenChange, contact, onSaved }: any) {
  const [form, setForm] = useState(contact);
  useEffect(() => setForm(contact), [contact, open]);
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailVal = (form.email ?? "").trim();
    if (emailVal && !isLikelyEmail(emailVal)) return toast.error(EMAIL_ERROR);
    setSaving(true);
    try {
      await updateContact({
        data: {
          contact_id: contact.id,
          first_name: form.first_name ?? "",
          last_name: form.last_name ?? "",
          email: form.email ?? "",
          phone: form.phone ?? "",
          address: form.address ?? "",
          contact_type: form.contact_type,
          notes: form.notes ?? "",
        },
      });
      toast.success("Contact updated");
      onOpenChange(false);
      onSaved();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Contact</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input
              required
              value={form.first_name ?? ""}
              onChange={(e) => setForm({ ...form, first_name: e.target.value })}
              placeholder="First name"
            />
            <Input
              value={form.last_name ?? ""}
              onChange={(e) => setForm({ ...form, last_name: e.target.value })}
              placeholder="Last name"
            />
          </div>
          <Input
            type="email"
            value={form.email ?? ""}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="Email"
          />
          <Input
            value={form.phone ?? ""}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="Phone"
          />
          <Input
            value={form.address ?? ""}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="Address"
          />
          <select
            value={form.contact_type}
            onChange={(e) => setForm({ ...form, contact_type: e.target.value })}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="visitor">Visitor</option>
            <option value="member">Member</option>
            <option value="guest">Guest</option>
          </select>
          <Textarea
            rows={3}
            value={form.notes ?? ""}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Notes"
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="hero" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SendSmsDialog({ open, onOpenChange, contact, onSent }: any) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (!body.trim()) return;
    setSending(true);
    try {
      const res = await sendSms({
        data: {
          recipients: [
            { phone: contact.phone, first_name: contact.first_name, contact_id: contact.id },
          ],
          template: body,
        },
      });
      if (!res.ok)
        throw new Error(res.reason === "not_configured" ? "SMS is not configured" : "Forbidden");
      if (res.failed) toast.error(`Send failed`);
      else toast.success("Text sent");
      setBody("");
      onOpenChange(false);
      onSent();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSending(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Text {contact.first_name} ({contact.phone})
          </DialogTitle>
        </DialogHeader>
        <Textarea
          rows={5}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Message… use {{first_name}} for personalization"
          maxLength={1600}
        />
        <div className="text-xs text-muted-foreground text-right">{body.length}/1600</div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="hero" onClick={send} disabled={sending || !body.trim()}>
            <Send className="mr-1 h-4 w-4" />
            {sending ? "Sending…" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SendEmailDialog({ open, onOpenChange, contact, onSent }: any) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const send = async () => {
    if (!subject.trim() || !body.trim()) return;
    setSending(true);
    try {
      const html = `<div style="font-family:system-ui,sans-serif;line-height:1.5">${body.replace(/\n/g, "<br/>")}</div>`;
      const res = await sendEmail({
        data: {
          recipients: [
            { email: contact.email, first_name: contact.first_name, contact_id: contact.id },
          ],
          subject,
          html,
        },
      });
      if (!res.ok)
        throw new Error(res.reason === "not_configured" ? "Email is not configured" : "Forbidden");
      if (res.failed) toast.error("Send failed");
      else toast.success("Email sent");
      setSubject("");
      setBody("");
      onOpenChange(false);
      onSent();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSending(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Email {contact.first_name} ({contact.email})
          </DialogTitle>
        </DialogHeader>
        <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" />
        <Textarea
          rows={8}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write your message…"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="hero"
            onClick={send}
            disabled={sending || !subject.trim() || !body.trim()}
          >
            <Send className="mr-1 h-4 w-4" />
            {sending ? "Sending…" : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Empty() {
  return (
    <div className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
      Nothing yet.
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {title}
      </h3>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}
function Row({
  icon,
  when,
  title,
  body,
  meta,
}: {
  icon?: React.ReactNode;
  when?: string;
  title: string;
  body?: string | null;
  meta?: string;
}) {
  return (
    <div className="rounded-md border border-border bg-card p-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-medium text-foreground">
          {icon}
          {title}
        </div>
        {when && (
          <div className="text-xs text-muted-foreground">{new Date(when).toLocaleDateString()}</div>
        )}
      </div>
      {body && <div className="mt-1 text-xs text-muted-foreground line-clamp-3">{body}</div>}
      {meta && (
        <div className="mt-1 text-[11px] uppercase tracking-wider text-muted-foreground">
          {meta}
        </div>
      )}
    </div>
  );
}

function buildTimeline(d: any) {
  const items: { at: string; title: string; type: string; body?: string }[] = [];
  for (const m of d.sms)
    items.push({ at: m.created_at, type: "SMS", title: `SMS ${m.direction}`, body: m.body });
  for (const m of d.emails)
    items.push({ at: m.created_at, type: "Email", title: m.subject, body: m.body_preview });
  for (const m of d.donations)
    items.push({ at: m.donated_at, type: "Gift", title: `${money(m.amount_cents)} to ${m.fund}` });
  for (const m of d.requests)
    items.push({ at: m.created_at, type: "Request", title: `${m.kind}: ${m.subject}` });
  for (const m of d.volunteerSignups)
    items.push({
      at: m.created_at,
      type: "Volunteer",
      title: m.opportunity?.title ?? "Volunteer signup",
    });
  for (const m of d.rentals)
    items.push({
      at: m.created_at,
      type: "Rental",
      title: m.facility_name_snapshot ?? "Rental request",
    });
  for (const m of d.invites)
    items.push({
      at: m.created_at,
      type: "Invite",
      title: `Invited ${m.first_name} ${m.last_name}`,
    });
  for (const m of d.activity)
    items.push({ at: m.created_at, type: "Note", title: m.activity_type, body: m.description });
  items.sort((a, b) => +new Date(b.at) - +new Date(a.at));
  return items.slice(0, 100);
}
function TimelineList({ items }: { items: any[] }) {
  if (items.length === 0) return <Empty />;
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <Row key={i} when={it.at} title={`${it.type} · ${it.title}`} body={it.body} />
      ))}
    </div>
  );
}
