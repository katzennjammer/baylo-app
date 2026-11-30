import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { followButtonStatus, useFollow, useProfileConnections, usePublicProfile, useRemoveFollower, useUnfollow } from "../../src/api/profile";
import type { ProfileConnectionUser } from "../../src/api/types";
import { useSession } from "../../src/auth/session";
import { showDialog } from "../../src/components/dialog";
import { G } from "../../src/components/market/glyphs";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { RdPremiumTag, RdFace } from "../../src/components/profile/RdProfile";
import { tierLabel } from "../../src/components/profile/profile-data";
import { RdScreenHead } from "../../src/components/trades/RdScreenHead";
import { Tappable } from "../../src/components/Tappable";
import { goBack } from "../../src/lib/go-back";
import { rd, rf } from "../../src/theme/redesign";
import { Circle, Path } from "react-native-svg";

type ConnectionKind = "followers" | "following";

/**
 * Board A8, Followers and following: the person's name on top, the two lists
 * as tabs with their counts, a search, then the rows in a card.
 *
 * On your own followers the list splits in two: the people you have not
 * followed back yet (with Follow back) and the ones you have. The board
 * splits by "New" and "Earlier", but the list carries no follow dates.
 */
export default function ConnectionsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const { userId, kind: rawKind } = useLocalSearchParams<{ userId?: string; kind?: string }>();
  const kind: ConnectionKind = rawKind === "following" ? "following" : "followers";
  const query = useProfileConnections(userId, kind);
  const profile = usePublicProfile(userId);
  const [search, setSearch] = useState("");
  const viewerId = session?.user.id;
  const own = !!viewerId && userId === viewerId;
  const ownFollowers = own && kind === "followers";
  const counts = profile.data?.counts;
  const title = profile.data?.user.name ?? (kind === "following" ? "Following" : "Followers");
  const switchTo = (next: ConnectionKind) => { if (next !== kind) { setSearch(""); router.setParams({ kind: next }); } };

  const users = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? query.users.filter((u) => u.name.toLowerCase().includes(q)) : query.users;
  }, [query.users, search]);
  const sections = useMemo(() => {
    if (!ownFollowers) return [{ key: "all", title: null as string | null, users }];
    const back = users.filter((u) => u.follow.status === "NONE");
    const rest = users.filter((u) => u.follow.status !== "NONE");
    return [
      { key: "back", title: back.length ? `Follow back · ${back.length}` : null, users: back },
      { key: "rest", title: back.length && rest.length ? "Earlier" : null, users: rest },
    ].filter((sec) => sec.users.length > 0);
  }, [ownFollowers, users]);

  const tabLabel = (k: ConnectionKind) => {
    const n = k === "followers" ? counts?.followers : counts?.following;
    const word = k === "followers" ? "Followers" : "Following";
    return n === undefined ? word : `${n} ${word}`;
  };

  return (
    <View style={s.screen}>
      <RdScreenHead title={title} onBack={() => goBack(router)} />
      <View style={s.tabs}>
        {(["followers", "following"] as const).map((k) => {
          const on = kind === k;
          return (
            <Pressable key={k} onPress={() => switchTo(k)} style={[s.tab, on && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[s.tabText, on && s.tabTextOn]}>{tabLabel(k)}</Text>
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
          contentContainerStyle={[s.body, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={rd.green} />}
          onScroll={({ nativeEvent: e }) => {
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

function ConnectionRow({ user, last, viewerId, ownFollowers, onPress }: { user: ProfileConnectionUser; last: boolean; viewerId?: string; ownFollowers: boolean; onPress: () => void }) {
  const follow = useFollow();
  const unfollow = useUnfollow();
  const remove = useRemoveFollower(viewerId);
  const state = followButtonStatus(user.follow.status);
  const busy = follow.isPending || unfollow.isPending || remove.isPending;
  const self = viewerId === user.id;
  const filled = state === "Follow";
  const label = state === "Follow" ? (user.followsYou ? "Follow back" : "Follow") : state;

  const onButton = () => {
    if (busy) return;
    if (state === "Follow") { follow.mutate({ userId: user.id }); return; }
    if (state === "Requested") return;
    // On your own followers, "Following" also offers to remove them.
    showDialog(user.name, ownFollowers ? "You follow each other." : "You follow this trader.", [
      { text: "Cancel", style: "cancel" },
      ...(ownFollowers ? [{ text: "Remove follower", style: "destructive" as const, onPress: () => remove.mutate({ userId: user.id }) }] : []),
      { text: "Unfollow", style: "destructive", onPress: () => unfollow.mutate({ userId: user.id }) },
    ]);
  };
  const onLongPress = () => {
    if (!ownFollowers || self) return;
    showDialog("Remove follower?", `${user.name} will stop following you. They won't be told, and they can follow you again.`, [
      { text: "Keep", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate({ userId: user.id }) },
    ]);
  };
  const sub = [tierLabel(user.trustTier), !ownFollowers && user.followsYou ? "Follows you" : null].filter(Boolean).join(" · ");

  return (
    <View style={[s.row, !last && s.rowLine]}>
      <Pressable onPress={onPress} onLongPress={onLongPress} style={s.identity} accessibilityRole="button" accessibilityLabel={`View ${user.name}'s profile`}>
        <RdFace uri={user.avatar} name={user.name} size={40} fontSize={15} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={s.nameLine}>
            <Text style={s.name} numberOfLines={1}>{user.name}</Text>
            {user.premium ? <RdPremiumTag small /> : null}
          </View>
          {sub ? <Text style={s.sub} numberOfLines={1}>{sub}</Text> : null}
        </View>
      </Pressable>
      {self ? null : (
        <Tappable onPress={onButton} disabled={busy || state === "Requested"} accessibilityRole="button" accessibilityLabel={`${label}, ${user.name}`} style={[s.btn, filled ? s.btnGreen : s.btnGrey, busy && { opacity: 0.55 }]}>
          <Text style={[s.btnText, filled && { color: rd.white }]}>{busy ? "…" : label}</Text>
        </Tappable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: rd.lineSoft },
  tabs: { flexDirection: "row", backgroundColor: rd.white, borderBottomWidth: 1, borderBottomColor: rd.line },
  tab: { flex: 1, alignItems: "center", paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: "transparent" },
  tabOn: { borderBottomColor: rd.green },
  tabText: { fontFamily: rf.semi, fontSize: 15, color: rd.muted },
  tabTextOn: { fontFamily: rf.bold, color: rd.green },
  body: { paddingHorizontal: 12, paddingTop: 12, gap: 14 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: rd.white, borderRadius: 999, paddingHorizontal: 14, height: 42 },
  searchInput: { flex: 1, fontFamily: rf.regular, fontSize: 14.5, color: rd.ink, paddingVertical: 0 },
  none: { fontFamily: rf.regular, fontSize: 14, color: rd.muted, textAlign: "center", marginTop: 20 },
  section: { gap: 6 },
  h2: { marginHorizontal: 6, fontFamily: rf.bold, fontSize: 13, letterSpacing: 0.5, textTransform: "uppercase", color: rd.muted },
  card: { backgroundColor: rd.white, borderRadius: 14, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: rd.lineSoft },
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  btn: { borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  btnGreen: { backgroundColor: rd.green },
  btnGrey: { backgroundColor: rd.control },
  btnText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
});
