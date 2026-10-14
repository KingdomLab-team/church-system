/**
 * SEC-05: the first owner of an install must prove they are the installer.
 *
 * The owner role used to go to whoever claimed it first, and a new site is
 * public from its first deploy. Now the installer sets OWNER_CLAIM_CODE in the
 * host's environment (the Deploy button asks for it, `npm run setup` does not
 * need it), and /onboarding asks for the same code before granting the role.
 *
 * Kept free of server imports so the rules are unit-tested directly.
 */

/** Shorter than this is guessable by someone making accounts and trying codes. */
export const OWNER_CLAIM_CODE_MIN_LENGTH = 12;

export type OwnerClaimCheck =
  | { ok: true }
  | { ok: false; reason: "not_configured" | "too_short" | "wrong_code" };

/**
 * Does `given` match the configured code? Both sides are trimmed, because a
 * code pasted into a hosting dashboard or a form picks up stray whitespace
 * and that should not lock the installer out. Comparison is constant-time via
 * `equal`, which the caller supplies (node:crypto lives on the server only).
 */
export function checkOwnerClaimCode(
  configured: string | undefined | null,
  given: string,
  equal: (a: string, b: string) => boolean,
): OwnerClaimCheck {
  const want = (configured ?? "").trim();
  if (!want) return { ok: false, reason: "not_configured" };
  if (want.length < OWNER_CLAIM_CODE_MIN_LENGTH) return { ok: false, reason: "too_short" };
  return equal(want, given.trim()) ? { ok: true } : { ok: false, reason: "wrong_code" };
}

/** What the installer is told for each refusal. Never echoes the code. */
export const OWNER_CLAIM_MESSAGES: Record<
  Exclude<OwnerClaimCheck, { ok: true }>["reason"],
  string
> = {
  not_configured:
    "This site has no owner claim code yet. In your hosting dashboard (Vercel → Project → Settings → Environment Variables), add OWNER_CLAIM_CODE with a long random value, redeploy, then enter it here.",
  too_short: `OWNER_CLAIM_CODE is too short to be safe. Set one of at least ${OWNER_CLAIM_CODE_MIN_LENGTH} characters in your hosting dashboard, redeploy, then try again.`,
  wrong_code: "That claim code is not right. Check OWNER_CLAIM_CODE in your hosting dashboard.",
};
