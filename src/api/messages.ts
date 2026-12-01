import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError, apiV1, currentSession, request } from "./client";
import { getActingOrgId } from "./org-context";

/*
 * ── ACTING AS A SHOP, THIS IS THE SHOP'S INBOX (25 Sep 2026) ────────────────
 *
 * Every request here carries X-Baylo-Org (see toHeaderRecord in ./client), and
 * the server answers for the SHOP's backing account while it is set: the
 * conversation list is the shop's, a reply is sent as the shop. So the same
 * screens serve both, and two things here follow the identity rather than the
 * session:
 *
 *   - "mine" in a thread is the INBOX's id, which acting as a shop is not
 *     `currentSession().user.id`. The conversation list returns it as
 *     `viewerId`; bubbles and the realtime channel use that.
 *   - the query keys carry the acting org, so one identity's cached threads
 *     can never render, even for a frame, under the other.
 */

/** The identity segment of every messages query key. */
const identityKey = () => getActingOrgId() ?? "self";

export const conversationsQueryKey = (fallbackPartnerId?: string | null) =>
  ["messages", "conversations", identityKey(), fallbackPartnerId ?? "all"] as const;

export const threadQueryKey = (partnerId: string | null) =>
  ["messages", "thread", identityKey(), partnerId] as const;

export interface ConversationListItem {
  partnerId: string;
  partnerName: string;
  partnerAvatar: string | null;
  /** Premium or VIP now: the gold tag beside the name. Absent on an older server. */
  partnerPremium?: boolean;
  /** The other side is a shop's account: the SHOP tag. Since 1 Dec 2026. */
  partnerIsShop?: boolean;
  /** That shop's business papers were checked. */
  partnerShopVerified?: boolean;
  /** Last used the app: the online dot. Since 1 Dec 2026. */
  partnerLastSeenAt?: string | null;
  lastMessageId: string;
  content: string;
  lastMessageAt: string;
  unreadCount: number;
  fromMe: boolean;
  /**
   * A system event ("Trade completed", an offer update), which is nobody's
   * message. Optional: a server older than 7 Nov 2026 omits it.
   */
  system?: boolean;
}

export interface ConversationListResponse {
  conversations: ConversationListItem[];
  nextCursor?: string | null;
  /**
   * Whose inbox this is: the person, or the acting shop's backing account.
   * Absent from a server before the shop inbox (25 Sep 2026).
   */
  viewerId?: string;
}

export interface ThreadMessage {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  read: boolean;
  createdAt: string;
  /** The message this one answers (swipe to reply), quoted. */
  replyToId?: string | null;
  replyTo?: { id: string; content: string; senderId: string } | null;
}

export interface ImageMessagePayload {
  type: "image";
  url?: string;
  imageUrl?: string;
  caption?: string | null;
  width?: number;
  height?: number;
  imageWidth?: number;
  imageHeight?: number;
}

export interface LegacyThreadResponse {
  partnerId: string;
  partnerName: string;
  partnerAvatar: string | null;
  currentUserId: string;
  messages: ThreadMessage[];
}

export interface LegacyThreadEnvelope {
  messages?: ThreadMessage[];
  partnerId?: string;
  partnerName?: string;
  partnerAvatar?: string | null;
  currentUserId?: string;
  viewerId?: string;
}

async function fetchLegacyThread(partnerId: string): Promise<LegacyThreadResponse> {
  const res = await request(`/api/messages?partnerId=${encodeURIComponent(partnerId)}`);

  if (!res.ok) {
    let body: { error?: string; code?: string } = {};
    try {
      body = (await res.json()) as { error?: string; code?: string };
    } catch {
      // Legacy endpoint failed without JSON; let ApiError describe it below.
    }

    const code = body.code ?? "LEGACY_MESSAGE_ERROR";
    const message = body.error ?? `Could not load messages with ${partnerId}.`;
    throw new ApiError(res.status, code, message);
  }

  const body = (await res.json()) as LegacyThreadEnvelope | ThreadMessage[];
  const messages = Array.isArray(body) ? body : body.messages ?? [];
  if (__DEV__) {
    console.log(
      "[messages/thread] server image payloads",
      messages
        .filter((message) => {
          try { return (JSON.parse(message.content) as { type?: unknown }).type === "image"; } catch { return false; }
        })
        .map((message) => ({ id: message.id, content: message.content })),
    );
  }
  let partnerName = Array.isArray(body) ? "Conversation" : body.partnerName ?? "Conversation";
  let partnerAvatar = Array.isArray(body) ? null : body.partnerAvatar ?? null;
  let inboxId: string | undefined;
  if (Array.isArray(body)) {
    try {
      const { data } = await apiV1<ConversationListResponse>("/api/v1/messages/conversations");
      const conversation = data.conversations.find((item) => item.partnerId === partnerId);
      partnerName = conversation?.partnerName ?? partnerName;
      partnerAvatar = conversation?.partnerAvatar ?? partnerAvatar;
      inboxId = data.viewerId;
    } catch {
      // The thread itself is still useful when the conversation summary is unavailable.
    }
  }
  // The legacy endpoint returns a bare message array, so it cannot carry the
  // viewer id. The conversation list's `viewerId` is the INBOX -- the shop's
  // backing account while acting as it -- and is what bubble ownership needs.
  // Failing that, a two-party thread still says who "me" is: whichever side
  // is not the partner. The session is the last resort, and correct only as
  // oneself.
  const inferred =
    messages.find((m) => m.senderId !== partnerId)?.senderId ??
    messages.find((m) => m.senderId === partnerId)?.receiverId;
  const currentUserId = Array.isArray(body)
    ? inboxId ?? inferred ?? currentSession()?.user.id ?? ""
    : body.currentUserId ?? body.viewerId ?? inferred ?? currentSession()?.user.id ?? "";
  const partnerIdValue = Array.isArray(body) ? partnerId : body.partnerId ?? partnerId;

  return {
    partnerId: partnerIdValue,
    partnerName,
    partnerAvatar,
    currentUserId,
    messages: messages.map((msg) => {
      let content = msg.content;
      try {
        const payload = JSON.parse(content) as ImageMessagePayload;
        if (payload?.type === "image") {
          const normalized = {
            ...payload,
            ...(typeof payload.url !== "string" && typeof payload.imageUrl === "string" ? { url: payload.imageUrl } : {}),
            ...(typeof payload.width !== "number" && typeof payload.imageWidth === "number" ? { width: payload.imageWidth } : {}),
            ...(typeof payload.height !== "number" && typeof payload.imageHeight === "number" ? { height: payload.imageHeight } : {}),
          };
          if (JSON.stringify(normalized) !== content) content = JSON.stringify(normalized);
        }
      } catch {
        // Plain text messages stay untouched.
      }
      return {
        ...msg,
        content,
        createdAt: typeof msg.createdAt === "string" ? msg.createdAt : new Date().toISOString(),
      };
    }),
  };
}

export async function fetchConversations(
  fallbackPartnerId?: string | null,
): Promise<ConversationListResponse> {
  try {
    const { data: body } = await apiV1<ConversationListResponse>("/api/v1/messages/conversations");
    return {
      conversations: Array.isArray(body.conversations) ? body.conversations : [],
      nextCursor: body.nextCursor ?? null,
      viewerId: body.viewerId,
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      // TEMPORARY FALLBACK: the v1 conversations route does not exist yet.
      // The legacy single-thread endpoint requires a partnerId, so if the screen
      // has one we convert that thread into a single conversation entry; otherwise
      // we intentionally return an empty list until the server route is live.
      if (!fallbackPartnerId) return { conversations: [] };

      const legacy = await fetchLegacyThread(fallbackPartnerId);
      const lastMessage = legacy.messages[legacy.messages.length - 1];
      if (!lastMessage) return { conversations: [] };

      return {
        conversations: [
          {
            partnerId: legacy.partnerId,
            partnerName: legacy.partnerName,
            partnerAvatar: legacy.partnerAvatar,
            lastMessageId: lastMessage.id,
            content: lastMessage.content,
            lastMessageAt: lastMessage.createdAt,
            unreadCount: legacy.messages.filter(
              (msg) => !msg.read && msg.receiverId === legacy.currentUserId,
            ).length,
            fromMe: legacy.currentUserId ? lastMessage.senderId === legacy.currentUserId : false,
          },
        ],
      };
    }

    // A 403 is THROWN, never read as an empty list (26 Sep 2026). It used to
    // return `{ conversations: [] }`, so a refused request -- a shop context
    // the server no longer honours, say -- rendered "No conversations yet",
    // identical to an inbox that really is empty. That made a shop owner's
    // empty screen undiagnosable from the phone. The screen now shows a
    // refusal as a refusal; see `conversationsErrorCopy()` in (app)/messages.
    throw error;
  }
}

export function useConversations(fallbackPartnerId?: string | null) {
  return useQuery({
    queryKey: conversationsQueryKey(fallbackPartnerId),
    queryFn: () => fetchConversations(fallbackPartnerId),
    staleTime: 20_000,
  });
}

export function useThread(partnerId: string | null) {
  return useQuery({
    queryKey: threadQueryKey(partnerId),
    enabled: !!partnerId,
    queryFn: async () => {
      if (!partnerId) throw new Error("No partner selected.");
      return fetchLegacyThread(partnerId);
    },
    staleTime: 30_000,
  });
}

export function useSendMessage() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({
      partnerId,
      content,
      replyToId,
    }: {
      partnerId: string;
      content: string;
      /** Swipe to reply: the message this one answers. */
      replyToId?: string | null;
    }) => {
      const res = await request("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receiverId: partnerId, content, ...(replyToId ? { replyToId } : {}) }),
      });

      if (!res.ok) {
        let body: { error?: string; code?: string } = {};
        try {
          body = (await res.json()) as { error?: string; code?: string };
        } catch {
          // Server returned a non-JSON failure body; let ApiError describe it.
        }

        if (res.status === 403 || /blocked|block/i.test(body.error ?? "")) {
          throw new ApiError(
            res.status,
            body.code ?? "BLOCKED_USER",
            body.error ?? "This conversation is unavailable.",
          );
        }

        throw new ApiError(
          res.status,
          body.code ?? "MESSAGE_SEND_FAILED",
          body.error ?? "Your message could not be sent.",
        );
      }

      return (await res.json()) as { id?: string; messageId?: string };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["messages", "conversations"] });
      void qc.invalidateQueries({ queryKey: ["messages", "thread"] });
    },
  });
}

/* ── Chat info: Mute and Delete chat ──────────────────────────────────── */

export interface ChatSettings {
  partnerId: string;
  /** No push for this person's chat messages. Offers and trades still alert. */
  muted: boolean;
  /** "Delete chat" time for this account, or null. */
  clearedAt: string | null;
}

export const chatSettingsKey = (partnerId: string) => ["messages", "settings", partnerId] as const;

export function useChatSettings(partnerId: string | undefined) {
  return useQuery({
    queryKey: chatSettingsKey(partnerId ?? ""),
    enabled: !!partnerId,
    queryFn: async () =>
      (await apiV1<ChatSettings>(`/api/v1/messages/conversations/${encodeURIComponent(partnerId!)}`)).data,
    staleTime: 60_000,
  });
}

/** PATCH one setting. `clear: true` is Delete chat: hidden for you only. */
export function useUpdateChatSettings(partnerId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (change: { muted?: boolean; clear?: true }) =>
      (
        await apiV1<ChatSettings>(`/api/v1/messages/conversations/${encodeURIComponent(partnerId!)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(change),
        })
      ).data,
    onSuccess: (data, change) => {
      qc.setQueryData(chatSettingsKey(data.partnerId), data);
      if (change.clear) {
        void qc.invalidateQueries({ queryKey: ["messages", "thread"] });
        void qc.invalidateQueries({ queryKey: ["messages", "conversations"] });
      }
    },
  });
}
