import { supabaseAdmin } from "@/integrations/supabase/client.server";

export { supabaseAdmin };

export type EmailCategory = "newsletter" | "prayer_requests" | "program_updates";
export type SmsCategory = "prayer_requests" | "program_updates";

interface PrefsRow {
  email_all: boolean;
  sms_all: boolean;
  email_newsletter: boolean;
  email_prayer_requests: boolean;
  email_program_updates: boolean;
  sms_prayer_requests: boolean;
  sms_program_updates: boolean;
}

/**
 * Server-side helper for callers that already have admin context
 * (e.g., bulk email/SMS sender). Returns true if message can be delivered.
 */
export async function canSend(input: {
  user_id: string;
  channel: "email" | "sms";
  category: EmailCategory | SmsCategory;
}): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("communication_preferences")
    .select("*")
    .eq("user_id", input.user_id)
    .maybeSingle();
  if (!data) return true;
  if (input.channel === "email") {
    if (!data.email_all) return false;
    const map: Record<EmailCategory, keyof PrefsRow> = {
      newsletter: "email_newsletter",
      prayer_requests: "email_prayer_requests",
      program_updates: "email_program_updates",
    };
    return Boolean(data[map[input.category as EmailCategory]]);
  } else {
    if (!data.sms_all) return false;
    const map: Record<SmsCategory, keyof PrefsRow> = {
      prayer_requests: "sms_prayer_requests",
      program_updates: "sms_program_updates",
    };
    return Boolean(data[map[input.category as SmsCategory]]);
  }
}
