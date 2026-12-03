import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Image, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";

import { ApiError } from "../../src/api/client";
import { useConversations } from "../../src/api/messages";
import { useHome } from "../../src/api/home";
import { getActingOrgId } from "../../src/api/org-context";
import { subscribeToUserChannel } from "../../src/api/pusher";
import { useSession } from "../../src/auth/session";
import { PencilIcon, StoreIcon } from "../../src/components/icons";
import { RdBack, RdSearch } from "../../src/components/market/glyphs";
import { rd, rf } from "../../src/theme/redesign";
import { OnlineDot } from "../../src/components/OnlineDot";
import { isOnline } from "../../src/lib/presence";
import { useActiveTrades } from "../../src/api/trades";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { Tappable } from "../../src/components/Tappable";
import { previewFromContent } from "../../src/components/messages/MessagePayloads";
import { useRealtimeLiveness } from "../../src/lib/trade-liveness";
import { color, font, type } from "../../src/theme/tokens";
import { sizedImage } from "../../src/media/image-url";
import { PremiumName } from "../../src/components/PremiumName";
import { PAPER } from "../../src/components/paper-kit";

/** Board 5's times: "9:14" today, "Yesterday", a weekday this week, else a date. */
function chatTime(dateIso: string): string {
  const d = new Date(dateIso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86400000);
  if (days <= 0) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: false });
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

const AVATAR_TINTS = ["#f6d35a", "#e7d3f5", "#ffe0cc", "#d8e7f7", "#cfe3c8"];
const tintFor = (id: string) => AVATAR_TINTS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % AVATAR_TINTS.length]!;

/**
 * What the list's error state says. A REFUSAL IS NOT AN EMPTY INBOX.
 *
 * `fetchConversations()` used to turn every 403 into an empty list, so a
 * refused request and an inbox with nothing in it both read "No conversations
 * yet" -- which is how a shop owner's empty screen on 26 Sep 2026 could not be
 * told apart from a real one. A 403 now arrives here as an error and is named
 * as a refusal, with the status and code printed small underneath, so a
 * screenshot is enough to say which one happened.
 *
 * ORG_CONTEXT_REFUSED has its own words because the client has ALREADY acted
 * on it: client.ts dropped the shop context on that code, so Retry loads the
 * person's own inbox, and the copy says so rather than promising the shop's.
 */
function conversationsErrorCopy(error: unknown): { headline: string; body: string; code: string | null } {
  if (error instanceof ApiError && error.status === 403) {
    const code = `403 · ${error.code || "FORBIDDEN"}`;
    if (error.code === "ORG_CONTEXT_REFUSED") {
      return {
        headline: "Can’t open the shop’s inbox",
        body: "This account can no longer act for that shop, so you’ve been switched back to your own account. Tap Retry to load your own messages.",
        code,
      };
    }
    return {
      headline: "Messages were refused",
      body: "The server wouldn’t show this inbox to this account. This is a permission problem, not an empty inbox.",
      code,
    };
  }
  return {
    headline: "Something went wrong",
    body: "We couldn’t load your messages right now.",
    code: error instanceof ApiError && error.status > 0 ? `${error.status} · ${error.code}` : null,
  };
}

export default function MessagesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ partner?: string }>();
  const { session } = useSession();
  const queryClient = useQueryClient();
  const { data, error, isPending, isError, isRefetching, refetch } = useConversations(params.partner ?? null);
  const activeTrades = useActiveTrades();
  const [query, setQuery] = useState("");
  // A link here WITH a partner (the offer screen's chat button, the trade
  // menu, a message notification) means "open the chat with them" (13 Nov
  // 2026); it used to stop on this list. Open it once, then drop the param so
  // Back lands on the list instead of bouncing into the chat again.
  useEffect(() => {
    const partner = params.partner;
    if (!partner) return;
    router.setParams({ partner: undefined });
    router.push({ pathname: "/messages/thread", params: { partner } });
  }, [params.partner, router]);
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  useRealtimeLiveness(refetch);
  const conversations = useMemo(
    () => [...(data?.conversations ?? [])].sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime(),
    ),
    [data],
  );

  // Acting as a shop this list is the SHOP's inbox (the server reads the same
  // X-Baylo-Org header), so the realtime channel is the shop's too: `viewerId`
  // is whoever the list was fetched for. See the note in src/api/messages.
  const inboxId = data?.viewerId ?? session?.user.id;
  // Say whose inbox it is only when the server says it answered as the shop,
  // the same test the header pill uses. Deduped with the header's query.
  const { acting } = useHome();
  const shopName = acting && acting.organizationId === getActingOrgId() ? acting.name : null;

  useEffect(() => {
    if (!inboxId) return;

    return subscribeToUserChannel(inboxId, () => {
      void queryClient.invalidateQueries({ queryKey: ["messages", "conversations"] });
    }) ?? undefined;
  }, [queryClient, inboxId]);

  // Board 5's own header: back, "Chats", and a new-message button.
  const header = (
    <View style={[styles.head, { paddingTop: insets.top + 14 }]}>
      <Tappable
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={styles.headBack}
      >
        <RdBack size={22} color={rd.ink} />
      </Tappable>
      <Text style={styles.h1}>Chats</Text>
      <Tappable
        onPress={() => router.push("/messages/new")}
        accessibilityRole="button"
        accessibilityLabel="New message"
        style={styles.newBtn}
        pressedStyle={{ opacity: 0.8 }}
      >
        <PencilIcon size={19} stroke={2} color={rd.ink} />
      </Tappable>
    </View>
  );

  const shopStrip = shopName ? (
    <View style={styles.shopStrip}>
      <StoreIcon size={14} stroke={1.6} color={color.forest} />
      <Text style={styles.shopStripText} numberOfLines={1}>
        {`Inbox for ${shopName} · replies are sent as the shop`}
      </Text>
    </View>
  ) : null;

  if (isPending) {
    return (
      <View style={styles.screen}>
      {header}
      <View style={styles.centered}>
        <ActivityIndicator size="small" color={color.forest} />
        <Text style={styles.headline}>Loading conversations…</Text>
      </View>
      </View>
    );
  }

  if (isError) {
    const failure = conversationsErrorCopy(error);
    return (
      <View style={styles.screen}>
      {header}
      <View style={styles.centered}>
        {/* The worried duck, as on every other "could not load" screen (the
            Profile tab's, for one). The status and code stay underneath, small:
            they are what makes a screenshot of this enough to diagnose it. */}
        <MascotEmptyState
          pose="worry"
          title={failure.headline}
          message={failure.body}
          action={{ label: "Retry", onPress: () => void refetch() }}
        >
          {failure.code ? <Text style={styles.errorCode}>{failure.code}</Text> : null}
        </MascotEmptyState>
      </View>
      </View>
    );
  }

  if (conversations.length === 0) {
    return (
      <View style={styles.screen}>
        {header}
        {shopStrip}
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={color.green} />
          }
        >
          <View style={styles.centered}>
            <MascotEmptyState
              pose="search"
              title="No conversations yet."
              message={
                shopName
                  ? `Messages to ${shopName} will appear here.`
                  : "Messages will appear here when someone starts a conversation."
              }
            />
          </View>
        </ScrollView>
      </View>
    );
  }

  const q = query.trim().toLowerCase();
  // What is live with each person, said on their row: the item and where it stands.
  const tradeTags = new Map<string, { label: string; image: string | null; good: boolean; item: string | null }>();
  for (const o of activeTrades.data?.offers ?? []) {
    if (o.status !== "PENDING" || tradeTags.has(o.counterparty.id)) continue;
    tradeTags.set(o.counterparty.id, {
      label: `${o.direction === "sent" ? "Offer waiting" : "Offer for you"} · ${o.post.title}`,
      image: o.post.image ?? null,
      good: false,
      item: o.post.title,
    });
  }
  for (const t of activeTrades.data?.trades ?? []) {
    const get = t.direction === "sent" ? t.requestedItem : t.offeredItem;
    const at = t.meetup?.agreedAt ? new Date(t.meetup.at) : null;
    tradeTags.set(t.counterparty.id, {
      label: at
        ? `Meetup ${at.toLocaleDateString("en-US", { weekday: "short" })} ${at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
        : `${t.status === "PENDING" ? "Request" : "Trade on"} · ${get?.title ?? "trade"}`,
      image: get?.image ?? null,
      good: !!at || t.status === "ACCEPTED",
      item: get?.title ?? null,
    });
  }
  const shown = conversations.filter(
    (c) =>
      !q || c.partnerName?.toLowerCase().includes(q) || previewFromContent(c.content, c.fromMe).toLowerCase().includes(q),
  );

  const openThread = (item: (typeof conversations)[number]) =>
    router.push({
      pathname: "/messages/thread",
      params: { partner: item.partnerId, partnerName: item.partnerName, partnerAvatar: item.partnerAvatar ?? "" },
    });
  const short = (t: string) => t.split(/[,(]/)[0]!.trim();
  const avatar = (id: string, name: string, uri: string | null, size: number) =>
    uri ? (
      <Image source={{ uri: sizedImage(uri, "thumb") }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: rd.field }} />
    ) : (
      <View style={[styles.initial, { width: size, height: size, borderRadius: size / 2, backgroundColor: tintFor(id) }]}>
        <Text style={styles.initialText}>{name?.trim().charAt(0).toUpperCase() || "?"}</Text>
      </View>
    );

  // The people strip: whoever you talked to last (Chiggy removed, john, 30 Nov 2026),
  // with whoever is online now first and a green dot on them (1 Dec 2026).
  const stripPeople = [...conversations.slice(0, 8)].sort((a, b) => Number(isOnline(b.partnerLastSeenAt)) - Number(isOnline(a.partnerLastSeenAt)));
  const anyOnline = stripPeople.some((c) => isOnline(c.partnerLastSeenAt));
  const strip = (
    <View>
    <Text style={styles.stripLabel} accessibilityRole="header">{anyOnline ? "ONLINE NOW" : "RECENT"}</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
      {stripPeople.map((c) => (
        <Tappable key={c.partnerId} onPress={() => openThread(c)} accessibilityRole="button" accessibilityLabel={`Chat with ${c.partnerName}${isOnline(c.partnerLastSeenAt) ? ", online now" : ""}`} style={styles.stripItem}>
          <View style={styles.stripRing}>
            {avatar(c.partnerId, c.partnerName, c.partnerAvatar, 56)}
            <OnlineDot lastSeenAt={c.partnerLastSeenAt} size={16} inset={1} />
          </View>
          <Text style={styles.stripName} numberOfLines={1}>{c.partnerName?.split(" ")[0]}</Text>
        </Tappable>
      ))}
    </ScrollView>
    </View>
  );

  return (
    <View style={styles.screen}>
      {header}
      {shopStrip}
      <View style={{ paddingHorizontal: 16 }}>
        <View style={styles.search}>
          <RdSearch size={18} color={rd.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search chats"
            placeholderTextColor={rd.muted}
            style={styles.searchInput}
            accessibilityLabel="Search chats"
            returnKeyType="search"
          />
        </View>
      </View>
      <FlatList
        data={shown}
        keyExtractor={(item) => item.partnerId}
        ListHeaderComponent={q ? null : strip}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListFooterComponent={!q && shown.length > 0 ? <Text style={styles.footer}>that&apos;s all your chats</Text> : null}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={rd.green} />
        }
        ListEmptyComponent={
          <View style={{ paddingTop: 48 }}>
            <MascotEmptyState pose="search" size={110} title="No matches" message={`No chats match "${query.trim()}".`} />
          </View>
        }
        renderItem={({ item, index }) => {
          // A system event is written as a pair of rows, so the newest one is
          // often "from" the viewer. It is nobody's message: no "You: " on it.
          const system = item.system ?? /"type":"(trade_completed|offer_update|meetup_update)"/.test(item.content);
          const preview = previewFromContent(item.content, item.fromMe && !system);
          const label = item.fromMe && !system ? `You: ${preview}` : preview;
          const tag = tradeTags.get(item.partnerId);
          const unread = item.unreadCount > 0;
          return (
            <Tappable
              onPress={() => openThread(item)}
              onLongPress={() => router.push({ pathname: "/user", params: { id: item.partnerId } })}
              style={[
                styles.row,
                unread && styles.rowUnread,
                index === 0 && styles.rowFirst,
                index === shown.length - 1 && styles.rowLast,
                index > 0 && styles.rowSep,
              ]}
              pressedStyle={{ opacity: 0.85 }}
              accessibilityRole="button"
              accessibilityLabel={`Open conversation with ${item.partnerName}${unread ? ", unread" : ""}`}
            >
              {index === 0 ? <View style={styles.tape} /> : null}
              <View style={{ width: 56, height: 56 }}>
                {avatar(item.partnerId, item.partnerName, item.partnerAvatar, 56)}
                {tag?.image ? (
                  <Image source={{ uri: sizedImage(tag.image, "thumb") }} style={styles.itemBadge} />
                ) : null}
                <OnlineDot lastSeenAt={item.partnerLastSeenAt} size={15} inset={1} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={styles.nameRow}>
                  <PremiumName premium={item.partnerPremium} rowStyle={{ flexShrink: 1 }} style={[styles.name, { flexShrink: 1 }]}>
                    {tag?.item ? `${item.partnerName} · ${short(tag.item)}` : item.partnerName}
                  </PremiumName>
                  {item.partnerIsShop ? (
                    <View style={styles.shopTag} accessibilityLabel={item.partnerShopVerified ? "Verified shop" : "Shop"}>
                      <Text style={styles.shopTagText}>SHOP</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
                  {label}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 6 }}>
                <Text style={styles.time}>{chatTime(item.lastMessageAt)}</Text>
                {unread ? (
                  <View style={styles.count} accessibilityLabel={`${item.unreadCount} unread`}>
                    <Text style={styles.countText}>{item.unreadCount > 9 ? "9+" : item.unreadCount}</Text>
                  </View>
                ) : null}
              </View>
            </Tappable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 },
  shopTag: { backgroundColor: rd.check, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  shopTagText: { color: "#ffffff", fontSize: 10, fontFamily: rf.bold, letterSpacing: 0.4 },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 8, backgroundColor: PAPER },
  headBack: { width: 40, height: 40, marginLeft: -8, alignItems: "center", justifyContent: "center" },
  h1: { flex: 1, fontFamily: rf.display, fontSize: 26, color: rd.ink },
  newBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: rd.control, alignItems: "center", justifyContent: "center" },
  search: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 999, paddingHorizontal: 14, height: 42, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", backgroundColor: "#fffdf6" },
  searchInput: { flex: 1, fontFamily: rf.regular, fontSize: 15, color: rd.ink, paddingVertical: 0 },
  strip: { gap: 14, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14 },
  stripLabel: { fontFamily: rf.bold, fontSize: 11.5, letterSpacing: 1.6, color: rd.muted, paddingHorizontal: 16, paddingTop: 14 },
  stripRing: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: rd.white, alignItems: "center", justifyContent: "center", shadowColor: "#503c14", shadowOpacity: 0.1, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  stripItem: { width: 62, alignItems: "center", gap: 4 },
  stripName: { fontFamily: rf.regular, fontSize: 12, color: rd.ink, textAlign: "center" },
  initial: { alignItems: "center", justifyContent: "center" },
  initialText: { fontFamily: rf.bold, fontSize: 20, color: rd.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14, marginHorizontal: 12, backgroundColor: rd.white },
  rowUnread: { backgroundColor: "#fdf6dc" },
  rowFirst: { borderTopLeftRadius: 12, borderTopRightRadius: 12, marginTop: 6 },
  rowLast: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  rowSep: { borderTopWidth: 1, borderTopColor: "#f1ebdd" },
  tape: { position: "absolute", top: -9, left: "50%", marginLeft: -24, width: 48, height: 16, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  itemBadge: { position: "absolute", right: -5, top: -4, width: 26, height: 26, borderRadius: 3, borderWidth: 2, borderColor: rd.white, backgroundColor: rd.field, transform: [{ rotate: "8deg" }] },
  count: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: "#c8361d", alignItems: "center", justifyContent: "center" },
  countText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
  footer: { fontFamily: rf.medium, fontSize: 13, color: rd.muted, paddingHorizontal: 18, paddingTop: 14 },
  name: { fontFamily: rf.bold, fontSize: 15.5, color: rd.ink, flexShrink: 1 },
  preview: { fontFamily: rf.regular, fontSize: 14, color: rd.muted },
  previewUnread: { fontFamily: rf.bold, color: rd.ink },
  time: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  screen: { flex: 1, backgroundColor: PAPER },
  centered: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 24, backgroundColor: PAPER },
  headline: { marginTop: 16, fontFamily: font.displayBold, fontSize: 22, lineHeight: 28, color: color.ink, textAlign: "center" },
  errorCode: { marginTop: 8, ...type.gridMeta, color: color.inkMuted, textAlign: "center" },
  shopStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: color.greenWash,
    borderBottomWidth: 1,
    borderBottomColor: color.divider,
  },
  shopStripText: { flex: 1, fontFamily: font.sansSemi, fontSize: 12, color: color.forest },
});
