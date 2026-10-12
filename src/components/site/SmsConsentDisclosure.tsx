import { Link } from "@tanstack/react-router";
import { useChurchSettings } from "@/hooks/useChurchSettings";

// The stored consent wording lives in `@/lib/sms-consent` (pure, testable,
// and keeps this file exporting only components). Keep the two in step.

/**
 * Compact disclosure shown next to any phone-number field.
 * Required language for A2P 10DLC compliance.
 */
export function SmsConsentDisclosure({ className = "" }: { className?: string }) {
  const church = useChurchSettings();
  return (
    <p className={`text-xs leading-relaxed text-muted-foreground ${className}`}>
      By providing your phone number, you agree to receive recurring text messages from{" "}
      <strong>{church.name}</strong> (event reminders, prayer requests, program updates, and
      one-time passcodes).{" "}
      <strong>Message frequency varies. Msg &amp; data rates may apply.</strong> Reply{" "}
      <strong>STOP</strong> to opt out, <strong>HELP</strong> for help, or call {church.phone}. See
      our{" "}
      <Link to="/privacy" className="underline hover:text-primary">
        Privacy Policy
      </Link>{" "}
      and{" "}
      <Link to="/terms" className="underline hover:text-primary">
        SMS Terms
      </Link>
      . We will never share your number with third parties for marketing.
    </p>
  );
}

/**
 * Unchecked consent checkbox + full disclosure. Use when you need an
 * affirmative opt-in record (CRM contacts, public assistance form, etc.).
 *
 * The form must read the value of the input named `name` (default "sms_consent").
 */
export function SmsConsentCheckbox({
  name = "sms_consent",
  defaultChecked = false,
  required = false,
  className = "",
}: {
  name?: string;
  defaultChecked?: boolean;
  required?: boolean;
  className?: string;
}) {
  const church = useChurchSettings();
  return (
    <label
      className={`flex items-start gap-2 rounded-md border border-border bg-accent/20 p-3 text-xs leading-relaxed text-muted-foreground ${className}`}
    >
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        required={required}
        className="mt-0.5 h-4 w-4 flex-shrink-0 rounded border-border"
      />
      <span>
        I agree to receive recurring text messages from <strong>{church.name}</strong> at the phone
        number provided (event reminders, prayer requests, program updates, and one-time passcodes).{" "}
        <strong>Message frequency varies. Msg &amp; data rates may apply.</strong> Reply{" "}
        <strong>STOP</strong> to opt out, <strong>HELP</strong> for help, or call {church.phone}.
        Consent is not a condition of any service. See our{" "}
        <Link to="/privacy" className="underline hover:text-primary">
          Privacy Policy
        </Link>{" "}
        and{" "}
        <Link to="/terms" className="underline hover:text-primary">
          SMS Terms of Service
        </Link>
        .
      </span>
    </label>
  );
}
