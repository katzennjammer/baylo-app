import { useInfiniteQuery } from "@tanstack/react-query";

import { apiV1 } from "./client";
import type { Item } from "./types";

/**
 * The listings you have liked (the heart), newest first:
 * GET /api/v1/profile/me/liked. Shown as "Saved" on the Menu and on your
 * profile, and as the list on Your activity.
 */
export function useLikedItems(enabled = true) {
  const query = useInfiniteQuery({
    queryKey: ["liked"],
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({ limit: "20", ...(pageParam ? { cursor: pageParam } : {}) });
      const { data, meta } = await apiV1<{ items: Item[] }>(`/api/v1/profile/me/liked?${qs.toString()}`);
      return { items: data.items, nextCursor: typeof meta.nextCursor === "string" ? meta.nextCursor : null };
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });
  return { ...query, items: query.data?.pages.flatMap((p) => p.items) ?? [] };
}

/** "5" or "20+" while more pages are left. */
export function likedCountLabel(items: Item[], hasMore: boolean): string {
  return `${items.length}${hasMore ? "+" : ""}`;
}
