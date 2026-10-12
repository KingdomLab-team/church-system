import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";

export type EmailCategory = "newsletter" | "prayer_requests" | "program_updates";
export type SmsCategory = "prayer_requests" | "program_updates";

export interface PrefsRow {
  user_id: string;
  email_all: boolean;
  sms_all: boolean;
  email_newsletter: boolean;
  email_prayer_requests: boolean;
  email_program_updates: boolean;
  sms_prayer_requests: boolean;
  sms_program_updates: boolean;
  push_all: boolean;
  push_announcements: boolean;
  push_group_updates: boolean;
  push_serve: boolean;
  push_checkin: boolean;
  push_staff: boolean;
}

export const getMyPreferences = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    let { data } = await supabaseAdmin
      .from("communication_preferences")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (!data) {
      const ins = await supabaseAdmin
        .from("communication_preferences")
        .insert({ user_id: userId })
        .select("*")
        .single();
      data = ins.data;
    }
    return { prefs: data as PrefsRow };
  });

const UpdateInput = z.object({
  email_all: z.boolean().optional(),
  sms_all: z.boolean().optional(),
  email_newsletter: z.boolean().optional(),
  email_prayer_requests: z.boolean().optional(),
  email_program_updates: z.boolean().optional(),
  sms_prayer_requests: z.boolean().optional(),
  sms_program_updates: z.boolean().optional(),
  push_all: z.boolean().optional(),
  push_announcements: z.boolean().optional(),
  push_group_updates: z.boolean().optional(),
  push_serve: z.boolean().optional(),
  push_checkin: z.boolean().optional(),
  push_staff: z.boolean().optional(),
});

export const updateMyPreferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => UpdateInput.parse(input))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    await supabaseAdmin
      .from("communication_preferences")
      .upsert({ user_id: userId, ...data, updated_at: new Date().toISOString() });
    return { ok: true as const };
  });

const RegisterInput = z.object({
  program_id: z.string().uuid(),
  register: z.boolean(),
});

export const setProgramRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => RegisterInput.parse(input))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    if (data.register) {
      await supabaseAdmin
        .from("program_registrations")
        .upsert({ user_id: userId, program_id: data.program_id });
    } else {
      await supabaseAdmin
        .from("program_registrations")
        .delete()
        .eq("user_id", userId)
        .eq("program_id", data.program_id);
    }
    return { ok: true as const };
  });

export const getMyProgramRegistrations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin
      .from("program_registrations")
      .select("program_id")
      .eq("user_id", context.userId);
    return { ids: (data ?? []).map((r: { program_id: string }) => r.program_id) };
  });
