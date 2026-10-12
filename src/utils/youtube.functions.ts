import { createServerFn } from "@tanstack/react-start";

const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);

function isYouTubeUrl(u: string): boolean {
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    return YT_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

// Resolve any user-supplied YouTube channel reference into a UC… channel ID.
// Accepts: UC… ID, @handle, https://youtube.com/@handle, or /channel/UC… URLs.
// Only fetches YouTube domains to prevent SSRF.
export async function resolveChannelId(input: string): Promise<string | null> {
  const raw = (input || "").trim();
  if (!raw) return null;

  // Already a channel ID
  if (/^UC[\w-]{22}$/.test(raw)) return raw;

  // Extract /channel/UC… from a URL
  const channelUrl = raw.match(/channel\/(UC[\w-]{22})/);
  if (channelUrl) return channelUrl[1];

  // Normalize to a handle URL we can scrape — only allow YouTube hosts
  let url: string;
  if (/^https?:\/\//i.test(raw)) {
    if (!isYouTubeUrl(raw)) return null;
    url = raw;
  } else {
    const handle = raw.startsWith("@") ? raw : `@${raw.replace(/[^A-Za-z0-9_.-]/g, "")}`;
    if (handle.length < 2) return null;
    url = `https://www.youtube.com/${handle}`;
  }

  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
    if (!res.ok) return null;
    const html = await res.text();
    const m =
      html.match(/"channelId":"(UC[\w-]{22})"/) ||
      html.match(
        /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/,
      );
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

// Fetches the latest video ID from a YouTube channel's public RSS feed.
// Restricted to YouTube domains to prevent SSRF (public homepage uses this).
export const getLatestVideoId = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => {
    const d = (data ?? {}) as { channelId?: string };
    return { channelId: d.channelId || "UCsBFU2GmYfMr0bFdZpaci7w" };
  })
  .handler(async ({ data }) => {
    try {
      const resolved = await resolveChannelId(data.channelId);
      if (!resolved) return { videoId: null as string | null };
      const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${resolved}`, {
        headers: { "user-agent": "Mozilla/5.0" },
      });
      if (!res.ok) return { videoId: null as string | null };
      const xml = await res.text();
      const match = xml.match(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/);
      return { videoId: match?.[1] ?? null };
    } catch {
      return { videoId: null as string | null };
    }
  });
