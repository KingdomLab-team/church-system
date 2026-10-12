import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getLlmConfig } from "@/utils/llm.server";

type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
};

const HELP_INDEX: Record<string, string> = {
  contacts:
    "Admin → CRM Contacts (/admin/contacts). Search, filter, tag, view activity, import via CSV (Import button), edit a contact at /admin/contacts/<id>.",
  membership:
    "Admin → Membership Requests (/admin/membership). Approve/deny pending member applications.",
  giving:
    "Admin → Giving (/admin/giving). View one-time and recurring donations, donor totals; receipts auto-emailed and visible in donor's member portal under My Giving.",
  events:
    "Admin → Events (/admin/events) for individual events. Master Calendar at /admin/calendar shows everything.",
  calendar:
    "Admin → Master Calendar (/admin/calendar). Cross-cutting view of services, events, ministries, missions, Sunday School, volunteers, and facility reservations.",
  facilities:
    "Admin → Facility Rentals (/admin/facilities). Manage rooms/spaces, rental fees, and bookings.",
  checkin:
    "Admin → Children's Check-In (/admin/checkin). Active board, child roster (/admin/checkin/children), rooms (/admin/checkin/rooms), override audit log (/admin/checkin/overrides). Two-staff PIN required for override checkout.",
  email:
    "Admin → Email Center (/admin/email). Compose newsletters, manage templates, view send log; honors per-user communication preferences.",
  sms: "Admin → SMS Center (/admin/sms). Twilio-powered SMS, inbox, send log; honors opt-out preferences.",
  sermons:
    "Admin → Sermons (/admin/sermons). Add YouTube sermons, auto-generate study notes via AI.",
  programs:
    "Admin → Missions & Ministries (/admin/programs) and Sunday School (/admin/sunday-school).",
  volunteer:
    "Admin → Volunteer Slots (/admin/volunteer). Create slots people sign up for from /serve.",
  qr: "Admin → QR Codes (/admin/qr). Generate QR codes that map to short slugs.",
  people: "Admin → Leadership & Staff (/admin/people). Public bios shown on the About page.",
  settings:
    "Admin → Settings (/admin/settings). Roles, integrations (Twilio, Resend), church info.",
  portal:
    "The church app (/app) for members: profile, notification preferences, my children, my giving, groups, sermon notes, mission trips, volunteer board, household directory, mobile check-in, announcements inbox. Admins configure it at /admin/app.",
  pin: "Admin → Settings or Dashboard → 'Checkout PIN' card. Each staff member sets a 4-8 digit PIN used to co-sign two-staff override checkouts.",
  override:
    "On the Active Check-In Board, an admin can press 'Override checkout' to release a child without the parent code. It requires a second admin's PIN and writes to the Check-In Override Log (/admin/checkin/overrides).",
};

const TOOLS = [
  {
    type: "function" as const,
    function: {
      name: "lookup_help",
      description:
        "Look up where to find a feature in the admin or portal. Use for 'where is X', 'how do I Y'.",
      parameters: {
        type: "object",
        properties: {
          topic: {
            type: "string",
            description:
              "Topic keyword. Allowed: contacts, membership, giving, events, calendar, facilities, checkin, email, sms, sermons, programs, volunteer, qr, people, settings, portal, pin, override.",
          },
        },
        required: ["topic"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "search_contacts",
      description: "Search CRM contacts and member profiles by name, email, or phone fragment.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" }, limit: { type: "number" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_contact",
      description: "Get full details for a contact or profile by id.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string" },
          kind: { type: "string", description: "'contact' or 'profile'" },
        },
        required: ["id", "kind"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "list_upcoming_events",
      description: "List upcoming events within N days (default 14, max 90).",
      parameters: { type: "object", properties: { days: { type: "number" } } },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "list_facilities",
      description: "List active facilities (rooms/spaces) with capacity and rental fee.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "list_facility_bookings",
      description: "Upcoming facility bookings within N days (default 14, max 90).",
      parameters: { type: "object", properties: { days: { type: "number" } } },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "giving_summary",
      description:
        "Donation totals over a period in days (default 30, max 365). Returns total, count, by-fund breakdown.",
      parameters: { type: "object", properties: { days: { type: "number" } } },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "list_households",
      description: "Search households by member last-name fragment or address fragment.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "checkin_status",
      description: "Currently checked-in children count and list (id, name, room).",
      parameters: { type: "object", properties: {} },
    },
  },
];

async function runTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  const sb = supabaseAdmin;
  const num = (v: unknown, def: number, max: number) => {
    const n = typeof v === "number" ? v : parseInt(String(v ?? ""), 10);
    return Math.min(max, Math.max(1, isNaN(n) ? def : n));
  };
  switch (name) {
    case "lookup_help": {
      const t = String(args.topic || "").toLowerCase();
      return {
        topic: t,
        info:
          HELP_INDEX[t] ?? "No specific help entry. Direct admin to the relevant sidebar section.",
      };
    }
    case "search_contacts": {
      const qRaw = String(args.query || "").trim();
      const limit = num(args.limit, 10, 25);
      if (!qRaw) return { contacts: [], profiles: [], note: "empty query" };
      const tokens = qRaw.split(/\s+/).filter((t) => t.length >= 2);
      const digits = qRaw.replace(/\D+/g, "");
      const orParts: string[] = [];
      for (const t of tokens.length ? tokens : [qRaw]) {
        const like = `%${t}%`;
        orParts.push(
          `first_name.ilike.${like}`,
          `last_name.ilike.${like}`,
          `email.ilike.${like}`,
          `phone.ilike.${like}`,
        );
      }
      if (digits.length >= 4) {
        orParts.push(`phone.ilike.%${digits}%`);
      }
      const orExpr = orParts.join(",");
      const [{ data: contacts }, { data: profiles }] = await Promise.all([
        sb
          .from("contacts")
          .select("id, first_name, last_name, email, phone, contact_type")
          .or(orExpr)
          .limit(limit),
        sb
          .from("profiles")
          .select("id, first_name, last_name, email, phone, affiliation, archived_at")
          .or(orExpr)
          .limit(limit),
      ]);
      const c = contacts ?? [];
      const p = profiles ?? [];
      return {
        query: qRaw,
        contacts: c.map((x) => ({ ...x, kind: "contact" })),
        profiles: p.map((x) => ({ ...x, kind: "profile" })),
        note:
          c.length + p.length === 0
            ? "No exact match. Do NOT tell the user the person doesn't exist — instead ask them to confirm spelling or try just a first name or last name, then call search_contacts again."
            : undefined,
      };
    }
    case "get_contact": {
      const id = String(args.id);
      const kind = String(args.kind || "profile");
      if (kind === "contact") {
        const { data } = await sb.from("contacts").select("*").eq("id", id).maybeSingle();
        return data ?? { error: "not found" };
      }
      const { data: p } = await sb
        .from("profiles")
        .select(
          "id, first_name, last_name, email, phone, affiliation, address_line1, city, state, postal_code, household_id, date_of_birth",
        )
        .eq("id", id)
        .maybeSingle();
      if (!p) return { error: "not found" };
      const [{ data: roles }, { data: kids }] = await Promise.all([
        sb.from("user_roles").select("role").eq("user_id", id),
        p.household_id
          ? sb
              .from("children")
              .select("id, first_name, last_name, date_of_birth")
              .eq("household_id", p.household_id)
          : Promise.resolve({ data: [] }),
      ]);
      return { ...p, roles: (roles ?? []).map((r) => r.role), household_children: kids ?? [] };
    }
    case "list_upcoming_events": {
      const days = num(args.days, 14, 90);
      const until = new Date(Date.now() + days * 86400000).toISOString();
      const { data } = await sb
        .from("events")
        .select("id, title, starts_at, duration_minutes, location, is_service")
        .gte("starts_at", new Date().toISOString())
        .lte("starts_at", until)
        .order("starts_at")
        .limit(50);
      return { events: data ?? [] };
    }
    case "list_facilities": {
      const { data } = await sb
        .from("facilities")
        .select("id, name, capacity, rental_fee_cents, is_active")
        .order("display_order");
      return { facilities: data ?? [] };
    }
    case "list_facility_bookings": {
      const days = num(args.days, 14, 90);
      const until = new Date(Date.now() + days * 86400000).toISOString();
      const { data } = await sb
        .from("facility_bookings")
        .select("id, facility_id, starts_at, ends_at, purpose, booked_by_name")
        .gte("starts_at", new Date().toISOString())
        .lte("starts_at", until)
        .order("starts_at")
        .limit(100);
      return { bookings: data ?? [] };
    }
    case "giving_summary": {
      const days = num(args.days, 30, 365);
      const since = new Date(Date.now() - days * 86400000).toISOString();
      const { data } = await sb
        .from("donations")
        .select("amount_cents, fund, created_at")
        .gte("created_at", since);
      const ok = data ?? [];
      const total = ok.reduce((s, d) => s + (d.amount_cents || 0), 0);
      const byFund: Record<string, number> = {};
      for (const d of ok)
        byFund[d.fund || "General"] = (byFund[d.fund || "General"] || 0) + (d.amount_cents || 0);
      return {
        period_days: days,
        count: ok.length,
        total_dollars: (total / 100).toFixed(2),
        by_fund_dollars: Object.fromEntries(
          Object.entries(byFund).map(([k, v]) => [k, (v / 100).toFixed(2)]),
        ),
      };
    }
    case "list_households": {
      const q = String(args.query || "").trim();
      if (!q) return { households: [] };
      const like = `%${q}%`;
      const { data: profs } = await sb
        .from("profiles")
        .select("household_id, first_name, last_name, address_line1, city")
        .or(`last_name.ilike.${like},address_line1.ilike.${like},address_normalized.ilike.${like}`)
        .not("household_id", "is", null)
        .limit(40);
      const map = new Map<string, { household_id: string; address?: string; members: string[] }>();
      for (const p of profs ?? []) {
        const hid = p.household_id as string;
        if (!map.has(hid))
          map.set(hid, {
            household_id: hid,
            address: [p.address_line1, p.city].filter(Boolean).join(", "),
            members: [],
          });
        map.get(hid)!.members.push(`${p.first_name ?? ""} ${p.last_name ?? ""}`.trim());
      }
      return { households: Array.from(map.values()) };
    }
    case "checkin_status": {
      const { data } = await sb
        .from("checkin_sessions")
        .select("id, child_id, room_id, checked_in_at, children:child_id(first_name, last_name)")
        .eq("status", "checked_in")
        .order("checked_in_at", { ascending: false })
        .limit(100);
      return {
        count: (data ?? []).length,
        children: (data ?? []).map((s) => {
          const c = s.children as unknown as { first_name?: string; last_name?: string } | null;
          return {
            session_id: s.id,
            child_id: s.child_id,
            room_id: s.room_id,
            name: c ? `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() : null,
          };
        }),
      };
    }
  }
  return { error: `unknown tool ${name}` };
}

const SYSTEM_PROMPT = `You are the ${DEFAULT_CHURCH_NAME} admin assistant. You help staff/admin users (1) navigate the admin console and member portal, and (2) answer factual questions about church data (contacts, profiles, households, events, facilities, giving, check-in).

CRITICAL TOOL-USE RULES — follow these exactly:
- You have NO prior knowledge of any people, contacts, members, households, donations, events, facilities, or check-ins in this church. The ONLY way to know about them is to call a tool.
- If the user mentions a person's name, phone, email, or address, or asks "who is…", "what is X's phone/email/address", "find…", "look up…", or anything similar — you MUST call search_contacts FIRST. Try the full query; if no results, retry with just the last name, then just the first name, before concluding.
- NEVER respond with "I don't see…", "not in the system", or "no record of…" unless you have already called search_contacts (and retried with name fragments) and gotten zero results from BOTH contacts and profiles. Even then, prefer asking the user to confirm spelling rather than asserting non-existence.
- For navigation questions ("where is X", "how do I Y"), call lookup_help first.
- For data questions about events, facilities, giving, households, or check-in, call the matching tool before answering.
- Never invent records, totals, names, IDs, or phone numbers.

Style:
- Be concise. Short bullet lists or plain sentences.
- Format dates/times in friendly local style. Format money as USD.
- Treat donor/giving info as sensitive — share with the requesting admin only.
- Keep replies under ~180 words unless asked for detail.`;

export const askAdminAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const x = (d ?? {}) as { messages?: ChatMessage[] };
    if (!Array.isArray(x.messages)) throw new Error("messages required");
    return { messages: x.messages.slice(-20) };
  })
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);
    const isStaff = (roles ?? []).some((r) => r.role === "admin" || r.role === "leader");
    if (!isStaff) return { error: "Staff access only" };

    const llm = await getLlmConfig();
    if (!llm)
      return {
        error: "AI is not configured. Add an LLM API key in Admin → Settings → Integrations.",
      };

    const convo: ChatMessage[] = [{ role: "system", content: SYSTEM_PROMPT }, ...data.messages];

    for (let step = 0; step < 6; step++) {
      const body: Record<string, unknown> = { model: llm.model, messages: convo, tools: TOOLS };
      // Force tool use on the first turn so the model can't skip the lookup.
      if (step === 0) body.tool_choice = "required";
      const res = await fetch(`${llm.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${llm.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        if (res.status === 429) return { error: "Too many requests — please wait a moment." };
        if (res.status === 402)
          return { error: "AI credits exhausted for the configured LLM provider." };
        return { error: `AI error ${res.status}` };
      }
      const json = await res.json();
      const msg = json?.choices?.[0]?.message;
      if (!msg) return { error: "Empty AI response." };
      convo.push({ role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls });
      const calls = msg.tool_calls as ChatMessage["tool_calls"];
      if (!calls || calls.length === 0) {
        return { reply: String(msg.content ?? "") };
      }
      for (const c of calls) {
        let args: Record<string, unknown> = {};
        try {
          args = JSON.parse(c.function.arguments || "{}");
        } catch {
          /* ignore */
        }
        const result = await runTool(c.function.name, args);
        convo.push({
          role: "tool",
          tool_call_id: c.id,
          name: c.function.name,
          content: JSON.stringify(result).slice(0, 8000),
        });
      }
    }
    return { error: "Assistant gave up after too many tool steps." };
  });
