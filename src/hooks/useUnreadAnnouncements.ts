import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { unreadAnnouncementCount } from "@/utils/announcements.functions";

/** Unread announcements for the tab-bar badge; 0 when signed out or disabled. */
export function useUnreadAnnouncements(enabled = true): number {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["app", "announcements", "unread", user?.id ?? "anon"],
    queryFn: async () => (await unreadAnnouncementCount()).count,
    enabled: enabled && !!user,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
  return data ?? 0;
}
