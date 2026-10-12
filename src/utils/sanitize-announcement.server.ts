// Server-side allowlist sanitizer for announcement bodies.
//
// `body_html` is the one place in the app where a human authors raw HTML that
// is later handed to `dangerouslySetInnerHTML` in three places: a member's
// inbox, a group board, and the admin preview. Without this, anyone who can
// write an announcement (admin *or* group leader) could persist script-capable
// markup that then runs in the session of every member and every admin who
// opens it.
//
// The allowlist is deliberately the exact output of the announcement editor
// (`RichTextEditor`: StarterKit + Underline + Link) and nothing more. If a
// formatting button is added there, add its tag here too -- anything not listed
// is dropped rather than escaped, so unknown markup disappears instead of
// showing up as literal angle brackets.
//
// Applied on write *and* on read: churches already running this have rows that
// were stored before sanitizing existed, and those must not be trusted either.

import sanitizeHtml, { type IOptions } from "sanitize-html";

/** Exactly what the announcement editor can produce. */
const ALLOWED_TAGS = [
  "p",
  "br",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "strong",
  "em",
  "s",
  "u",
  "a",
];

export const ANNOUNCEMENT_SANITIZE_OPTIONS: IOptions = {
  allowedTags: ALLOWED_TAGS,
  // Every other attribute is dropped. This is also what defuses Tiptap's
  // `mergeAttributes()` prototype-pollution advisory (GHSA-cp6q-959q-f8rh):
  // even if the editor emits an inherited executable attribute, it is not on
  // this list, so it never reaches storage or a render sink.
  allowedAttributes: {
    a: ["href", "target", "rel"],
    ol: ["start"],
  },
  // No `javascript:`, no `data:`. `sanitize-html` drops the attribute when the
  // protocol is not listed.
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesAppliedToAttributes: ["href"],
  // A protocol-relative `//evil.test` URL is still a navigation off-site; make
  // the author's intent explicit instead of inheriting the page's scheme.
  allowProtocolRelative: false,
  // Drop the *content* of anything script-like rather than leaving the inner
  // text behind as visible page copy.
  nonTextTags: ["style", "script", "textarea", "option", "noscript"],
  transformTags: {
    // A link that opens a new tab gets the full opener protection. `noreferrer`
    // alone already implies `noopener` in current browsers, but older ones need
    // it spelled out and it costs nothing.
    a: (tagName, attribs) => {
      const out: Record<string, string> = {};
      if (attribs.href) out.href = attribs.href;
      if (attribs.target === "_blank") {
        out.target = "_blank";
        out.rel = "noopener noreferrer";
      }
      return { tagName, attribs: out };
    },
  },
};

/**
 * Strip an announcement body down to the allowlist.
 *
 * `sanitize-html` is Node-only, so this module is `.server` and call sites
 * import it lazily -- the same reason `push.server` is loaded that way in
 * `announcements.functions.ts`. A static import from a `.functions.ts` module
 * would drag it into the client bundle.
 */
export function sanitizeAnnouncementHtml(html: string): string {
  return sanitizeHtml(html ?? "", ANNOUNCEMENT_SANITIZE_OPTIONS);
}
