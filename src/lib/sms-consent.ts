// The wording a person agrees to when they opt in to text messages, stored
// alongside the consent timestamp as the A2P 10DLC / TCPA audit trail.
//
// This is built from the church's RUNTIME identity, never from the build-time
// `churchConfig` default. Nothing in the setup path regenerates
// `src/config/church.config.ts`: `agents/setup-runbook.md` step 6b writes
// `church.name` into `app_settings` and stops there, and the human guide never
// mentions the provisioner at all. So a version of this text built from the
// build-time constant named the template's placeholder church on every real
// install — an audit trail documenting consent given to somebody else, which
// is worse than having none.
//
// Pure and dependency-free so it runs identically during SSR, in the browser,
// and in tests. Keep the wording in step with what `SmsConsentCheckbox`
// renders; `sms-consent.test.ts` asserts they agree.

/**
 * @param churchName  The resolved runtime church name (`church.name`).
 * @param churchPhone The resolved runtime phone, if the church has one on
 *                    file. Omitted entirely rather than left blank when it
 *                    is missing, so the record never reads "or call .".
 */
export function buildSmsConsentText(churchName: string, churchPhone?: string): string {
  const call = churchPhone ? `, or call ${churchPhone}` : "";
  return `I agree to receive recurring text messages from ${churchName} at the phone number provided (event reminders, prayer requests, program updates, and one-time passcodes). Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help${call}. Consent is not a condition of any service. See our Privacy Policy and SMS Terms of Service.`;
}
