import { describe, expect, it } from "vitest";
import { buildSmsConsentText } from "./sms-consent";
import { buildUnsubscribeFooter } from "@/utils/email.server";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";

// Why this file exists.
//
// Both of these strings used to be built from `DEFAULT_CHURCH_NAME`, the
// build-time default in `src/config/church.config.ts`. Nothing in the setup
// path regenerates that file: `agents/setup-runbook.md` step 6b writes
// `church.name` into `app_settings` and stops there, and the human guide
// never mentions the provisioner at all. So on a normal install the constant
// stayed as the template's placeholder church while everything on screen
// correctly showed the real one.
//
// That was invisible in the UI and wrong in exactly the two places where
// being wrong costs something: the stored SMS consent record, which is the
// A2P 10DLC / TCPA audit trail, and the footer of every bulk email.
//
// These tests pin the fix: both take the church name as an argument, and
// neither can fall back to the build-time default.

describe("SMS consent text", () => {
  it("names the church it is given", () => {
    const text = buildSmsConsentText("Redeemer Chapel", "(555) 010-0100");
    expect(text).toContain("Redeemer Chapel");
    expect(text).toContain("(555) 010-0100");
  });

  it("omits the call-us clause when the church has no phone on file", () => {
    const text = buildSmsConsentText("Redeemer Chapel");
    expect(text).not.toContain("or call");
    expect(text).toContain("Redeemer Chapel");
  });

  it("carries the disclosures A2P 10DLC requires", () => {
    const text = buildSmsConsentText("Redeemer Chapel");
    expect(text).toContain("Message frequency varies");
    expect(text).toContain("Msg & data rates may apply");
    expect(text).toContain("STOP");
    expect(text).toContain("HELP");
    expect(text).toContain("Consent is not a condition");
  });

  it("never falls back to the build-time placeholder church", () => {
    const text = buildSmsConsentText("Redeemer Chapel");
    expect(text).not.toContain(DEFAULT_CHURCH_NAME);
  });
});

describe("unsubscribe footer", () => {
  it("names the church it is given", () => {
    const html = buildUnsubscribeFooter(
      "https://example.org/unsubscribe?token=abc",
      "Redeemer Chapel",
    );
    expect(html).toContain("Redeemer Chapel");
    expect(html).not.toContain(DEFAULT_CHURCH_NAME);
  });

  it("escapes a church name containing HTML", () => {
    const html = buildUnsubscribeFooter("https://example.org/u?token=abc", 'St "Mark" & Co <b>');
    expect(html).not.toContain("<b>");
    expect(html).toContain("&amp;");
  });
});
