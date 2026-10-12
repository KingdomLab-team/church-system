import { useState } from "react";
import { Share2, Link as LinkIcon, Mail, MessageSquare, Facebook, Check } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export interface ShareMenuProps {
  url: string;
  title: string;
  description?: string;
  /** Visual size of the trigger button. */
  size?: "sm" | "icon" | "default";
  /** Trigger style. */
  variant?: "ghost" | "outline" | "secondary";
  /** Show "Share" label next to the icon. */
  showLabel?: boolean;
  className?: string;
  align?: "start" | "center" | "end";
}

/** X (Twitter) icon — lucide doesn't have a current X mark. */
function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M18.244 2H21l-6.52 7.45L22 22h-6.79l-4.73-6.19L4.8 22H2l6.97-7.96L2 2h6.91l4.28 5.66L18.244 2Zm-2.38 18h1.88L7.21 4H5.23l10.634 16Z" />
    </svg>
  );
}

export function ShareMenu({
  url,
  title,
  description,
  size = "sm",
  variant = "ghost",
  showLabel = false,
  className,
  align = "end",
}: ShareMenuProps) {
  const [copied, setCopied] = useState(false);

  const text = description ? `${title} — ${description}` : title;
  const enc = (s: string) => encodeURIComponent(s);

  const mailto = `mailto:?subject=${enc(title)}&body=${enc(`${text}\n\n${url}`)}`;
  const sms = `sms:?&body=${enc(`${title} ${url}`)}`;
  const fb = `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`;
  const x = `https://twitter.com/intent/tweet?text=${enc(title)}&url=${enc(url)}`;

  async function copyLink(e: Event) {
    e.preventDefault();
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      } else {
        // Fallback for older browsers
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      setCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy link", { description: url });
    }
  }

  const isIcon = size === "icon" && !showLabel;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={isIcon ? "icon" : "sm"}
          aria-label={`Share ${title}`}
          className={cn(isIcon && "h-8 w-8", className)}
          onClick={(e) => e.stopPropagation()}
        >
          <Share2 className="h-4 w-4" />
          {showLabel && <span className="ml-1.5 text-xs">Share</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-52" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel className="text-xs">Share this</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={copyLink}>
          {copied ? (
            <Check className="mr-2 h-4 w-4 text-emerald-600" />
          ) : (
            <LinkIcon className="mr-2 h-4 w-4" />
          )}
          {copied ? "Copied" : "Copy link"}
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={mailto}>
            <Mail className="mr-2 h-4 w-4" /> Email
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={sms}>
            <MessageSquare className="mr-2 h-4 w-4" /> Text message
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <a href={fb} target="_blank" rel="noopener noreferrer">
            <Facebook className="mr-2 h-4 w-4" /> Facebook
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={x} target="_blank" rel="noopener noreferrer">
            <XIcon className="mr-2 h-4 w-4" /> X (Twitter)
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
