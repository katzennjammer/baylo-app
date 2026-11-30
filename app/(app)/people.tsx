import { useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";

import { useAnswerFollowRequest, useFollowRequests, type FollowRequest } from "../../src/api/follow-requests";
import { useSession } from "../../src/auth/session";
import { useProfileMe } from "../../src/api/profile";
import { useInlineConnections } from "../../src/components/profile/ConnectionsInline";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { showDialog } from "../../src/components/dialog";
import { sizedImage } from "../../src/media/image-url";
import { color, font } from "../../src/theme/tokens";
import { useDockScroll, useDockSpace } from "../../src/lib/dock";

/**
 * THE PEOPLE TAB (redesign phase 1, 29 Nov 2026): follow requests waiting for
 * you, with Confirm and Delete, and the way into your Followers / Following.
 * Reads GET /api/follows and answers through PATCH /api/follows/[id]; both
 * already exist on the server, so this needs no server change.
 */
export default function PeopleScreen() {
  const router = useRouter();
  const { session } = useSession();
  const requests = useFollowRequests();
  const answer = useAnswerFollowRequest();
  const me = session?.user.id;

  const respond = (r: FollowRequest, action: "accept" | "decline") =>
    answer.mutate(
      { id: r.id, action },
      {
        onError: (e) =>
          showDialog("That didn't go through", e instanceof Error ? e.message : "Try again.", [{ text: "Got it" }], {
            pose: "worry",
          }),
      },
    );

  // Followers / Following open RIGHT HERE, under the chips (john, 30 Nov:
  // "it opens to another page"). The same inline panel as the profile; its
  // "See all" still leads to the full list with search.
  const conn = useInlineConnections();
  const profile = useProfileMe();
  const counts = {
    followers: profile.data?.counts.followers ?? 0,
    following: profile.data?.counts.following ?? 0,
  };

  const list = requests.data ?? [];
  const dockSpace = useDockSpace();
  const onDockScroll = useDockScroll();

  return (
    <View style={s.screen}>
      <FlatList
        data={list}
        onScroll={onDockScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: dockSpace }}
        keyExtractor={(r) => r.id}
        refreshControl={
          <RefreshControl refreshing={requests.isRefetching} onRefresh={() => void requests.refetch()} tintColor={color.green} />
        }
        ListHeaderComponent={
          <View>
            <View style={s.links}>
              <Pressable style={[s.linkChip, conn.open === "followers" && s.linkChipOn]} onPress={conn.onFollowers} accessibilityRole="button" accessibilityState={{ expanded: conn.open === "followers" }}>
                <Text style={[s.linkText, conn.open === "followers" && s.linkTextOn]}>
                  {profile.data ? `${counts.followers} ${counts.followers === 1 ? "follower" : "followers"}` : "Your followers"}
                </Text>
              </Pressable>
              <Pressable style={[s.linkChip, conn.open === "following" && s.linkChipOn]} onPress={conn.onFollowing} accessibilityRole="button" accessibilityState={{ expanded: conn.open === "following" }}>
                <Text style={[s.linkText, conn.open === "following" && s.linkTextOn]}>
                  {profile.data ? `${counts.following} following` : "Following"}
                </Text>
              </Pressable>
            </View>
            {conn.panel(me, counts)}
            <View style={s.titleRow}>
              <Text style={s.title}>Follow requests</Text>
              {list.length > 0 ? <Text style={s.count}>{list.length}</Text> : null}
            </View>
          </View>
        }
        ListEmptyComponent={
          requests.isPending ? (
            <ActivityIndicator color={color.green} style={{ marginTop: 32 }} />
          ) : requests.isError ? (
            <MascotEmptyState
              pose="worry"
              size={100}
              title="Couldn't load requests"
              message="Pull down to try again."
            />
          ) : (
            <MascotEmptyState
              pose="search"
              size={100}
              title="No requests right now"
              message="When someone asks to follow you, they show up here."
            />
          )
        }
        renderItem={({ item }) => {
          const name = item.follower.name ?? "Someone";
          const busy = answer.isPending && answer.variables?.id === item.id;
          return (
            <View style={s.row}>
              <Pressable onPress={() => router.push({ pathname: "/user", params: { id: item.follower.id } })}>
                {item.follower.avatar ? (
                  <Image source={{ uri: sizedImage(item.follower.avatar, "thumb") }} style={s.avatar} />
                ) : (
                  <View style={[s.avatar, s.fallback]}>
                    <Text style={s.initial}>{name.trim().charAt(0).toUpperCase() || "?"}</Text>
                  </View>
                )}
              </Pressable>
              <View style={s.body}>
                <Text style={s.name} numberOfLines={1}>
                  {name}
                </Text>
                {item.follower.location ? (
                  <Text style={s.meta} numberOfLines={1}>
                    {item.follower.location}
                  </Text>
                ) : null}
                <View style={s.actions}>
                  <Pressable
                    disabled={busy}
                    onPress={() => respond(item, "accept")}
                    style={[s.btn, s.confirm, busy && s.dim]}
                    accessibilityRole="button"
                    accessibilityLabel={`Confirm ${name}`}
                  >
                    <Text style={[s.btnText, { color: "#fff" }]}>Confirm</Text>
                  </Pressable>
                  <Pressable
                    disabled={busy}
                    onPress={() => respond(item, "decline")}
                    style={[s.btn, s.delete, busy && s.dim]}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete request from ${name}`}
                  >
                    <Text style={s.btnText}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  links: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  linkChip: { backgroundColor: "#eef0eb", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  linkText: { fontFamily: font.sansSemi, fontSize: 14, color: color.ink },
  linkChipOn: { backgroundColor: "#0f6a24" },
  linkTextOn: { color: "#ffffff" },
  titleRow: { flexDirection: "row", alignItems: "baseline", gap: 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  title: { fontFamily: font.displaySemi, fontSize: 20, color: color.ink },
  count: { fontFamily: font.sansBold, fontSize: 16, color: "#d93025" },
  row: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  avatar: { width: 64, height: 64, borderRadius: 32 },
  fallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#cfe3c8" },
  initial: { fontFamily: font.sansBold, fontSize: 22, color: color.forest },
  body: { flex: 1, minWidth: 0 },
  name: { fontFamily: font.sansSemi, fontSize: 16, color: color.ink },
  meta: { fontFamily: font.sans, fontSize: 13, color: color.inkMuted, marginTop: 1 },
  actions: { flexDirection: "row", gap: 8, marginTop: 8 },
  btn: { flex: 1, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  confirm: { backgroundColor: color.green },
  delete: { backgroundColor: "#e9eee6" },
  btnText: { fontFamily: font.sansSemi, fontSize: 14, color: color.ink },
  dim: { opacity: 0.55 },
});
