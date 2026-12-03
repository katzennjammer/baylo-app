import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useProfileConnections } from "../../src/api/profile";
import { useUserSearch } from "../../src/api/users";
import { useSession } from "../../src/auth/session";
import { RdBack, RdClose, RdSearch } from "../../src/components/market/glyphs";
import { Tappable } from "../../src/components/Tappable";
import { sizedImage } from "../../src/media/image-url";
import { rd, rf } from "../../src/theme/redesign";
import { PAPER, Ticket } from "../../src/components/paper-kit";

/**
 * New message (design gap, board 5's pencil button; 30 Nov 2026).
 *
 * Pick anyone and open a chat with them. With nothing typed it lists the
 * people you follow, then the people who follow you -- the likeliest people to
 * write to. Typing two letters searches every trader and shop, the same search
 * the Search screen uses. Picking someone opens the ordinary chat thread; the
 * conversation itself is only made when the first message is sent, exactly as
 * from "Message" on a profile.
 */

type Row = {
  id: string;
  name: string;
  avatar: string | null;
  meta: string;
  shop: boolean;
};

export default function NewMessageScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const viewerId = useSession().session?.user.id;
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  const searching = debounced.length >= 2;
  const search = useUserSearch(debounced, searching);
  const following = useProfileConnections(viewerId, "following", !searching);
  const followers = useProfileConnections(viewerId, "followers", !searching);

  const rows: { title: string | null; data: Row[] } = useMemo(() => {
    if (searching) {
      const users = search.data?.pages.flatMap((p) => p.users) ?? [];
      return {
        title: null,
        data: users
          .filter((u) => u.id !== viewerId)
          .map((u) => ({
            id: u.id,
            name: u.org ? u.org.name : u.name,
            avatar: u.org ? u.org.logoUrl : u.avatar,
            shop: !!u.org,
            meta: u.org
              ? u.org.verified ? "Shop · verified" : "Shop"
              : [u.location?.trim() || null, u.totalTrades > 0 ? `${u.totalTrades} ${u.totalTrades === 1 ? "trade" : "trades"}` : null]
                  .filter(Boolean)
                  .join(" · ") || "Trader",
          })),
      };
    }
    const seen = new Set<string>();
    const data: Row[] = [];
    for (const [list, meta] of [
      [following.users, "You follow them"],
      [followers.users, "Follows you"],
    ] as const) {
      for (const u of list) {
        if (seen.has(u.id) || u.id === viewerId) continue;
        seen.add(u.id);
        data.push({ id: u.id, name: u.name, avatar: u.avatar, shop: false, meta: u.followsYou && meta === "You follow them" ? "You follow each other" : meta });
      }
    }
    return { title: data.length > 0 ? "People you know" : null, data };
  }, [searching, search.data, following.users, followers.users, viewerId]);

  const loading = searching ? search.isPending : following.isPending || followers.isPending;

  const open = (r: Row) =>
    router.replace({
      pathname: "/messages/thread",
      params: { partner: r.id, partnerName: r.name, partnerAvatar: r.avatar ?? "" },
    });

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.head}>
        <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
          <RdBack size={22} color={rd.ink} />
        </Tappable>
        <Text style={s.h1}>New message</Text>
      </View>

      <View style={s.searchBar}>
        <RdSearch size={18} color={rd.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          autoFocus
          placeholder="Search traders and shops"
          placeholderTextColor="#8a8f85"
          autoCorrect={false}
          returnKeyType="search"
          style={s.input}
        />
        {query ? (
          <Tappable onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel="Clear" hitSlop={10}>
            <RdClose size={18} color={rd.muted} />
          </Tappable>
        ) : null}
      </View>

      <FlatList
        data={rows.data}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={rows.title ? <Text style={s.section}>{rows.title}</Text> : null}
        onEndReached={() => {
          if (searching && search.hasNextPage && !search.isFetchingNextPage) void search.fetchNextPage();
          if (!searching && following.hasNextPage && !following.isFetchingNextPage) void following.fetchNextPage();
        }}
        renderItem={({ item: r }) => (
          <Tappable onPress={() => open(r)} accessibilityRole="button" accessibilityLabel={`Message ${r.name}`} style={s.row} pressedStyle={{ backgroundColor: rd.lineSoft }}>
            {r.avatar ? (
              <Image source={{ uri: sizedImage(r.avatar, "thumb") }} contentFit="cover" style={s.avatar} />
            ) : (
              <View style={[s.avatar, s.initials, { backgroundColor: r.shop ? "#f4efe4" : rd.yellow }]}>
                <Text style={s.initialsText}>{initials(r.name)}</Text>
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.name} numberOfLines={1}>{r.name}</Text>
              <Text style={s.meta} numberOfLines={1}>{r.meta}</Text>
            </View>
            {/* Round 3 (john, 3 Dec 2026): a ticket, like every other button. */}
            <Ticket label="Message" tone="white" onPress={() => open(r)} accessibilityLabel={`Message ${r.name}`} height={36} cutFrom={PAPER} style={{ paddingHorizontal: 20 }} textStyle={{ fontSize: 13.5 }} />
          </Tappable>
        )}
        ListEmptyComponent={
          loading && (searching || viewerId) ? (
            <ActivityIndicator color={rd.green} style={{ marginTop: 32 }} />
          ) : (
            <View style={s.empty}>
              <Text style={s.emptyTitle}>{searching ? `No one called "${debounced}"` : "Find someone to message"}</Text>
              <Text style={s.emptyBody}>
                {searching ? "Try a shorter name, or check the spelling." : "Type a name to search every trader and shop on Baylo."}
              </Text>
            </View>
          )
        }
      />
    </View>
  );
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "?";
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER },
  head: { height: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 6, gap: 4 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  h1: { fontFamily: rf.display, fontSize: 22, color: rd.ink },
  searchBar: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 12, height: 44, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", backgroundColor: "#fffdf6" },
  input: { flex: 1, fontFamily: rf.regular, fontSize: 15, color: rd.ink, paddingVertical: 0 },
  section: { fontFamily: rf.bold, fontSize: 13, color: rd.muted, marginHorizontal: 16, marginTop: 8, marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  initials: { alignItems: "center", justifyContent: "center" },
  initialsText: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  name: { fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  meta: { fontFamily: rf.regular, fontSize: 13, color: rd.muted, marginTop: 1 },
  empty: { alignItems: "center", paddingTop: 40, paddingHorizontal: 32, gap: 4 },
  emptyTitle: { fontFamily: rf.bold, fontSize: 15, color: rd.ink, textAlign: "center" },
  emptyBody: { fontFamily: rf.regular, fontSize: 13.5, color: rd.muted, textAlign: "center" },
});
