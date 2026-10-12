import { Fragment, type ReactNode } from "react";

// A deliberately tiny markdown subset for church-staff-entered content:
// **bold**, *italic*, and [text](https://link). Blank lines split paragraphs.
//
// Rendered as React elements (never dangerouslySetInnerHTML), so arbitrary
// HTML/scripts in the stored text can never execute — safe to render on the
// public site straight from the database.

const INLINE = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((?:https?:\/\/|mailto:|\/)[^)\s]+\))/g;

function renderInline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    const link = part.match(/^\[([^\]]+)\]\(((?:https?:\/\/|mailto:|\/)[^)\s]+)\)$/);
    if (link) {
      const external = !link[2].startsWith("/");
      return (
        <a
          key={i}
          href={link[2]}
          className="underline decoration-gold/60 underline-offset-2 hover:text-primary"
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        >
          {link[1]}
        </a>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

/**
 * Render staff-entered text with paragraph breaks and the markdown-lite
 * inline subset. `className` styles each paragraph.
 */
export function MarkdownLite({ text, className }: { text: string; className?: string }) {
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
  return (
    <>
      {paragraphs.map((para, i) => (
        <p key={i} className={className ?? "whitespace-pre-line"}>
          {renderInline(para)}
        </p>
      ))}
    </>
  );
}

/** One-line helper text for editors, shown under markdown-lite textareas. */
export const MARKDOWN_LITE_HINT =
  "Blank lines create paragraphs. **bold**, *italic*, and [link text](https://example.org) are supported.";
