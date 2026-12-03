import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { followButtonStatus, useFollow, useProfileConnections, useRemoveFollower, useUnfollow } from "../../api/profile";
import type { ProfileConnectionUser } from "../../api/types";
import { useSession } from "../../auth/session";
import { rd, rf } from "../../theme/redesign";
import { showDialog } from "../dialog";
import { Tappable } from "../Tappable";
import { Ticket } from "../paper-kit";
import { tierLabel } from "./profile-data";
import { RdFace, RdPremiumTag } from "./RdProfile";
import { OnlineDot } from "../OnlineDot";

export type ConnectionKind = "followers" | "following";

/** How many people the inline list shows before "See all". */
const INLINE_MAX = 6;

/**
 * Followers and following, opened right under a profile's counts instead of
 * on a new screen (john, 30 Nov). Tap a count to open it, tap it again to
 * close; the other count switches the list. "See all" opens the full screen
 * with its search.
 *
 * Returns the two count handlers for RdProfileHeader's stats line and a
 * function that draws the panel under it.
 */
export function useInlineConnections() {
  const [open, setOpen] = useState<ConnectionKind | null>(null);
  const toggle = (k: ConnectionKind) => setOpen((cur) => (cur === k ? null : k));
  return {
    /** Which list is open, for a caller that styles its own buttons. */
    open,
    onFollowers: () => toggle("followers"),
    onFollowing: () => toggle("following"),
    /** The panel for this profile, or null while closed. */
    panel: (userId: string | undefined, counts: { followers: number; following: number }) =>
      open && userId ? <ConnectionsInline userId={userId} kind={open} counts={counts} onKind={setOpen} /> : null,
  };
}

function ConnectionsInline({
  userId,
  kind,
  counts,
  onKind,
}: {
  userId: string;
  kind: ConnectionKind;
  counts: { followers: number; following: number };
  onKind: (k: ConnectionKind) => void;
}) {
  const router = useRouter();
  const { session } = useSession();
  const viewerId = session?.user.id;
  const query = useProfileConnections(userId, kind);
  const ownFollowers = viewerId === userId && kind === "followers";
  const total = kind === "followers" ? counts.followers : counts.following;
  const shown = query.users.slice(0, INLINE_MAX);

  let body: ReactNode;
  if (query.isPending) body = <ActivityIndicator color={rd.green} style={{ marginVertical: 18 }} />;
  else if (query.isError) body = <Text style={s.none}>Could not load this list.</Text>;
  else if (shown.length === 0) body = <Text style={s.none}>{kind === "following" ? "Not following anyone yet." : "No followers yet."}</Text>;
  else
    body = shown.map((u, i) => (
      <ConnectionRow
        key={u.id}
        user={u}
        last={i === shown.length - 1}
        viewerId={viewerId}
        ownFollowers={ownFollowers}
        onPress={() => router.push({ pathname: "/user", params: { id: u.id } })}
      />
    ));

  return (
    <View style={s.panel}>
      <View style={s.tabs}>
        {(["followers", "following"] as const).map((k) => {
          const on = k === kind;
          const n = k === "followers" ? counts.followers : counts.following;
          return (
            <Pressable key={k} onPress={() => onKind(k)} style={[s.tab, on && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[s.tabText, on && s.tabTextOn]}>{`${n} ${k === "followers" ? "Followers" : "Following"}`}</Text>
            </Pressable>
          );
        })}
      </View>
      {body}
      {total > shown.length && shown.length > 0 ? (
        <Tappable onPress={() => router.push({ pathname: "/connections", params: { userId, kind } })} accessibilityRole="button" style={s.seeAll}>
          <Text style={s.seeAllText}>{`See all ${total}`}</Text>
        </Tappable>
      ) : null}
    </View>
  );
}

export function ConnectionRow({ user, last, viewerId, ownFollowers, onPress }: { user: ProfileConnectionUser; last: boolean; viewerId?: string; ownFollowers: boolean; onPress: () => void }) {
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
        <View>
          <RdFace uri={user.avatar} name={user.name} size={46} fontSize={17} />
          <OnlineDot lastSeenAt={user.lastSeenAt} size={13} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={s.nameLine}>
            <Text style={s.name} numberOfLines={1}>{user.name}</Text>
            {user.premium ? <RdPremiumTag small /> : null}
          </View>
          {sub ? <Text style={s.sub} numberOfLines={1}>{sub}</Text> : null}
        </View>
      </Pressable>
      {self ? null : (
        <Ticket
          label={label}
          tone={filled ? "yellow" : "white"}
          onPress={onButton}
          busy={busy}
          disabled={state === "Requested"}
          height={34}
          cutFrom={rd.white}
          accessibilityLabel={`${label}, ${user.name}`}
          style={{ paddingHorizontal: 20 }}
          textStyle={{ fontSize: 13 }}
        />
      )}
    </View>
  );
}


const s = StyleSheet.create({
  panel: { marginHorizontal: 16, marginTop: 10, borderWidth: 1, borderColor: rd.line, borderRadius: 14, overflow: "hidden", backgroundColor: rd.white },
  tabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: rd.line },
  tab: { flex: 1, alignItems: "center", paddingVertical: 10, borderBottomWidth: 3, borderBottomColor: "transparent" },
  tabOn: { borderBottomColor: rd.green },
  tabText: { fontFamily: rf.semi, fontSize: 14, color: rd.muted },
  tabTextOn: { fontFamily: rf.bold, color: rd.green },
  none: { fontFamily: rf.regular, fontSize: 14, color: rd.muted, textAlign: "center", paddingVertical: 16 },
  seeAll: { alignItems: "center", paddingVertical: 12, borderTopWidth: 1, borderTopColor: rd.lineSoft },
  seeAllText: { fontFamily: rf.bold, fontSize: 14, color: rd.green },
  // Plain rows, no lines (followers page design 2/3, 30 Nov 2026).
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, paddingHorizontal: 2 },
  rowLine: {},
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, fontFamily: rf.semi, fontSize: 15, color: rd.ink },
  sub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  btn: { borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
  btnGreen: { backgroundColor: rd.yellow },
  btnGrey: { backgroundColor: rd.white, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#e0d3b8", paddingVertical: 5.5 },
  btnText: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
});
