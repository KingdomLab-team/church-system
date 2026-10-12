import { describe, it, expect } from "vitest";
import { sanitizeAnnouncementHtml as clean } from "./sanitize-announcement.server";

describe("sanitizeAnnouncementHtml", () => {
  describe("keeps what the editor legitimately produces", () => {
    // Every one of these is output the announcement toolbar can actually
    // generate, so a regression here means a church loses formatting.
    it.each([
      ["paragraphs", "<p>Sunday service is at 10.</p><p>All welcome.</p>"],
      ["bold / italic / underline / strike", "<p><strong>A</strong><em>B</em><u>C</u><s>D</s></p>"],
      ["headings", "<h1>A</h1><h2>B</h2><h3>C</h3>"],
      ["bulleted list", "<ul><li>One</li><li>Two</li></ul>"],
      ["numbered list", "<ol><li>One</li><li>Two</li></ol>"],
      ["numbered list with start", '<ol start="3"><li>Three</li></ol>'],
      ["blockquote", "<blockquote><p>Be still.</p></blockquote>"],
      ["code block", "<pre><code>npm run build</code></pre>"],
      ["inline code", "<p><code>x</code></p>"],
      ["horizontal rule", "<p>A</p><hr /><p>B</p>"],
      ["hard break", "<p>Line one<br />Line two</p>"],
    ])("%s", (_label, html) => {
      // Self-closing spelling is normalised by the parser; compare on content.
      expect(clean(html).replace(/\s*\/>/g, ">")).toBe(html.replace(/\s*\/>/g, ">"));
    });

    it("keeps http, https, mailto and tel links", () => {
      for (const href of [
        "https://example.org/x",
        "http://example.org",
        "mailto:office@example.org",
        "tel:+12055551234",
      ]) {
        expect(clean(`<p><a href="${href}">link</a></p>`)).toContain(`href="${href}"`);
      }
    });

    it("adds opener protection to links that open a new tab", () => {
      const out = clean('<p><a href="https://example.org" target="_blank">x</a></p>');
      expect(out).toContain('target="_blank"');
      expect(out).toContain('rel="noopener noreferrer"');
    });

    it("leaves plain text untouched", () => {
      expect(clean("<p>Potluck &amp; picnic at 5</p>")).toBe("<p>Potluck &amp; picnic at 5</p>");
    });
  });

  describe("strips script-capable markup", () => {
    it("removes script tags and their contents", () => {
      const out = clean('<p>hi</p><script>alert("xss")</script>');
      expect(out).not.toContain("<script");
      expect(out).not.toContain("alert");
      expect(out).toContain("<p>hi</p>");
    });

    it.each([
      ["onerror", '<img src="x" onerror="alert(1)">'],
      ["onload", '<body onload="alert(1)">'],
      ["onclick on an allowed tag", '<p onclick="alert(1)">hi</p>'],
      ["onmouseover on a link", '<a href="https://ok.test" onmouseover="alert(1)">x</a>'],
    ])("drops the %s handler", (_l, html) => {
      const out = clean(html);
      expect(out).not.toMatch(/on\w+\s*=/i);
      expect(out).not.toContain("alert");
    });

    it.each([
      ["javascript:", '<a href="javascript:alert(1)">x</a>'],
      ["JaVaScRiPt: mixed case", '<a href="JaVaScRiPt:alert(1)">x</a>'],
      ["data: html", '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>'],
      ["vbscript:", '<a href="vbscript:msgbox(1)">x</a>'],
      ["protocol-relative", '<a href="//evil.test/x">x</a>'],
    ])("drops a %s href", (_l, html) => {
      const out = clean(html);
      expect(out).not.toMatch(/javascript:/i);
      expect(out).not.toMatch(/vbscript:/i);
      expect(out).not.toContain("data:text/html");
      expect(out).not.toContain("//evil.test");
    });

    it("removes svg payloads", () => {
      const out = clean('<svg><script>alert(1)</script></svg><svg onload="alert(1)"></svg>');
      expect(out).not.toContain("<svg");
      expect(out).not.toContain("alert");
    });

    it("removes iframes, objects and embeds", () => {
      const out = clean(
        '<iframe src="https://evil.test"></iframe><object data="x"></object><embed src="x">',
      );
      expect(out).not.toContain("<iframe");
      expect(out).not.toContain("<object");
      expect(out).not.toContain("<embed");
    });

    it("removes style tags and inline style attributes", () => {
      const out = clean('<style>body{display:none}</style><p style="position:fixed">hi</p>');
      expect(out).not.toContain("<style");
      expect(out).not.toContain("display:none");
      expect(out).not.toContain("style=");
    });

    it("removes form controls that could phish for credentials", () => {
      const out = clean('<form action="https://evil.test"><input name="password"></form>');
      expect(out).not.toContain("<form");
      expect(out).not.toContain("<input");
    });

    it("drops images entirely (the editor cannot produce them)", () => {
      expect(clean('<img src="https://example.org/a.png">')).not.toContain("<img");
    });

    it("survives malformed and unclosed markup without leaking a handler", () => {
      for (const bad of [
        '<p><a href="https://ok.test" onclick="alert(1)">unclosed',
        "<p><strong>mismatched</em></p>",
        "<<script>script>alert(1)<</script>/script>",
        '<p title="</p><script>alert(1)</script>">x</p>',
      ]) {
        const out = clean(bad);
        expect(out).not.toMatch(/on\w+\s*=/i);
        expect(out).not.toContain("<script");
      }
    });

    it("does not resurrect a handler after entity decoding", () => {
      const out = clean('<a href="&#106;avascript:alert(1)">x</a>');
      expect(out.toLowerCase()).not.toContain("javascript:");
    });

    it("strips a Tiptap __proto__ attribute (GHSA-cp6q-959q-f8rh)", () => {
      const out = clean('<p __proto__="x" onclick="alert(1)">hi</p>');
      expect(out).toBe("<p>hi</p>");
    });
  });

  describe("edge cases", () => {
    it("handles an empty body", () => {
      expect(clean("")).toBe("");
    });

    it("is idempotent", () => {
      const once = clean("<p>hi</p><script>alert(1)</script>");
      expect(clean(once)).toBe(once);
    });
  });
});
