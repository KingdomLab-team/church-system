import { useState, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface Props {
  /** The explanation. Plain sentences; assume no technical background. */
  children: ReactNode;
  /**
   * Announced to screen readers and used as the button's accessible name.
   * Name the thing being explained, e.g. "About the webhook signing secret".
   */
  label?: string;
  className?: string;
}

/**
 * A small "?" next to a field label that explains what the field is for.
 *
 * Only worth adding where a church admin would genuinely be unsure: provider
 * jargon (SID, webhook secret), settings whose effect is invisible from the
 * form, and anything where a wrong value fails silently. A tooltip on "Email
 * address" is noise, and noise teaches people to ignore the ones that matter.
 *
 * Opens on hover, on keyboard focus, and on click. The click handler matters:
 * Radix tooltips are hover/focus only, which leaves touch users with no way in,
 * and plenty of church staff administer this from a phone.
 */
export function HelpTip({ children, label = "More information", className }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={label}
            onClick={() => setOpen((o) => !o)}
            className={cn(
              "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
              className,
            )}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          align="start"
          className="max-w-xs whitespace-normal bg-popover px-3 py-2 text-xs leading-relaxed text-popover-foreground shadow-md ring-1 ring-border"
        >
          {children}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/**
 * A label with an optional HelpTip after it, for the common
 * `<Label>Text</Label>` + explanation pairing.
 */
export function LabelWithHelp({
  htmlFor,
  children,
  help,
  required,
}: {
  htmlFor?: string;
  children: ReactNode;
  help?: ReactNode;
  required?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <label
        htmlFor={htmlFor}
        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
      >
        {children}
        {required && <span className="ml-1 text-muted-foreground">*</span>}
      </label>
      {help && (
        <HelpTip label={`About ${typeof children === "string" ? children : "this field"}`}>
          {help}
        </HelpTip>
      )}
    </div>
  );
}
