import type { QueryClient } from "@tanstack/react-query";
import { appKeys, fetchCalendar, fetchServe, fetchSermons } from "@/lib/app-data";

/**
 * Prefetch the data behind adjacent tabs so switching feels instant. Called
 * once from the app layout (client only) shortly after first paint.
 */
export async function prefetchAppTabs(
  queryClient: QueryClient,
  hidden: readonly string[],
  userId: string | null,
): Promise<void> {
  const jobs: Promise<unknown>[] = [
    queryClient.prefetchQuery({
      queryKey: appKeys.calendar(7),
      queryFn: () => fetchCalendar(7, 8),
      staleTime: 60_000,
    }),
  ];
  if (!hidden.includes("sermons")) {
    jobs.push(
      queryClient.prefetchQuery({
        queryKey: appKeys.sermons(1),
        queryFn: () => fetchSermons(1),
        staleTime: 60_000,
      }),
    );
  }
  if (!hidden.includes("serve")) {
    jobs.push(
      queryClient.prefetchQuery({
        queryKey: appKeys.serve(userId),
        queryFn: () => fetchServe(userId),
        staleTime: 60_000,
      }),
    );
  }
  await Promise.allSettled(jobs);
}
