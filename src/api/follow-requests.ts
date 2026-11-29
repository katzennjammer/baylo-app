import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { legacyFailure, request } from "./client";

/** One incoming follow request, as GET /api/follows returns it. */
export interface FollowRequest {
  id: string;
  createdAt: string;
  follower: { id: string; name: string | null; avatar: string | null; location: string | null };
}

/** People tab (redesign phase 1): requests waiting for you, newest first. */
export function useFollowRequests() {
  return useQuery({
    queryKey: ["follow-requests"],
    queryFn: async (): Promise<FollowRequest[]> => {
      const response = await request("/api/follows");
      if (!response.ok) await legacyFailure(response, "Could not load follow requests");
      return (await response.json()) as FollowRequest[];
    },
  });
}

/** Accept or decline one request. The list and the home counts are re-read. */
export function useAnswerFollowRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: "accept" | "decline" }) => {
      const response = await request(`/api/follows/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!response.ok) await legacyFailure(response, "Could not answer that request");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["follow-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      void queryClient.invalidateQueries({ queryKey: ["profile-connections"] });
    },
  });
}
