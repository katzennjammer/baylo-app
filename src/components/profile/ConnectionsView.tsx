import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useRouter } from "expo-router";
import { Circle, Path } from "react-native-svg";

import { useProfileConnections, usePublicProfile } from "../../api/profile";
import { useSession } from "../../auth/session";
import { G } from "../market/glyphs";
import { MascotEmptyState } from "../MascotEmptyState";
import { ConnectionRow } from "./ConnectionsInline";
import { rd, rf } from "../../theme/redesign";

export type ConnectionKind = "followers" | "following";

/**
 * Followers and following (design 2/3, john, 30 Nov 2026): a dark-pill
 * Followers | Following switch with counts, a grey search, then plain rows.
 * Used by the full page (app/(app)/connections.tsx) and by your own People
 * tab, which passes `top` for anything above the switch.
 *
 * On your own followers the list splits in two: the people you have not
 * followed back yet (with Follow back) and the ones you have.
 */
export function ConnectionsView({
  userId,
  kind,
  onKind,
  bottomPad,
  onScroll,
  top,
}: {
  userId: string | undefined;
  kind: ConnectionKind;
  onKind: (next: ConnectionKind) => void;
  bottomPad: number;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  top?: ReactNode;
}) {
  const router = useRouter();
  const { session } = useSession();
  const query = useProfileConnections(userId, kind);
  const profile = usePublicProfile(userId);
  const [search, setSearch] = useState("");
  const viewerId = session?.user.id;
  const own = !!viewerId && userId === viewerId;
  const ownFollowers = own && kind === "followers";
  const counts = profile.data?.counts;
  const switchTo = (next: ConnectionKind) => { if (next !== kind) { setSearch(""); onKind(next); } };

  const users = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? query.users.filter((u) => u.name.toLowerCase().includes(q)) : query.users;
  }, [query.users, search]);
  const sections = useMemo(() => {
    if (!ownFollowers) return [{ key: "all", title: null as string | null, users }];
    // New and Earlier (board A8, 30 Nov 2026): followers from the last 7 days
    // first. An older server sends no dates; then split by Follow back.
    if (users.some((u) => u.followedAt)) {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const fresh = users.filter((u) => u.followedAt && Date.parse(u.followedAt) >= weekAgo);
      const rest = users.filter((u) => !(u.followedAt && Date.parse(u.followedAt) >= weekAgo));
      return [
        { key: "new", title: fresh.length ? `New · ${fresh.length}` : null, users: fresh },
        { key: "rest", title: fresh.length && rest.length ? "Earlier" : null, users: rest },
      ].filter((sec) => sec.users.length > 0);
    }
    const back = users.filter((u) => u.follow.status === "NONE");
    const rest = users.filter((u) => u.follow.status !== "NONE");
    return [
      { key: "back", title: back.length ? `Follow back · ${back.length}` : null, users: back },
      { key: "rest", title: back.length && rest.length ? "Earlier" : null, users: rest },
    ].filter((sec) => sec.users.length > 0);
  }, [ownFollowers, users]);

  const tabCount = (k: ConnectionKind) => (k === "followers" ? counts?.followers : counts?.following);

  return (
    <View style={s.screen}>
      {top}
      <View style={s.tabs}>
        {(["followers", "following"] as const).map((k) => {
          const on = kind === k;
          return (
            <Pressable key={k} onPress={() => switchTo(k)} style={[s.tab, on && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[s.tabText, on && s.tabTextOn]}>
                {tabCount(k) !== undefined ? <Text style={s.tabNum}>{`${tabCount(k)} `}</Text> : null}
                {k === "followers" ? "Followers" : "Following"}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {query.isPending ? (
        <ActivityIndicator color={rd.green} style={{ marginTop: 40 }} />
      ) : query.isError ? (
        <MascotEmptyState pose="worry" size={90} title="Could not load this list" message="Check your connection and try again." action={{ label: "Try again", onPress: () => void query.refetch() }} />
      ) : (
        <ScrollView
          contentContainerStyle={[s.body, { paddingBottom: bottomPad }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={rd.green} />}
          onScroll={(ev) => {
            onScroll?.(ev);
            const e = ev.nativeEvent;
            if (e.layoutMeasurement.height + e.contentOffset.y >= e.contentSize.height - 200 && query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
          }}
          scrollEventThrottle={200}
        >
          {query.users.length > 0 ? (
            <View style={s.search}>
              <G w={2.2} size={18} color={rd.muted}><Circle cx={11} cy={11} r={7} /><Path d="M20 20l-3.5-3.5" /></G>
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={kind === "followers" ? "Search followers" : "Search following"}
                placeholderTextColor={rd.muted}
                style={s.searchInput}
                autoCorrect={false}
                returnKeyType="search"
              />
            </View>
          ) : null}
          {query.users.length === 0 ? (
            <MascotEmptyState
              pose="search"
              size={110}
              title={kind === "following" ? "Not following anyone yet" : "No followers yet"}
              message={kind === "following" ? "Follow traders to see their new listings first." : own ? "When someone follows you, they show up here." : "Nobody follows them yet."}
            />
          ) : users.length === 0 ? (
            <Text style={s.none}>No one called "{search.trim()}" here.</Text>
          ) : (
            sections.map((sec) => (
              <View key={sec.key} style={s.section}>
                {sec.title ? <Text style={s.h2}>{sec.title}</Text> : null}
                <View style={s.card}>
                  {sec.users.map((u, i) => (
                    <ConnectionRow
                      key={u.id}
                      user={u}
                      last={i === sec.users.length - 1}
                      viewerId={viewerId}
                      ownFollowers={ownFollowers}
                      onPress={() => router.push({ pathname: "/user", params: { id: u.id } })}
                    />
                  ))}
                </View>
              </View>
            ))
          )}
          {query.isFetchingNextPage ? <ActivityIndicator color={rd.green} style={{ marginVertical: 18 }} /> : null}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  // Design 2/3 (john, 30 Nov 2026): white page, a dark-pill switch with
  // counts, a grey search, then plain rows.
  screen: { flex: 1, backgroundColor: rd.white },
  tabs: { flexDirection: "row", backgroundColor: rd.control, borderRadius: 999, padding: 3, marginHorizontal: 16, marginTop: 4 },
  tab: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 999 },
  tabOn: { backgroundColor: rd.ink },
  tabText: { fontFamily: rf.semi, fontSize: 14, color: rd.ink2 },
  tabTextOn: { color: rd.white },
  tabNum: { fontFamily: rf.bold },
  body: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 999, paddingHorizontal: 14, height: 42, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", backgroundColor: "#fffdf6" },
  searchInput: { flex: 1, fontFamily: rf.regular, fontSize: 14.5, color: rd.ink, paddingVertical: 0 },
  none: { fontFamily: rf.regular, fontSize: 14, color: rd.muted, textAlign: "center", marginTop: 20 },
  section: { gap: 6 },
  h2: { marginHorizontal: 6, fontFamily: rf.bold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase", color: rd.muted },
  card: {},
});
