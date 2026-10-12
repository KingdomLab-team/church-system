import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CustomFieldInput } from "@/components/admin/CustomFieldInput";
import { draftFromValue, type Draft } from "@/lib/custom-fields";
import {
  availabilityMessage,
  type FormAvailability,
  type FormField,
  type FormRecord,
} from "@/lib/forms";
import { submitForm } from "@/utils/forms.functions";
import { useAuth } from "@/hooks/useAuth";

/**
 * Renders a form's fields. Used three ways: the public /forms/$slug page, the
 * app's Forms screen, and the admin builder's live preview (`preview`, which
 * never submits). Styling follows AssistanceRequestForm.
 */
export function FormRenderer({
  form,
  fields,
  availability,
  preview = false,
  signInHref,
  onSubmitted,
  consentToken,
}: {
  form: Pick<
    FormRecord,
    "slug" | "title" | "description" | "login_required" | "confirmation_message"
  >;
  fields: FormField[];
  availability: FormAvailability;
  preview?: boolean;
  /** Where "Sign in" goes when the form requires login. */
  signInHref?: string;
  onSubmitted?: () => void;
  /** Background-check consent token from a personal link, when there is one. */
  consentToken?: string;
}) {
  const { user } = useAuth();
  const submit = useServerFn(submitForm);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => {
    const d: Record<string, Draft> = {};
    for (const f of fields) d[f.key] = draftFromValue(f, null);
    return d;
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const closedMessage = availabilityMessage(availability);
  const needsLogin = form.login_required && !user && !preview;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (preview) {
      toast.info("This is a preview; nothing was submitted.");
      return;
    }
    setBusy(true);
    try {
      const res = await submit({
        data: { slug: form.slug, values: drafts, ...(consentToken ? { consentToken } : {}) },
      });
      setDone(res.confirmation);
      onSubmitted?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-sm">
        <p className="whitespace-pre-line">{done}</p>
        <Button
          className="mt-4"
          size="sm"
          variant="outline"
          onClick={() => {
            const d: Record<string, Draft> = {};
            for (const f of fields) d[f.key] = draftFromValue(f, null);
            setDrafts(d);
            setDone(null);
          }}
        >
          Submit another response
        </Button>
      </div>
    );
  }

  if (closedMessage && !preview) {
    return (
      <div className="rounded-md border border-border bg-muted/40 p-4 text-sm">{closedMessage}</div>
    );
  }

  if (needsLogin) {
    return (
      <div className="rounded-md border border-gold/40 bg-gold/10 p-4 text-sm">
        This form requires an account.{" "}
        <Link
          to="/login"
          search={signInHref ? { redirect: signInHref } : undefined}
          className="text-gold underline"
        >
          Sign in or create an account
        </Link>{" "}
        to continue.
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      {form.description && (
        <p className="whitespace-pre-line text-sm text-muted-foreground">{form.description}</p>
      )}
      {fields.length === 0 && (
        <p className="text-sm text-muted-foreground">This form has no questions yet.</p>
      )}
      {fields.map((f) => (
        <CustomFieldInput
          key={f.id}
          def={f}
          draft={drafts[f.key] ?? draftFromValue(f, null)}
          onChange={(next) => setDrafts((d) => ({ ...d, [f.key]: next }))}
          disabled={busy}
          idPrefix={`form-${form.slug}`}
        />
      ))}
      <Button
        type="submit"
        variant="hero"
        disabled={busy || fields.length === 0}
        className="w-full sm:w-auto"
      >
        {busy ? "Sending…" : preview ? "Submit (preview)" : "Submit"}
      </Button>
    </form>
  );
}
