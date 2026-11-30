import { useState } from "react";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getApiBase } from "../src/api/config";
import { useItem } from "../src/api/item";
import { useListingOffers } from "../src/api/trades";
import { useAddComment, useComments, useLike } from "../src/api/social";
import type { Item, ItemComment } from "../src/api/types";
import { useSession } from "../src/auth/session";
import { useKeyboardState } from "../src/components/auth-sheet";
import { EditListingSheet } from "../src/components/home/EditListingSheet";
import { ListingMenu } from "../src/components/home/ListingMenu";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { RdComment, RdForward, RdHeart } from "../src/components/profile/glyphs";
import { RdFace, RdPremiumTag } from "../src/components/profile/RdProfile";
import { RdScreenHead } from "../src/components/trades/RdScreenHead";
import { Tappable } from "../src/components/Tappable";
import { bracketOf } from "../src/lib/brackets";
import { goBack } from "../src/lib/go-back";
import { sizedImage } from "../src/media/image-url";
import { rd, rf } from "../src/theme/redesign";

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
  const hubs = item.safeZones?.length ?? 0;
  const bracket = item.valueLeaves === null ? item.categoryLabel : `Bracket ${bracketOf(item.valueLeaves)}`;
  const strip = [bracket, hubs > 0 ? `${hubs} Safe ${hubs === 1 ? "Hub" : "Hubs"}` : null].filter(Boolean).join(" · ");
  const openItem = () => router.push({ pathname: "/item", params: { id: item.id } });
  const seeOffers = () => router.push(`/listing-offers?id=${encodeURIComponent(item.id)}`);
  const share = () => void Share.share({ message: `${item.title} on Baylo\n${getApiBase().replace(/\/+$/, "")}/item/${encodeURIComponent(item.id)}`, title: "Share listing" });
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

  const strippedLabel = own
    ? { label: offerCount > 0 ? `${offerCount} ${offerCount === 1 ? "offer" : "offers"}` : "Offers", onPress: seeOffers }
    : data.viewer.canOffer
      ? { label: "Send offer", onPress: () => router.push({ pathname: "/offer", params: { itemId: item.id, title: item.title } }) }
      : { label: "View", onPress: openItem };

  return (
    <View style={s.screen}>
      <RdScreenHead title={own ? "Your post" : `${first}'s post`} onBack={() => goBack(router)} />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 12 }}>
        <View>
          <View style={s.postHead}>
            <Tappable onPress={() => router.push({ pathname: "/user", params: { id: owner.id } })} accessibilityRole="button" style={s.postWho}>
              <RdFace uri={owner.org?.logoUrl ?? owner.avatar} name={ownerName} size={40} fontSize={16} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={s.nameRow}>
                  <Text style={s.postName} numberOfLines={1}>{ownerName}</Text>
                  {owner.premium ? <RdPremiumTag small /> : null}
                </View>
                <Text style={s.postSub} numberOfLines={1}>{[shortTime(item.createdAt), owner.location].filter(Boolean).join(" · ")}</Text>
              </View>
            </Tappable>
            <Tappable onPress={() => setMenuItem(item)} accessibilityRole="button" accessibilityLabel="More options" style={s.postMore}>
              <Text style={s.postDots}>···</Text>
            </Tappable>
          </View>
          {item.description?.trim() ? <Text style={s.postText}>{item.description.trim()}</Text> : null}
          <Tappable onPress={openItem} accessibilityRole="imagebutton" accessibilityLabel={item.title}>
            {item.images[0]
              ? <Image source={{ uri: sizedImage(item.images[0], "full") }} contentFit="cover" style={s.photo} />
              : <View style={[s.photo, { backgroundColor: rd.control }]} />}
          </Tappable>
          <Tappable onPress={own ? seeOffers : openItem} accessibilityRole="button" style={s.strip}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.stripTitle} numberOfLines={1}>{item.title}</Text>
              <Text style={s.stripSub} numberOfLines={1}>{strip}</Text>
            </View>
            <Tappable onPress={strippedLabel.onPress} accessibilityRole="button" style={s.stripButton}>
              <Text style={s.stripButtonText}>{strippedLabel.label}</Text>
            </Tappable>
          </Tappable>
          <View style={s.counts}>
            <Text style={s.countText}>{`♥ ${item.stats.likes}`}</Text>
            <Text style={s.countText}>{`${item.stats.comments} ${item.stats.comments === 1 ? "comment" : "comments"}`}</Text>
          </View>
          <View style={s.actions}>
            <Tappable onPress={() => like.mutate({ itemId: item.id, next: !item.stats.liked })} accessibilityRole="button" accessibilityState={{ selected: item.stats.liked }} style={s.action}>
              <RdHeart size={19} color={item.stats.liked ? rd.red : rd.ink2} filled={item.stats.liked} />
              <Text style={[s.actionText, item.stats.liked && { color: rd.red }]}>Like</Text>
            </Tappable>
            <Tappable onPress={() => setWriting(true)} accessibilityRole="button" style={s.action}>
              <RdComment size={19} color={rd.ink2} />
              <Text style={s.actionText}>Comment</Text>
            </Tappable>
            <Tappable onPress={share} accessibilityRole="button" style={s.action}>
              <RdForward size={19} color={rd.ink2} w={2} />
              <Text style={s.actionText}>Share</Text>
            </Tappable>
          </View>
        </View>

        <View style={{ paddingTop: 8 }}>
          {comments.comments.map((c) => (
            <View key={c.id}>
              <CommentRow comment={c} onReply={() => { setReplyTo(c); setDraft(""); }} onUser={() => router.push({ pathname: "/user", params: { id: c.user.id } })} />
              {(c.replies ?? []).map((r) => (
                <View key={r.id} style={{ paddingLeft: 40 }}>
                  <CommentRow comment={r} onReply={() => { setReplyTo(c); setDraft(""); }} onUser={() => router.push({ pathname: "/user", params: { id: r.user.id } })} />
                </View>
              ))}
            </View>
          ))}
          {comments.isPending ? <ActivityIndicator color={rd.green} style={{ marginTop: 12 }} /> : null}
          {comments.hasNextPage ? (
            <Tappable onPress={() => void comments.fetchNextPage()} accessibilityRole="button" style={s.moreComments}>
              <Text style={s.moreCommentsText}>View more comments</Text>
            </Tappable>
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
              placeholder="Write a comment…"
              placeholderTextColor={rd.muted}
              style={s.input}
              multiline
              autoFocus={writing || !!replyTo}
              accessibilityLabel="Write a comment"
            />
            {draft.trim() ? (
              <Tappable onPress={send} disabled={add.isPending} accessibilityRole="button" style={s.send}>
                {add.isPending ? <ActivityIndicator color={rd.white} size="small" /> : <Text style={s.sendText}>Post</Text>}
              </Tappable>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={[s.ownBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Tappable onPress={seeOffers} accessibilityRole="button" style={[s.ownButton, s.ownPrimary]}>
            <Text style={[s.ownText, { color: rd.white }]}>{offerCount > 0 ? `See ${offerCount} ${offerCount === 1 ? "offer" : "offers"}` : "See offers"}</Text>
          </Tappable>
          <Tappable onPress={() => setEditing(item)} accessibilityRole="button" style={s.ownButton}>
            <Text style={s.ownText}>Edit</Text>
          </Tappable>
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
  screen: { flex: 1, backgroundColor: rd.white },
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
  composerWrap: { borderTopWidth: 1, borderTopColor: rd.line, backgroundColor: rd.white },
  replyBar: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, marginHorizontal: 12, borderLeftWidth: 3, borderLeftColor: rd.green, paddingLeft: 8 },
  replyText: { flex: 1, fontFamily: rf.semi, fontSize: 12.5, color: rd.ink2 },
  replyCancel: { fontFamily: rf.semi, fontSize: 12.5, color: rd.muted },
  composer: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 8, paddingHorizontal: 12 },
  input: { flex: 1, maxHeight: 110, backgroundColor: rd.field, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 14, fontFamily: rf.regular, fontSize: 14.5, color: rd.ink },
  send: { backgroundColor: rd.green, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, minWidth: 56, alignItems: "center" },
  sendText: { fontFamily: rf.bold, fontSize: 14, color: rd.white },
  ownBar: { flexDirection: "row", gap: 8, paddingTop: 10, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: rd.line, backgroundColor: rd.white },
  ownButton: { flex: 1, backgroundColor: rd.control, borderRadius: 10, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  ownPrimary: { backgroundColor: rd.green },
  ownMore: { flex: 0, paddingHorizontal: 14 },
  ownText: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
});
