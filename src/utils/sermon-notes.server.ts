import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { YoutubeTranscript } from "youtube-transcript";
import { getLlmConfig } from "@/utils/llm.server";

export async function assertStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const staff = (data ?? []).some(
    (r: { role: string }) => r.role === "admin" || r.role === "leader",
  );
  if (!staff) throw new Error("Forbidden");
}

const SYSTEM_PROMPT = `You are a Methodist sermon analyst. Given a sermon transcript, you produce a thorough, faithful study guide. Stay grounded in what the preacher actually said. Do not invent scriptures the preacher did not reference; if uncertain, omit. Write for adult lay readers in a warm, pastoral voice.`;

const TOOL_SCHEMA = {
  type: "function" as const,
  function: {
    name: "produce_study_guide",
    description: "Return a detailed sermon study guide.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        theme: { type: "string", description: "One-sentence central theme/big idea." },
        summary: { type: "string", description: "3-5 paragraph summary of the sermon." },
        key_scriptures: { type: "array", items: { type: "string" } },
        main_points: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: { title: { type: "string" }, explanation: { type: "string" } },
            required: ["title", "explanation"],
          },
        },
        application: { type: "string" },
        reflection_prompts: { type: "array", items: { type: "string" } },
        discussion_questions: { type: "array", items: { type: "string" } },
      },
      required: [
        "theme",
        "summary",
        "key_scriptures",
        "main_points",
        "application",
        "reflection_prompts",
        "discussion_questions",
      ],
    },
  },
};

interface StudyGuide {
  theme: string;
  summary: string;
  key_scriptures: string[];
  main_points: { title: string; explanation: string }[];
  application: string;
  reflection_prompts: string[];
  discussion_questions: string[];
}

function renderMarkdown(sermonTitle: string, g: StudyGuide): string {
  const parts: string[] = [];
  parts.push(`# ${sermonTitle}`);
  parts.push(`**Theme:** ${g.theme}`);
  if (g.key_scriptures.length) parts.push(`**Key Scriptures:** ${g.key_scriptures.join("; ")}`);
  parts.push(`## Summary\n${g.summary}`);
  parts.push(`## Main Points`);
  g.main_points.forEach((p, i) => parts.push(`### ${i + 1}. ${p.title}\n${p.explanation}`));
  parts.push(`## Application\n${g.application}`);
  parts.push(`## Reflection Prompts`);
  g.reflection_prompts.forEach((q) => parts.push(`- ${q}`));
  parts.push(`## Discussion Questions`);
  g.discussion_questions.forEach((q, i) => parts.push(`${i + 1}. ${q}`));
  return parts.join("\n\n");
}

export async function fetchTranscript(
  videoId: string,
): Promise<{ text: string; source: string } | { error: string }> {
  try {
    const items = await YoutubeTranscript.fetchTranscript(videoId);
    const text = items
      .map((i) => i.text)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (!text || text.length < 200) return { error: "Transcript too short or empty." };
    return { text, source: "youtube_auto" };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not fetch transcript." };
  }
}

async function callAI(
  transcript: string,
): Promise<{ guide?: StudyGuide; model?: string; error?: string }> {
  const llm = await getLlmConfig();
  if (!llm)
    return {
      error: "AI is not configured. Add an LLM API key in Admin → Settings → Integrations.",
    };
  const model = llm.model;
  const truncated =
    transcript.length > 60000 ? transcript.slice(0, 60000) + "…[truncated]" : transcript;
  const res = await fetch(`${llm.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${llm.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Sermon transcript:\n\n${truncated}` },
      ],
      tools: [TOOL_SCHEMA],
      tool_choice: { type: "function", function: { name: "produce_study_guide" } },
    }),
  });
  if (!res.ok) {
    if (res.status === 429)
      return { error: "AI rate limit exceeded. Please try again in a minute." };
    if (res.status === 402)
      return { error: "AI credits exhausted for the configured LLM provider." };
    return { error: `AI error ${res.status}: ${await res.text()}` };
  }
  const json = await res.json();
  const args = json?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  if (!args) return { error: "AI returned no structured output." };
  try {
    return { guide: JSON.parse(args), model };
  } catch {
    return { error: "AI output was not valid JSON." };
  }
}

// Internal helper — does NOT enforce auth. Only call from already-authorized contexts.
export async function _generateSermonNotesInternal(
  sermonId: string,
  transcriptOverride = "",
): Promise<{ ok: true } | { error: string }> {
  const { data: sermon, error: sErr } = await supabaseAdmin
    .from("sermons")
    .select("id, title, youtube_video_id")
    .eq("id", sermonId)
    .single();
  if (sErr || !sermon) return { error: "Sermon not found." };

  await supabaseAdmin
    .from("sermon_notes")
    .upsert(
      { sermon_id: sermon.id, generation_status: "processing", error_message: null },
      { onConflict: "sermon_id" },
    );

  let transcript = transcriptOverride;
  let source = "manual";
  if (!transcript) {
    const t = await fetchTranscript(sermon.youtube_video_id);
    if ("error" in t) {
      await supabaseAdmin
        .from("sermon_notes")
        .update({ generation_status: "failed", error_message: `Transcript: ${t.error}` })
        .eq("sermon_id", sermon.id);
      return { error: `Transcript fetch failed: ${t.error}` };
    }
    transcript = t.text;
    source = t.source;
  }

  const ai = await callAI(transcript);
  if (ai.error || !ai.guide) {
    await supabaseAdmin
      .from("sermon_notes")
      .update({
        generation_status: "failed",
        error_message: ai.error ?? "Unknown AI error",
        transcript,
      })
      .eq("sermon_id", sermon.id);
    return { error: ai.error ?? "AI generation failed" };
  }

  const md = renderMarkdown(sermon.title || "Sermon Notes", ai.guide);
  const { error: uErr } = await supabaseAdmin
    .from("sermon_notes")
    .update({
      transcript,
      transcript_source: source,
      theme: ai.guide.theme,
      summary: ai.guide.summary,
      key_scriptures: ai.guide.key_scriptures,
      main_points: ai.guide.main_points,
      application: ai.guide.application,
      reflection_prompts: ai.guide.reflection_prompts,
      discussion_questions: ai.guide.discussion_questions,
      notes_markdown: md,
      generation_status: "ready",
      error_message: null,
      model_used: ai.model,
      generated_at: new Date().toISOString(),
      manually_edited: false,
    })
    .eq("sermon_id", sermon.id);
  if (uErr) return { error: uErr.message };
  return { ok: true };
}
