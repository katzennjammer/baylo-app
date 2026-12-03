import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useItem } from "../src/api/item";
import { useListingOffers } from "../src/api/trades";
import { useAddComment, useComments, useLike } from "../src/api/social";
import type { Item, ItemComment } from "../src/api/types";
import { useSession } from "../src/auth/session";
import { useKeyboardState } from "../src/components/auth-sheet";
import { FeedCard } from "../src/components/home/FeedCard";
import { ShareListingSheet } from "../src/components/messages/ShareListingSheet";
import { EditListingSheet } from "../src/components/home/EditListingSheet";
import { ListingMenu } from "../src/components/home/ListingMenu";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { RdFace } from "../src/components/profile/RdProfile";
import { RdScreenHead } from "../src/components/trades/RdScreenHead";
import { Tappable } from "../src/components/Tappable";
import { Ticket } from "../src/components/paper-kit";
import { Ionicons } from "@expo/vector-icons";
import { NotebookComments } from "../src/components/home/CommentsSheet";
import { goBack } from "../src/lib/go-back";
import { rd, rf } from "../src/theme/redesign";
import { NOTE, PAPER } from "../src/components/paper-kit";

/** "3d", "5h", "12m", "now": Facebook's short post time. */
function shortTime(iso: string): string {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 60_000) return "now";
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return `${Math.floor(d / 7)}w`;
}

/**
 * ONE LISTING AS A POST (boards 7d and 8c, phase 5).
 *
 * Opened from a listing on a profile. The post itself (who, what they wrote,
 * the photo, the Marketplace-style strip with the offer button, likes and
 * comments), then the comments under it.
 *
 * On someone else's post the bottom is "Write a comment…". On yours it is
 * "See N offers", "Edit" and "···"; tapping Reply on a comment opens the
 * comment box in their place.
 */
export default function PostViewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { session } = useSession();
  const { data, isPending, isError, refetch } = useItem(id);
  const comments = useComments(id ?? null, true);
  const add = useAddComment(id ?? null);
  const like = useLike();
  const own = data?.viewer.isOwner === true;
  const offers = useListingOffers(own ? id : undefined);
  const { keyboardUp, imeHeight } = useKeyboardState();
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ItemComment | null>(null);
  const [writing, setWriting] = useState(false);
  const [menuItem, setMenuItem] = useState<Item | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [sharing, setSharing] = useState(false);

  if (isPending) {
    return <View style={s.screen}><RdScreenHead title="Post" onBack={() => goBack(router)} /><ActivityIndicator color={rd.green} style={{ marginTop: 40 }} /></View>;
  }
  if (isError || !data) {
    return (
      <View style={s.screen}>
        <RdScreenHead title="Post" onBack={() => goBack(router)} />
        <MascotEmptyState pose="worry" size={90} title="Couldn't load this post" message="It may have been removed, or the connection dropped." action={{ label: "Try again", onPress: () => void refetch() }} />
      </View>
    );
  }

  const item = data.item;
  const owner = item.owner;
  const ownerName = owner.org?.name ?? owner.name;
  const first = ownerName.split(/\s+/)[0] ?? ownerName;
  const offerCount = own ? (offers.data ?? []).filter((o) => o.status === "PENDING").length : 0;
  const openItem = () => router.push({ pathname: "/item", params: { id: item.id } });
  const seeOffers = () => router.push(`/listing-offers?id=${encodeURIComponent(item.id)}`);
  const showComposer = !own || writing || !!replyTo;

  const send = () => {
    const content = draft.trim();
    if (!content || add.isPending) return;
    add.mutate({ content, parentId: replyTo?.id }, {
      onSuccess: () => {
        setDraft("");
        setReplyTo(null);
        setWriting(false);
      },
    });
  };

  return (
    <View style={s.screen}>
      <RdScreenHead title={own ? "Your post" : `${first}'s post`} onBack={() => goBack(router)} />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 12 }}>
        {/* The same post card as the Home feed (phone test, 30 Nov). */}
        <FeedCard
          item={item}
          viewerId={session?.user.id ?? null}
          onOpen={openItem}
          onOffer={openItem}
          onLike={(it, next) => like.mutate({ itemId: it.id, next })}
          onComment={() => setWriting(true)}
          onShare={() => setSharing(true)}
          onMenu={() => setMenuItem(item)}
          onOwnerPress={() => router.push({ pathname: "/user", params: { id: owner.id } })}
        />
        <View style={s.rule} />

        <View style={{ paddingTop: 8 }}>
          {/* The notebook page, the same as the comments sheet (john, 3 Dec 2026). */}
          {!comments.isPending ? (
            <NotebookComments
              comments={comments.comments}
              ownerId={owner.id}
              ownerFirst={first}
              onReply={(c, name, isReply) => {
                setReplyTo(c);
                setDraft(isReply ? `@${name} ` : "");
              }}
              onAuthor={(uid) => router.push({ pathname: "/user", params: { id: uid } })}
            />
          ) : null}
          {comments.isPending ? <ActivityIndicator color={rd.green} style={{ marginTop: 12 }} /> : null}
          {comments.hasNextPage ? (
            <Ticket label="View more comments" tone="white" onPress={() => void comments.fetchNextPage()} height={40} style={{ alignSelf: "center", marginTop: 12, paddingHorizontal: 26 }} textStyle={{ fontSize: 14 }} />
          ) : null}
        </View>
      </ScrollView>

      {showComposer ? (
        <View style={[s.composerWrap, { paddingBottom: keyboardUp ? Math.max(imeHeight, 8) : Math.max(insets.bottom, 14) }]}>
          {replyTo ? (
            <View style={s.replyBar}>
              <Text style={s.replyText} numberOfLines={1}>{`Replying to ${replyTo.user.name}`}</Text>
              <Tappable onPress={() => { setReplyTo(null); setWriting(false); }} accessibilityRole="button" hitSlop={8}>
                <Text style={s.replyCancel}>Cancel</Text>
              </Tappable>
            </View>
          ) : null}
          <View style={s.composer}>
            <RdFace uri={session?.user.image ?? null} name={session?.user.name ?? "You"} size={32} bg="#cfe3c8" ink={rd.green} fontSize={14} />
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={replyTo ? `Reply to ${replyTo.user.name}` : "Write a question…"}
              placeholderTextColor={rd.muted}
              style={s.input}
              multiline
              autoFocus={writing || !!replyTo}
              accessibilityLabel="Write a comment"
            />
            {draft.trim() ? (
              <Tappable onPress={send} disabled={add.isPending} accessibilityRole="button" accessibilityLabel="Post comment" style={s.send}>
                {add.isPending ? <ActivityIndicator color={rd.white} size="small" /> : <Ionicons name="paper-plane-outline" size={18} color={rd.white} />}
              </Tappable>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={[s.ownBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Ticket label={offerCount > 0 ? `See ${offerCount} ${offerCount === 1 ? "offer" : "offers"}` : "See offers"} onPress={seeOffers} height={48} style={{ flex: 1 }} textStyle={{ fontSize: 15.5 }} />
          <Ticket label="Edit" tone="white" onPress={() => setEditing(item)} height={48} style={{ paddingHorizontal: 26 }} textStyle={{ fontSize: 15 }} />
          <Tappable onPress={() => setMenuItem(item)} accessibilityRole="button" accessibilityLabel="More" style={[s.ownButton, s.ownMore]}>
            <Text style={[s.ownText, { fontFamily: rf.display }]}>···</Text>
          </Tappable>
        </View>
      )}

      <ListingMenu
        item={menuItem}
        viewerId={session?.user.id ?? null}
        onClose={() => setMenuItem(null)}
        onEdit={(it) => { setMenuItem(null); setEditing(it); }}
        onEditHubs={(it) => { setMenuItem(null); router.push({ pathname: "/edit-hubs", params: { itemId: it.id } }); }}
      />
      {sharing ? <ShareListingSheet item={item} onClose={() => setSharing(false)} /> : null}
      <EditListingSheet
        item={editing}
        onClose={() => setEditing(null)}
        onEditHubs={(it) => { setEditing(null); router.push({ pathname: "/edit-hubs", params: { itemId: it.id } }); }}
      />
    </View>
  );
}

function CommentRow({ comment, onReply, onUser }: { comment: ItemComment; onReply: () => void; onUser: () => void }) {
  return (
    <View style={s.comment}>
      <Tappable onPress={onUser} accessibilityRole="button" accessibilityLabel={comment.user.name}>
        <RdFace uri={comment.user.avatar} name={comment.user.name} size={32} fontSize={13} />
      </Tappable>
      <View style={{ flexShrink: 1 }}>
        <View style={s.bubble}>
          <Text style={s.bubbleText}>
            <Text style={{ fontFamily: rf.bold }}>{comment.user.name}</Text>
            {"\n"}
            {comment.content}
          </Text>
        </View>
        <View style={s.commentMeta}>
          <Text style={s.commentMetaText}>{shortTime(comment.createdAt)}</Text>
          <Text style={s.commentMetaText}>·</Text>
          <Tappable onPress={onReply} accessibilityRole="button" hitSlop={6}>
            <Text style={s.commentMetaText}>Reply</Text>
          </Tappable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  rule: { height: 1, backgroundColor: rd.lineSoft },
  screen: { flex: 1, backgroundColor: PAPER },
  postHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 10, paddingHorizontal: 14, paddingBottom: 4 },
  postWho: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  postName: { flexShrink: 1, fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  postSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  postMore: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  postDots: { fontFamily: rf.display, fontSize: 20, color: rd.muted },
  postText: { paddingHorizontal: 14, paddingBottom: 8, fontFamily: rf.regular, fontSize: 15, lineHeight: 21, color: rd.ink },
  photo: { width: "100%", height: 230 },
  strip: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: "#f6f7f4" },
  stripTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  stripSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  stripButton: { backgroundColor: rd.green, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 12 },
  stripButtonText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.white },
  counts: { flexDirection: "row", justifyContent: "space-between", paddingTop: 6, paddingHorizontal: 14, paddingBottom: 4 },
  countText: { fontFamily: rf.regular, fontSize: 13, color: rd.muted },
  actions: { flexDirection: "row", marginHorizontal: 8, borderTopWidth: 1, borderTopColor: rd.line },
  action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 7 },
  actionText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink2 },
  comment: { flexDirection: "row", gap: 8, paddingVertical: 6, paddingHorizontal: 14 },
  bubble: { backgroundColor: "#eef1ec", borderRadius: 14, paddingVertical: 7, paddingHorizontal: 11 },
  bubbleText: { fontFamily: rf.regular, fontSize: 14, lineHeight: 19, color: rd.ink },
  commentMeta: { flexDirection: "row", gap: 4, paddingVertical: 3, paddingHorizontal: 11 },
  commentMetaText: { fontFamily: rf.semi, fontSize: 12, color: rd.muted },
  moreComments: { paddingVertical: 8, paddingHorizontal: 14 },
  moreCommentsText: { fontFamily: rf.semi, fontSize: 13.5, color: rd.muted },
  composerWrap: { borderTopWidth: 1, borderTopColor: rd.line, backgroundColor: PAPER },
  replyBar: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, marginHorizontal: 12, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: NOTE, transform: [{ rotate: "-0.5deg" }] },
  replyText: { flex: 1, fontFamily: rf.semi, fontSize: 12.5, color: rd.ink2 },
  replyCancel: { fontFamily: rf.semi, fontSize: 12.5, color: rd.muted },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 8, paddingHorizontal: 12 },
  input: { flex: 1, maxHeight: 110, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 14, fontFamily: rf.regular, fontSize: 14.5, color: rd.ink, borderWidth: 2, borderStyle: "dashed", borderColor: "#e0d3b8", backgroundColor: "#fffdf6" },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: rd.green, alignItems: "center", justifyContent: "center" },
  sendText: { fontFamily: rf.bold, fontSize: 14, color: rd.white },
  ownBar: { flexDirection: "row", gap: 8, paddingTop: 10, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: rd.line, backgroundColor: rd.white },
  ownButton: { flex: 1, backgroundColor: rd.control, borderRadius: 10, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  ownPrimary: { backgroundColor: rd.yellow },
  ownMore: { flex: 0, paddingHorizontal: 14 },
  ownText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
});
