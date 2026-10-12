import { supabaseAdmin } from "@/integrations/supabase/client.server";

// Provider-agnostic LLM configuration for the Admin AI Assistant.
//
// The request shape is OpenAI Chat Completions compatible (messages + tools +
// tool_choice), which works with OpenRouter, the Anthropic OpenAI-compatible
// endpoint, OpenAI, and most gateways. Each church brings its own key.
//
// Resolution order (first non-empty wins):
//   1. app_settings: llm.api_key / llm.base_url / llm.model  (per-church, set in
//      Admin → Settings → Integrations)
//   2. env: LLM_API_KEY / LLM_BASE_URL / LLM_MODEL
//   3. built-in defaults (OpenRouter + a lightweight Claude model)

const LLM_KEYS = ["llm.api_key", "llm.base_url", "llm.model"] as const;

const DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_MODEL = "anthropic/claude-3.5-haiku";

export interface LlmConfig {
  apiKey: string;
  /** Base URL ending in /v1 (no trailing slash). */
  baseUrl: string;
  model: string;
}

/** Resolve the active LLM config, or null if no API key is configured. */
export async function getLlmConfig(): Promise<LlmConfig | null> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("key, value")
    .in("key", LLM_KEYS as unknown as string[]);
  const cfg: Record<string, string> = {};
  for (const row of data ?? []) if (row.value) cfg[row.key] = row.value;

  const apiKey = cfg["llm.api_key"] || process.env.LLM_API_KEY || "";
  if (!apiKey) return null;

  const rawBase = cfg["llm.base_url"] || process.env.LLM_BASE_URL || DEFAULT_BASE_URL;
  const baseUrl = rawBase.replace(/\/+$/, "");

  const model = cfg["llm.model"] || process.env.LLM_MODEL || DEFAULT_MODEL;

  return { apiKey, baseUrl, model };
}
