import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Camera, CheckCircle2, ArrowLeft, Printer, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lookupPendingCheckin, confirmPendingCheckin } from "@/utils/checkin-mobile.functions";
import { usePrintLabels } from "@/components/checkin/CheckinLabel";
import { ageLabel } from "@/lib/checkin";
import { Button } from "@/components/ui/button";

type Lookup = Extract<Awaited<ReturnType<typeof lookupPendingCheckin>>, { ok: true }>;

/** Chromium's BarcodeDetector (not in Safari yet); optional camera scanning. */
interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]>;
}
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

function getBarcodeDetector(): BarcodeDetectorCtor | null {
  const w = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor };
  return w.BarcodeDetector ?? null;
}

/** Reads the `pending` token out of a scanned kiosk URL (or accepts a raw token). */
export function tokenFromScan(raw: string): string | null {
  try {
    const u = new URL(raw);
    return u.searchParams.get("pending");
  } catch {
    return /^[0-9a-f]{16,128}$/i.test(raw) ? raw : null;
  }
}

/**
 * Kiosk tab for mobile pre-check-ins: type the 6-character code the parent
 * shows, or scan their QR (camera, where the browser supports it). Confirming
 * runs the same check-in as the desk and prints labels.
 */
export function PendingCheckinTab({ initialToken }: { initialToken?: string }) {
  const lookup = useServerFn(lookupPendingCheckin);
  const confirm = useServerFn(confirmPendingCheckin);
  const { print, rendered } = usePrintLabels();
  const [code, setCode] = useState("");
  const [found, setFound] = useState<Lookup | null>(null);
  const [rooms, setRooms] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canScan = typeof window !== "undefined" && getBarcodeDetector() !== null;

  const doLookup = useCallback(
    async (input: { code?: string; token?: string }) => {
      setBusy(true);
      try {
        const r = await lookup({ data: input });
        if (!r.ok) {
          const msg =
            r.reason === "not_found"
              ? "No pending check-in with that code today."
              : r.reason === "expired"
                ? "That code has expired. Ask the parent to start again in the app."
                : "Lookup failed.";
          toast.error(msg);
          return;
        }
        setFound(r);
        setRooms({ ...(r.pending.room_assignments as Record<string, string>) });
      } finally {
        setBusy(false);
      }
    },
    [lookup],
  );

  // Deep link from a scanned QR: /admin/checkin?pending=<token>
  useEffect(() => {
    if (initialToken) void doLookup({ token: initialToken });
  }, [initialToken, doLookup]);

  useEffect(() => {
    if (!scanning) return;
    let cancelled = false;
    let raf = 0;
    const Detector = getBarcodeDetector();
    if (!Detector) return;
    const detector = new Detector({ formats: ["qr_code"] });
    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const token = codes.map((c) => tokenFromScan(c.rawValue)).find(Boolean);
            if (token) {
              setScanning(false);
              void doLookup({ token });
              return;
            }
          } catch {
            /* frame not ready */
          }
          raf = window.setTimeout(() => void tick(), 250);
        };
        void tick();
      } catch {
        toast.error("Camera unavailable. Type the code instead.");
        setScanning(false);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(raf);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [scanning, doLookup]);

  async function doConfirm() {
    if (!found) return;
    setBusy(true);
    try {
      const r = await confirm({ data: { pending_id: found.pending.id, room_assignments: rooms } });
      if (!r.ok) {
        toast.error("Could not confirm", { description: String(r.reason) });
        return;
      }
      toast.success(`Checked in ${r.sessions.length} child(ren)`);
      const { data: roomRows } = await supabase.from("checkin_rooms").select("id, name");
      print(
        r.sessions.map((s) => {
          const child = found.children.find((c) => c.id === s.child_id);
          return {
            childName: child?.first_name ?? "Child",
            roomName: (roomRows ?? []).find((x) => x.id === s.room_id)?.name ?? "—",
            securityCode: s.security_code,
            allergies: child?.allergies ?? null,
            serviceDate: s.service_date,
            checkinTime: new Date(s.checked_in_at).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            }),
            copies: 1,
          };
        }),
      );
      setFound(null);
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  if (found) {
    return (
      <div className="mx-auto max-w-2xl">
        {rendered}
        <button
          onClick={() => setFound(null)}
          className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <div className="rounded-lg border border-gold/40 bg-gold/10 p-4">
          <div className="flex items-center gap-2 font-medium">
            <Smartphone className="h-5 w-5 text-gold" /> Pre-check-in from {found.parent_name}
            {found.parent_phone && (
              <span className="text-sm text-muted-foreground">· {found.parent_phone}</span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Code <span className="font-mono font-semibold">{found.pending.code}</span>. Confirm the
            parent is here with the children, adjust rooms if needed, then check in.
          </p>
        </div>
        <div className="mt-4 space-y-3">
          {found.children.map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-card p-4"
            >
              {c.photo_url ? (
                <img src={c.photo_url} alt="" className="h-12 w-12 rounded-full object-cover" />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  {c.first_name?.[0] ?? "?"}
                </div>
              )}
              <div className="min-w-[140px] flex-1">
                <div className="font-medium">
                  {c.first_name} {c.last_name}
                </div>
                <div className="text-xs text-muted-foreground">{ageLabel(c.date_of_birth)}</div>
                {c.allergies && (
                  <div className="mt-1 text-[11px] font-medium text-destructive">
                    Allergy: {c.allergies}
                  </div>
                )}
              </div>
              <select
                aria-label={`Room for ${c.first_name ?? "child"}`}
                value={rooms[c.id] ?? ""}
                onChange={(e) => setRooms((r) => ({ ...r, [c.id]: e.target.value }))}
                className="h-11 min-w-[180px] rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Select a room…</option>
                {found.rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
        <Button size="lg" className="mt-6 h-12" disabled={busy} onClick={() => void doConfirm()}>
          <Printer className="mr-2 h-4 w-4" /> Confirm, print labels &amp; check in
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md">
      {rendered}
      <p className="mb-4 text-sm text-muted-foreground">
        Parents who pre-checked in from the app show a QR code and a 6-character code. Scan it or
        type it here; nothing is checked in until you confirm.
      </p>
      <input
        value={code}
        onChange={(e) =>
          setCode(
            e.target.value
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, "")
              .slice(0, 6),
          )
        }
        onKeyDown={(e) => {
          if (e.key === "Enter" && code.length === 6) void doLookup({ code });
        }}
        placeholder="6-character code"
        aria-label="Pre-check-in code"
        className="h-20 w-full rounded-lg border-2 border-input bg-background px-4 text-center font-mono text-4xl font-bold tracking-[0.3em] text-foreground"
        maxLength={6}
        autoFocus
      />
      <div className="mt-3 flex gap-2">
        <Button
          className="h-12 flex-1 text-base"
          disabled={code.length !== 6 || busy}
          onClick={() => void doLookup({ code })}
        >
          <CheckCircle2 className="mr-2 h-4 w-4" /> Look up
        </Button>
        {canScan && (
          <Button variant="outline" className="h-12" onClick={() => setScanning((s) => !s)}>
            <Camera className="mr-2 h-4 w-4" /> {scanning ? "Stop" : "Scan QR"}
          </Button>
        )}
      </div>
      {scanning && (
        <video
          ref={videoRef}
          muted
          playsInline
          className="mt-4 aspect-square w-full rounded-lg bg-black object-cover"
        />
      )}
      {!canScan && (
        <p className="mt-3 text-xs text-muted-foreground">
          Tip: scanning the parent&apos;s QR with any phone camera opens this page with the code
          filled in.
        </p>
      )}
    </div>
  );
}
