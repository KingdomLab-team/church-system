import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import {
  Plus,
  Download,
  Copy,
  BarChart3,
  Archive,
  ArchiveRestore,
  QrCode as QrIcon,
} from "lucide-react";
import { buildPayload, randomSlug, QR_TYPE_LABELS, type QrType } from "@/utils/qr";

export const Route = createFileRoute("/admin/qr")({
  head: () => ({ meta: [{ title: "QR Codes · Admin" }] }),
  component: AdminQrPage,
});

interface QrCode {
  id: string;
  name: string;
  type: QrType;
  slug: string | null;
  target: string;
  payload: Record<string, unknown> | null;
  fg_color: string;
  bg_color: string;
  logo_url: string | null;
  ec_level: string;
  is_archived: boolean;
  created_at: string;
}

interface QrScan {
  id: number;
  qr_code_id: string;
  scanned_at: string;
  device_type: string | null;
  os: string | null;
}

function AdminQrPage() {
  const [codes, setCodes] = useState<QrCode[]>([]);
  const [scanCounts, setScanCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [analyticsId, setAnalyticsId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createTemplate, setCreateTemplate] = useState<QrType>("url");

  async function load() {
    setLoading(true);
    const { data: cs } = await supabase
      .from("qr_codes")
      .select("*")
      .order("created_at", { ascending: false });
    const list = (cs as QrCode[]) ?? [];
    setCodes(list);
    if (list.length) {
      const ids = list.map((c) => c.id);
      const { data: scans } = await supabase
        .from("qr_scans")
        .select("qr_code_id")
        .in("qr_code_id", ids);
      const counts: Record<string, number> = {};
      (scans ?? []).forEach((s: { qr_code_id: string }) => {
        counts[s.qr_code_id] = (counts[s.qr_code_id] ?? 0) + 1;
      });
      setScanCounts(counts);
    }
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, []);

  const visible = codes.filter((c) => (showArchived ? c.is_archived : !c.is_archived));

  function shortUrl(slug: string | null) {
    if (!slug) return null;
    return `${typeof window !== "undefined" ? window.location.origin : ""}/r/${slug}`;
  }

  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-primary">QR Codes</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Generate trackable QR codes for bulletins, signage, and events. Trackable codes log
            scans (device, OS) and let you change the destination later without reprinting.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCreateTemplate("connect_card");
              setCreateOpen(true);
            }}
          >
            Connect Card
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCreateTemplate("give_now");
              setCreateOpen(true);
            }}
          >
            Give Now
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setCreateTemplate("guest_wifi");
              setCreateOpen(true);
            }}
          >
            Guest Wi-Fi
          </Button>
          <Button
            onClick={() => {
              setCreateTemplate("url");
              setCreateOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            New QR Code
          </Button>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="h-4 w-4 accent-gold"
          />
          Show archived
        </label>
      </div>

      <div className="mt-4 rounded-xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="p-3">Name</th>
                <th className="p-3">Type</th>
                <th className="p-3">Target / Short URL</th>
                <th className="p-3">Scans</th>
                <th className="p-3">Created</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-muted-foreground">
                    Loading…
                  </td>
                </tr>
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    <QrIcon className="mx-auto mb-2 h-6 w-6 opacity-40" />
                    No {showArchived ? "archived" : ""} QR codes yet.
                  </td>
                </tr>
              ) : (
                visible.map((c) => (
                  <tr key={c.id} className="border-b border-border/60 last:border-0">
                    <td className="p-3 font-medium">{c.name}</td>
                    <td className="p-3">
                      <Badge variant="outline">{QR_TYPE_LABELS[c.type] ?? c.type}</Badge>
                    </td>
                    <td className="p-3 max-w-xs truncate text-xs text-muted-foreground">
                      {c.slug ? (
                        <span className="font-mono">/r/{c.slug}</span>
                      ) : (
                        <span title={c.target}>{c.target}</span>
                      )}
                    </td>
                    <td className="p-3">{scanCounts[c.id] ?? 0}</td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {new Date(c.created_at).toLocaleDateString()}
                    </td>
                    <td className="p-3">
                      <div className="flex justify-end gap-1">
                        {c.slug && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              const u = shortUrl(c.slug);
                              if (u) {
                                void navigator.clipboard.writeText(u);
                                toast.success("Short URL copied");
                              }
                            }}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Download PNG"
                          onClick={() => downloadCode(c, "png")}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Download SVG"
                          onClick={() => downloadCode(c, "svg")}
                        >
                          SVG
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setAnalyticsId(c.id)}>
                          <BarChart3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            await supabase
                              .from("qr_codes")
                              .update({ is_archived: !c.is_archived })
                              .eq("id", c.id);
                            load();
                          }}
                        >
                          {c.is_archived ? (
                            <ArchiveRestore className="h-3.5 w-3.5" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CreateQrDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        defaultType={createTemplate}
        onCreated={() => {
          void load();
        }}
      />
      <AnalyticsSheet codeId={analyticsId} onClose={() => setAnalyticsId(null)} />
    </div>
  );
}

async function downloadCode(c: QrCode, format: "png" | "svg") {
  const value = c.slug ? `${window.location.origin}/r/${c.slug}` : c.target;
  const opts = {
    color: { dark: c.fg_color, light: c.bg_color },
    errorCorrectionLevel: c.ec_level as "L" | "M" | "Q" | "H",
    margin: 2,
    width: 1024,
  };
  if (format === "png") {
    const url = await QRCode.toDataURL(value, opts);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${c.name.replace(/\s+/g, "-")}.png`;
    a.click();
  } else {
    const svg = await QRCode.toString(value, { ...opts, type: "svg" });
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${c.name.replace(/\s+/g, "-")}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }
}

function CreateQrDialog({
  open,
  onOpenChange,
  defaultType,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  defaultType: QrType;
  onCreated: () => void;
}) {
  const [type, setType] = useState<QrType>(defaultType);
  const [name, setName] = useState("");
  const [data, setData] = useState<Record<string, string>>({});
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState("#ffffff");
  const [ec, setEc] = useState<"L" | "M" | "Q" | "H">("M");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    setType(defaultType);
    setData(defaultsForType(defaultType));
    setName(defaultNameForType(defaultType));
    setFg("#000000");
    setBg("#ffffff");
    setEc("M");
  }, [open, defaultType]);

  // Preview
  useEffect(() => {
    let payloadText = "";
    try {
      if (type === "url" || type === "redirect" || type === "connect_card" || type === "give_now") {
        payloadText = data.target || "https://example.com";
      } else {
        payloadText = buildPayload(type, data);
      }
      QRCode.toDataURL(payloadText || " ", {
        color: { dark: fg, light: bg },
        errorCorrectionLevel: ec,
        margin: 2,
        width: 240,
      })
        .then(setPreview)
        .catch(() => setPreview(""));
    } catch {
      setPreview("");
    }
  }, [type, data, fg, bg, ec]);

  async function submit() {
    if (!name.trim()) return toast.error("Give the code a name");
    setBusy(true);
    const isTrackable =
      type === "redirect" || type === "url" || type === "connect_card" || type === "give_now";
    const target =
      type === "url" || type === "redirect" || type === "connect_card" || type === "give_now"
        ? data.target || ""
        : buildPayload(type, data);
    if (!target) {
      setBusy(false);
      return toast.error("Fill in the destination");
    }

    const slug = isTrackable ? randomSlug() : null;
    const { error } = await supabase.from("qr_codes").insert({
      name: name.trim(),
      type,
      slug,
      target,
      payload: data,
      fg_color: fg,
      bg_color: bg,
      ec_level: ec,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("QR code created");
    onOpenChange(false);
    onCreated();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>New QR Code</DialogTitle>
          <DialogDescription>
            Trackable types log scans and let you change the destination later.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-[1fr_240px]">
          <div className="space-y-3">
            <div>
              <Label>Type</Label>
              <Select
                value={type}
                onValueChange={(v) => {
                  setType(v as QrType);
                  setData(defaultsForType(v as QrType));
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(QR_TYPE_LABELS) as QrType[]).map((t) => (
                    <SelectItem key={t} value={t}>
                      {QR_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Name (internal)</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Easter bulletin Connect Card"
              />
            </div>

            <TypeFields type={type} data={data} setData={setData} />

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Foreground</Label>
                <Input
                  type="color"
                  value={fg}
                  onChange={(e) => setFg(e.target.value)}
                  className="h-10"
                />
              </div>
              <div>
                <Label>Background</Label>
                <Input
                  type="color"
                  value={bg}
                  onChange={(e) => setBg(e.target.value)}
                  className="h-10"
                />
              </div>
              <div>
                <Label>Error correction</Label>
                <Select value={ec} onValueChange={(v) => setEc(v as typeof ec)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="L">Low (7%)</SelectItem>
                    <SelectItem value="M">Medium (15%)</SelectItem>
                    <SelectItem value="Q">Quartile (25%)</SelectItem>
                    <SelectItem value="H">High (30%)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-muted/30 p-4">
            {preview ? (
              <img src={preview} alt="QR preview" className="h-48 w-48" />
            ) : (
              <div className="text-xs text-muted-foreground">Preview</div>
            )}
            <div className="mt-2 text-center text-xs text-muted-foreground">Live preview</div>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={submit} disabled={busy}>
            {busy ? "Creating…" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function defaultsForType(t: QrType): Record<string, string> {
  switch (t) {
    case "connect_card":
      return { target: "/visit" };
    case "give_now":
      return { target: "/give" };
    case "guest_wifi":
      return { ssid: "Church Guest", password: "", encryption: "WPA" };
    case "wifi":
      return { ssid: "", password: "", encryption: "WPA" };
    case "vcard":
      return { firstName: "", lastName: "" };
    case "sms":
      return { phone: "", body: "" };
    case "calendar":
      return { title: "", starts: "", ends: "" };
    default:
      return { target: "" };
  }
}
function defaultNameForType(t: QrType): string {
  if (t === "connect_card") return "Connect Card";
  if (t === "give_now") return "Give Now";
  if (t === "guest_wifi") return "Guest Wi-Fi";
  return "";
}

function TypeFields({
  type,
  data,
  setData,
}: {
  type: QrType;
  data: Record<string, string>;
  setData: (d: Record<string, string>) => void;
}) {
  const set = (k: string, v: string) => setData({ ...data, [k]: v });

  if (["url", "redirect", "connect_card", "give_now"].includes(type)) {
    return (
      <div>
        <Label>Destination URL</Label>
        <Input
          value={data.target ?? ""}
          onChange={(e) => set("target", e.target.value)}
          placeholder="https://yourchurch.org/visit"
        />
        {type !== "url" && (
          <p className="mt-1 text-xs text-muted-foreground">
            Trackable — destination can be changed later without reprinting.
          </p>
        )}
      </div>
    );
  }
  if (type === "sms") {
    return (
      <div className="space-y-3">
        <div>
          <Label>Phone</Label>
          <Input
            value={data.phone ?? ""}
            onChange={(e) => set("phone", e.target.value)}
            placeholder="+15555550100"
          />
        </div>
        <div>
          <Label>Prefilled message</Label>
          <Input value={data.body ?? ""} onChange={(e) => set("body", e.target.value)} />
        </div>
      </div>
    );
  }
  if (type === "vcard") {
    return (
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>First name</Label>
          <Input value={data.firstName ?? ""} onChange={(e) => set("firstName", e.target.value)} />
        </div>
        <div>
          <Label>Last name</Label>
          <Input value={data.lastName ?? ""} onChange={(e) => set("lastName", e.target.value)} />
        </div>
        <div>
          <Label>Title</Label>
          <Input value={data.title ?? ""} onChange={(e) => set("title", e.target.value)} />
        </div>
        <div>
          <Label>Organization</Label>
          <Input value={data.org ?? ""} onChange={(e) => set("org", e.target.value)} />
        </div>
        <div>
          <Label>Phone</Label>
          <Input value={data.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />
        </div>
        <div>
          <Label>Email</Label>
          <Input value={data.email ?? ""} onChange={(e) => set("email", e.target.value)} />
        </div>
      </div>
    );
  }
  if (type === "wifi" || type === "guest_wifi") {
    return (
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label>SSID</Label>
          <Input value={data.ssid ?? ""} onChange={(e) => set("ssid", e.target.value)} />
        </div>
        <div>
          <Label>Password</Label>
          <Input value={data.password ?? ""} onChange={(e) => set("password", e.target.value)} />
        </div>
        <div>
          <Label>Encryption</Label>
          <Select value={data.encryption ?? "WPA"} onValueChange={(v) => set("encryption", v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="WPA">WPA / WPA2</SelectItem>
              <SelectItem value="WEP">WEP</SelectItem>
              <SelectItem value="nopass">Open</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    );
  }
  if (type === "calendar") {
    return (
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <Label>Event title</Label>
          <Input value={data.title ?? ""} onChange={(e) => set("title", e.target.value)} />
        </div>
        <div>
          <Label>Starts</Label>
          <Input
            type="datetime-local"
            value={data.starts ?? ""}
            onChange={(e) => set("starts", e.target.value)}
          />
        </div>
        <div>
          <Label>Ends</Label>
          <Input
            type="datetime-local"
            value={data.ends ?? ""}
            onChange={(e) => set("ends", e.target.value)}
          />
        </div>
        <div className="col-span-2">
          <Label>Location</Label>
          <Input value={data.location ?? ""} onChange={(e) => set("location", e.target.value)} />
        </div>
        <div className="col-span-2">
          <Label>Description</Label>
          <Textarea
            value={data.description ?? ""}
            onChange={(e) => set("description", e.target.value)}
          />
        </div>
      </div>
    );
  }
  return null;
}

function AnalyticsSheet({ codeId, onClose }: { codeId: string | null; onClose: () => void }) {
  const [scans, setScans] = useState<QrScan[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!codeId) return;
    setLoading(true);
    supabase
      .from("qr_scans")
      .select("*")
      .eq("qr_code_id", codeId)
      .order("scanned_at", { ascending: false })
      .limit(500)
      .then(({ data }) => {
        setScans((data as QrScan[]) ?? []);
        setLoading(false);
      });
  }, [codeId]);

  const stats = useMemo(() => {
    const last30 = scans.filter((s) => +new Date(s.scanned_at) > Date.now() - 30 * 86400000);
    const byDevice: Record<string, number> = {};
    const byOs: Record<string, number> = {};
    scans.forEach((s) => {
      byDevice[s.device_type ?? "unknown"] = (byDevice[s.device_type ?? "unknown"] ?? 0) + 1;
      byOs[s.os ?? "unknown"] = (byOs[s.os ?? "unknown"] ?? 0) + 1;
    });
    return { total: scans.length, last30: last30.length, byDevice, byOs };
  }, [scans]);

  return (
    <Sheet open={!!codeId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Scan analytics</SheetTitle>
        </SheetHeader>
        {loading ? (
          <div className="mt-6 text-sm text-muted-foreground">Loading…</div>
        ) : (
          <div className="mt-6 space-y-6 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <Metric label="Total scans" value={stats.total} />
              <Metric label="Last 30 days" value={stats.last30} />
            </div>
            <div>
              <div className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
                Device
              </div>
              {Object.entries(stats.byDevice).map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-border/40 py-1">
                  <span className="capitalize">{k}</span>
                  <span>{v}</span>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">OS</div>
              {Object.entries(stats.byOs).map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-border/40 py-1">
                  <span>{k}</span>
                  <span>{v}</span>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
                Recent scans
              </div>
              {scans.slice(0, 20).map((s) => (
                <div
                  key={s.id}
                  className="flex justify-between border-b border-border/40 py-1 text-xs"
                >
                  <span>{new Date(s.scanned_at).toLocaleString()}</span>
                  <span className="text-muted-foreground">
                    {s.device_type ?? "?"} · {s.os ?? "?"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-xl text-primary">{value}</div>
    </div>
  );
}
