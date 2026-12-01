import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import { useAnswerFollowRequest, useFollowRequests, type FollowRequest } from "../../src/api/follow-requests";
import { useMarkNotificationsRead, useNewFollowers } from "../../src/api/notifications";
import { useSession } from "../../src/auth/session";
import { ConnectionsView, type ConnectionKind } from "../../src/components/profile/ConnectionsView";
import { showDialog } from "../../src/components/dialog";
import { sizedImage } from "../../src/media/image-url";
import { color, font } from "../../src/theme/tokens";
import { useDockScroll, useDockSpace } from "../../src/lib/dock";

/**
 * THE PEOPLE TAB (redesign phase 1, 29 Nov 2026; design Y2, john, 30 Nov
 * 2026): your followers and who you follow, with the same switch, search and
 * rows as anyone's followers page.
 *
 * Following someone is immediate (POST /api/follows writes ACCEPTED), so
 * there is no "No follow requests" box any more. Only an older request still
 * waiting from before that change shows above the list, with Confirm and
 * Delete, through the GET /api/follows and PATCH /api/follows/[id] the server
 * already has.
 */
export default function PeopleScreen() {
  const router = useRouter();
  const { session } = useSession();
  const requests = useFollowRequests();
  const answer = useAnswerFollowRequest();
  const me = session?.user.id;
  const [kind, setKind] = useState<ConnectionKind>("followers");
  const dockSpace = useDockSpace();
  const onDockScroll = useDockScroll();

  // Opening People is "I've seen my new followers": the dock's red dot and
  // the People row's count clear.
  const newFollowers = useNewFollowers();
  const markRead = useMarkNotificationsRead();
  const unreadKey = newFollowers.ids.join(",");
  useFocusEffect(
    useCallback(() => {
      if (unreadKey && !markRead.isPending) markRead.mutate(unreadKey.split(","));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [unreadKey]),
  );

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

  const list = requests.data ?? [];
  const waiting =
    list.length > 0 ? (
      <View style={s.requests}>
        {list.map((item) => {
          const name = item.follower.name ?? "Someone";
          const busy = answer.isPending && answer.variables?.id === item.id;
          return (
            <View key={item.id} style={s.row}>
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
                <Text style={s.name} numberOfLines={1}>{name}</Text>
                <Text style={s.meta} numberOfLines={1}>Wants to follow you</Text>
                <View style={s.actions}>
                  <Pressable disabled={busy} onPress={() => respond(item, "accept")} style={[s.btn, s.confirm, busy && s.dim]} accessibilityRole="button" accessibilityLabel={`Confirm ${name}`}>
                    <Text style={[s.btnText, { color: "#fff" }]}>Confirm</Text>
                  </Pressable>
                  <Pressable disabled={busy} onPress={() => respond(item, "decline")} style={[s.btn, s.delete, busy && s.dim]} accessibilityRole="button" accessibilityLabel={`Delete request from ${name}`}>
                    <Text style={s.btnText}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}
      </View>
    ) : null;

  return (
    <View style={s.screen}>
      <ConnectionsView userId={me} kind={kind} onKind={setKind} bottomPad={dockSpace} onScroll={onDockScroll} top={<View style={{ paddingTop: 10 }}>{waiting}</View>} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#ffffff" },
  requests: { paddingBottom: 6 },
  row: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  fallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#cfe3c8" },
  initial: { fontFamily: font.sansBold, fontSize: 22, color: color.forest },
  body: { flex: 1, minWidth: 0 },
  name: { fontFamily: font.sansSemi, fontSize: 16, color: color.ink },
  meta: { fontFamily: font.sans, fontSize: 13, color: color.inkMuted, marginTop: 1 },
  actions: { flexDirection: "row", gap: 8, marginTop: 8 },
  btn: { flex: 1, height: 34, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  confirm: { backgroundColor: color.green },
  delete: { backgroundColor: "#e9eee6" },
  btnText: { fontFamily: font.sansSemi, fontSize: 14, color: color.ink },
  dim: { opacity: 0.55 },
});
