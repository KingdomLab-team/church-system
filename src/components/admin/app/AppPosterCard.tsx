import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { QrCode, Download, Printer, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { churchConfig } from "@/config/church.config";
import { readableOn } from "@/lib/theme";

// Letter at 150dpi. Prints crisp on a home printer and is small enough to email.
const W = 1275;
const H = 1650;

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    cut[maxLines - 1] = cut[maxLines - 1].replace(/\s?\S*$/, "…");
    return cut;
  }
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Admin → App → QR poster. A QR to /app/install plus a print-ready poster
 * (logo, app name, QR, one-line instruction) as PNG download or print view.
 * Reuses the `qrcode` package the QR Codes page already uses.
 */
export function AppPosterCard() {
  const church = useChurchSettings();
  // Build the QR from the origin the admin is actually on, not `site.domain`.
  // `site.domain` is blank until someone fills in Church Info, and `pick()`
  // then falls back to the template's example domain, which silently produced
  // a poster pointing at a church that does not exist. The origin is always
  // correct and needs no setup. SSR has no `window`, so fall back to the
  // configured domain there; the effect below re-renders once mounted.
  const origin =
    typeof window !== "undefined" ? window.location.origin : `https://${church.domain}`;
  const installUrl = `${origin}/app/install`;
  // `site.domain` still matters for emails, receipts and SEO, so say so.
  const domainUnset = !church.domain || church.domain === churchConfig.domain;
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [poster, setPoster] = useState<string>("");
  const [rendering, setRendering] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    void QRCode.toDataURL(installUrl, {
      width: 512,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: church.app.themeColor, light: "#ffffff" },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [installUrl, church.app.themeColor]);

  useEffect(() => {
    if (!qrDataUrl) return;
    let cancelled = false;
    setRendering(true);
    void (async () => {
      const canvas = canvasRef.current ?? document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const theme = church.app.themeColor;
      const onTheme = readableOn(theme);

      // Page + top band.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = theme;
      ctx.fillRect(0, 0, W, 430);

      // Logo or icon in the band.
      const logo = await loadImage(church.logoUrl || church.app.icons.icon512);
      if (!cancelled && logo) {
        const size = 170;
        const x = (W - size) / 2;
        const y = 70;
        ctx.save();
        if (church.logoUrl && church.logoShape === "original") {
          const ratio = logo.naturalWidth / logo.naturalHeight;
          const w = Math.min(420, size * ratio);
          const h = w / ratio;
          ctx.drawImage(logo, (W - w) / 2, y + (size - h) / 2, w, h);
        } else {
          ctx.beginPath();
          if (church.logoUrl && church.logoShape === "circle") {
            ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
          } else {
            const r = 36;
            ctx.roundRect(x, y, size, size, r);
          }
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(logo, x, y, size, size);
        }
        ctx.restore();
      }

      ctx.fillStyle = onTheme;
      ctx.textAlign = "center";
      ctx.font = "600 64px Georgia, serif";
      const nameLines = wrapText(ctx, church.app.name, W - 200, 2);
      nameLines.forEach((line, i) => ctx.fillText(line, W / 2, 310 + i * 74));

      // Instruction.
      ctx.fillStyle = "#111827";
      ctx.font = "600 54px Arial, sans-serif";
      const instr = wrapText(ctx, "Scan to add our church app to your phone", W - 200, 2);
      instr.forEach((line, i) => ctx.fillText(line, W / 2, 560 + i * 66));

      // QR.
      const qr = await loadImage(qrDataUrl);
      if (!cancelled && qr) {
        const size = 720;
        ctx.fillStyle = "#ffffff";
        ctx.drawImage(qr, (W - size) / 2, 700, size, size);
      }

      // Steps + URL.
      ctx.fillStyle = "#374151";
      ctx.font = "400 36px Arial, sans-serif";
      ctx.fillText("Open your camera, point it at the code, tap the link.", W / 2, 1490);
      ctx.fillStyle = "#6b7280";
      ctx.font = "400 32px Arial, sans-serif";
      ctx.fillText(installUrl.replace(/^https:\/\//, ""), W / 2, 1560);

      if (!cancelled) {
        try {
          setPoster(canvas.toDataURL("image/png"));
        } catch {
          // A cross-origin logo without CORS headers taints the canvas.
          setPoster("");
          toast.error("Could not render the poster with your logo", {
            description: "Re-upload the logo in Branding, or print the QR code on its own.",
          });
        }
        setRendering(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [qrDataUrl, church, installUrl]);

  function download(dataUrl: string, filename: string) {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    a.click();
  }

  function printPoster() {
    if (!poster) return;
    const w = window.open("", "_blank", "width=900,height=1100");
    if (!w) return toast.error("Allow pop-ups to print");
    w.document.write(
      `<html><head><title>${church.app.name} poster</title><style>@page{margin:0}body{margin:0}img{width:100%;height:auto;display:block}</style></head><body><img src="${poster}" onload="setTimeout(function(){window.print()},200)"/></body></html>`,
    );
    w.document.close();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(installUrl);
      toast.success("Install link copied");
    } catch {
      toast.error("Couldn't copy");
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="flex items-center gap-2 font-display text-xl text-primary">
        <QrCode className="h-5 w-5 text-gold" /> QR code &amp; poster
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Points to <span className="font-mono text-xs">{installUrl}</span>, which shows the right
        install steps for whatever phone scans it. Put the poster in the lobby, the bulletin, and on
        the screen before service.
      </p>
      {domainUnset && (
        <p className="mt-3 rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm text-foreground">
          This QR uses the address you are browsing right now, so it works. Your website domain is
          still unset though, which affects emails, receipts and search listings. Set it at{" "}
          <span className="font-medium">Settings → Church Info</span>.
        </p>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-[200px_1fr]">
        <div>
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="QR code to the app install page"
              className="w-full rounded-lg border border-border"
            />
          ) : (
            <div className="aspect-square w-full rounded-lg bg-muted" />
          )}
          <div className="mt-2 flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!qrDataUrl}
              onClick={() => download(qrDataUrl, "church-app-qr.png")}
            >
              <Download className="mr-1 h-3.5 w-3.5" /> QR only
            </Button>
            <Button variant="outline" size="sm" onClick={() => void copyLink()}>
              <Copy className="mr-1 h-3.5 w-3.5" /> Link
            </Button>
          </div>
        </div>
        <div>
          <div className="overflow-hidden rounded-lg border border-border bg-muted/40">
            {poster ? (
              <img src={poster} alt="Printable poster preview" className="w-full" />
            ) : (
              <div className="flex aspect-[1275/1650] items-center justify-center text-sm text-muted-foreground">
                {rendering ? "Rendering poster…" : "Poster unavailable"}
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={!poster} onClick={() => download(poster, "church-app-poster.png")}>
              <Download className="mr-2 h-4 w-4" /> Download poster (PNG)
            </Button>
            <Button variant="outline" disabled={!poster} onClick={printPoster}>
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
          </div>
        </div>
      </div>
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
