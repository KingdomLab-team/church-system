// Sermon Content: repurpose a sermon transcript into a content pack
// (blog post, social captions, small-group discussion guide). Mirrors the
// sermon-notes engine and reuses the same transcript fetch + configurable LLM.

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getLlmConfig } from "@/utils/llm.server";
import { fetchTranscript } from "@/utils/sermon-notes.server";

const SYSTEM_PROMPT = `You are a church communications writer. Given a sermon transcript, you repurpose it into ready-to-publish content. Stay faithful to what the preacher actually said — do not invent scriptures or claims. Warm, clear, pastoral voice. Write for a general church audience.`;

const TOOL_SCHEMA = {
  type: "function" as const,
  function: {
    name: "produce_content_pack",
    description: "Repurpose a sermon into a blog post, social captions, and a discussion guide.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        blog_markdown: {
          type: "string",
          description:
            "A 500-900 word blog post in Markdown: a compelling title (# heading), intro, 2-4 sections, and a closing reflection. Faithful to the sermon.",
        },
        facebook: {
          type: "string",
          description:
            "A warm Facebook post (~80-150 words) inviting people to engage, with 2-4 relevant hashtags.",
        },
        instagram: {
          type: "string",
          description:
            "A short Instagram caption (~50-100 words) with an inspiring hook and 5-10 hashtags.",
        },
        x: {
          type: "string",
          description: "A single tweet/X post under 280 characters capturing the big idea.",
        },
        discussion_guide_markdown: {
          type: "string",
          description:
            "A small-group discussion guide in Markdown: a one-line summary, 2-3 key scriptures, 4-6 open discussion questions, and a closing prayer prompt.",
        },
      },
      required: ["blog_markdown", "facebook", "instagram", "x", "discussion_guide_markdown"],
    },
  },
};

interface ContentPack {
  blog_markdown: string;
  facebook: string;
  instagram: string;
  x: string;
  discussion_guide_markdown: string;
}

async function callAI(
  transcript: string,
): Promise<{ pack?: ContentPack; model?: string; error?: string }> {
  const llm = await getLlmConfig();
  if (!llm)
    return {
      error: "AI is not configured. Add an LLM API key in Admin → Settings → Integrations.",
    };
  const truncated =
    transcript.length > 60000 ? transcript.slice(0, 60000) + "…[truncated]" : transcript;
  const res = await fetch(`${llm.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${llm.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: llm.model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Sermon transcript:\n\n${truncated}` },
      ],
      tools: [TOOL_SCHEMA],
      tool_choice: { type: "function", function: { name: "produce_content_pack" } },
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
    return { pack: JSON.parse(args), model: llm.model };
  } catch {
    return { error: "AI output was not valid JSON." };
  }
}

// Internal helper — does NOT enforce auth. Only call from authorized contexts.
export async function _generateSermonContentInternal(
  sermonId: string,
  transcriptOverride = "",
): Promise<{ ok: true } | { error: string }> {
  const sb = supabaseAdmin as any;
  const { data: sermon, error: sErr } = await sb
    .from("sermons")
    .select("id, title, youtube_video_id")
    .eq("id", sermonId)
    .single();
  if (sErr || !sermon) return { error: "Sermon not found." };

  await sb
    .from("sermon_content")
    .upsert(
      { sermon_id: sermon.id, generation_status: "processing", error_message: null },
      { onConflict: "sermon_id" },
    );

  let transcript = transcriptOverride;
  let source = "manual";
  if (!transcript) {
    const t = await fetchTranscript(sermon.youtube_video_id);
    if ("error" in t) {
      await sb
        .from("sermon_content")
        .update({ generation_status: "failed", error_message: `Transcript: ${t.error}` })
        .eq("sermon_id", sermon.id);
      return { error: `Transcript fetch failed: ${t.error}` };
    }
    transcript = t.text;
    source = t.source;
  }

  const ai = await callAI(transcript);
  if (ai.error || !ai.pack) {
    await sb
      .from("sermon_content")
      .update({ generation_status: "failed", error_message: ai.error ?? "Unknown AI error" })
      .eq("sermon_id", sermon.id);
    return { error: ai.error ?? "AI generation failed" };
  }

  const { blog_markdown, facebook, instagram, x, discussion_guide_markdown } = ai.pack;
  const { error: uErr } = await sb
    .from("sermon_content")
    .update({
      blog_markdown,
      social_posts: { facebook, instagram, x },
      discussion_guide_markdown,
      transcript_source: source,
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
