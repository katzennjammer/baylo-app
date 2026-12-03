import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, ActivityIndicator, FlatList, Keyboard, type KeyboardEvent, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Tappable } from "../Tappable";
import { ApiError } from "../../api/client";
import { useAddComment, useComments } from "../../api/social";
import { relativeShort } from "../../lib/format";
import { size, space, textStyle, type } from "../../theme/tokens";
import { rd, rf } from "../../theme/redesign";
import { Ionicons } from "@expo/vector-icons";
import { Notifications } from "../../notifications/notifications-safe";
import type { Item, ItemComment } from "../../api/types";
import { showDialog } from "../dialog";
import { sizedImage } from "../../media/image-url";
import { PremiumTag } from "../PremiumTag";
import { useDragToClose } from "../../lib/drag-to-close";
import Svg, { Defs, Line, Pattern, Rect } from "react-native-svg";
import { DASH, FIELD, NOTE, PAPER, PaperDots, Stamp } from "../paper-kit";
import { MASCOT } from "../../media/mascots";
import { Sticker } from "./Scrapbook";

const MAX_COMMENT = 2000;

export function CommentsSheet({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: string; name: string; text: string } | null>(null);
  const { comments, isPending, isError, error, fetchNextPage, hasNextPage, isFetchingNextPage, refetch } = useComments(item?.id ?? null, item !== null);
  const add = useAddComment(item?.id ?? null);
  const insets = useSafeAreaInsets();
  const drag = useDragToClose(onClose, item !== null);
  const { rootRef, onRootLayout, overlap } = useKeyboardOverlap(item !== null);
  useEffect(() => { setDraft(""); setReplyTo(null); }, [item?.id]);
  // A push about THIS listing while the sheet is open (a new comment or
  // reply): read the thread now rather than at the next 5-second poll.
  useEffect(() => {
    if (!item) return;
    const sub = Notifications.addNotificationReceivedListener((n) => {
      const data = (n.request.content.data ?? {}) as { entityType?: unknown; entityId?: unknown };
      if (data.entityType === "item" && data.entityId === item.id) void refetch();
    });
    return () => sub.remove();
  }, [item?.id, refetch]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!item) return null;
  const send = () => {
    const content = draft.trim();
    if (!content || add.isPending) return;
    add.mutate({ content, parentId: replyTo?.id }, { onSuccess: () => { setDraft(""); setReplyTo(null); }, onError: (e) => showDialog("Could not post that", e instanceof ApiError ? e.message : "Something went wrong. Please try again.") });
  };
  return <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
    <View ref={rootRef} onLayout={onRootLayout} style={s.root}>
    <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close comments" />
      {/* To the bottom of the SCREEN, over the listing's sticky bar: the modal
          is translucent under both system bars, so the sheet pads for the
          home indicator itself -- or, with the keyboard up, for the keyboard. */}
      <Animated.View style={[s.sheet, { paddingBottom: overlap > 0 ? overlap + KEYBOARD_GAP : space.sheet.bottom + insets.bottom }, drag.style]}>
        <PaperDots />
        <View style={s.grab} {...drag.panHandlers} accessibilityLabel="Drag down to close comments">
          <View style={s.handle} />
          {/* Round 3 (john, 3 Dec 2026): the notebook page. The listing as a
              little polaroid, then the comments written on ruled lines. */}
          <View style={s.head}>
            <View style={s.headPol}>
              <View style={s.headPhoto}>
                {item.images[0] ? <Image source={{ uri: sizedImage(item.images[0], "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
              </View>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title} accessibilityRole="header">Questions</Text>
              <Text style={s.titleSub} numberOfLines={2}>{(() => { const n = Math.max(item.stats.comments, comments.reduce((t, c) => t + 1 + (c.replies?.length ?? 0), 0)); return `about ${item.title} · ${n === 1 ? "1 comment" : `${n} comments`}`; })()}</Text>
            </View>
          </View>
        </View>
        <View style={[s.list, comments.length > 0 && !isPending && !isError && s.page]}>{comments.length > 0 && !isPending && !isError ? <PageEdge /> : null}{isPending ? <View style={s.state}><ActivityIndicator color={rd.green} /></View> : isError ? <View style={s.state}><Text style={[textStyle(type.detailBody), s.stateText]}>{error instanceof ApiError && error.code === "NOT_FOUND" ? "This listing is no longer available." : "Could not load the comments."}</Text><Tappable onPress={() => refetch()} accessibilityRole="button" style={s.retry}><Text style={[textStyle(type.secondaryButton), { color: rd.ink2 }]}>Try again</Text></Tappable></View> : comments.length === 0 ? <View style={s.state}><View style={s.emptyNote}><View style={[s.tape, { backgroundColor: "rgba(160,190,235,0.85)" }]} /><Sticker source={MASCOT.search} width={70} height={84} style={s.emptyDuck} /><Text style={s.emptyTitle}>No questions yet</Text><Text style={s.emptyBody}>Ask the owner anything you need to know before you offer.</Text></View></View> : <FlatList data={comments} keyExtractor={(comment) => comment.id} contentContainerStyle={{ flexGrow: 1 }} renderItem={({ item: comment }) => <CommentRow comment={comment} ownerId={item.owner.id} ownerFirst={item.owner.name.trim().split(/\s+/)[0] ?? "the owner"} onReply={(id, name, text, isReply) => {
  setReplyTo({ id, name, text });
  // Answering a reply: the answer joins the same thread (replies are one
  // level deep), so it starts with @name to say who it is for.
  if (isReply && !draft.trim()) setDraft(`@${name} `);
}} onAuthor={(id) => router.push({ pathname: "/user", params: { id } })} />} onEndReached={() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }} onEndReachedThreshold={0.5} keyboardShouldPersistTaps="handled" ListFooterComponent={<View style={{ flexGrow: 1, minHeight: LINE * 4 }}><Ruled />{isFetchingNextPage ? <View style={s.more}><ActivityIndicator color={rd.green} /></View> : null}</View>} ListFooterComponentStyle={{ flexGrow: 1 }} />}</View>
        {replyTo ? (
          <View style={s.replyBar}>
            <View style={s.replyMark} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.replyLabel} numberOfLines={1}>
                Replying to <Text style={s.replyName}>{replyTo.name}</Text>
              </Text>
              <Text style={s.replyQuote} numberOfLines={1}>{replyTo.text}</Text>
            </View>
            <Tappable onPress={() => setReplyTo(null)} accessibilityRole="button" accessibilityLabel="Cancel reply" hitSlop={10} style={s.replyClose}>
              <Ionicons name="close" size={18} color={rd.ink2} />
            </Tappable>
          </View>
        ) : null}
        <View style={[s.composer, replyTo && { borderTopWidth: 0 }]}>
          {/* Who you are answering, above the box (5 Nov 2026). The old hint
              was drawn over the composer's top edge and was clipped. */}
          <TextInput value={draft} onChangeText={setDraft} maxLength={MAX_COMMENT} placeholder={replyTo ? `Reply to ${replyTo.name}` : "Write a question…"} placeholderTextColor={rd.muted} accessibilityLabel="Write a comment" multiline {...({ rows: 1 } as object)} style={s.input} />
          <Tappable onPress={send} disabled={!draft.trim() || add.isPending} accessibilityRole="button" accessibilityLabel="Post comment" style={[s.send, (!draft.trim() || add.isPending) && s.sendDisabled]}>{add.isPending ? <ActivityIndicator color={rd.white} /> : <Ionicons name="paper-plane-outline" size={18} color={draft.trim() ? rd.white : rd.muted} />}</Tappable>
        </View>
      </Animated.View>
    </View>
  </Modal>;
}

/** Between the composer and the top of the keyboard. */
const KEYBOARD_GAP = 8;

/**
 * How far the keyboard reaches up into this sheet's window, in px.
 *
 * MEASURED, NOT ASSUMED. Whether Android resizes a modal's window for the
 * keyboard depends on the edge-to-edge mode (RN 0.86 is always edge-to-edge,
 * where `adjustResize` no longer resizes), and KeyboardAvoidingView's
 * Android behaviour relies on exactly that resize -- which is how the
 * composer used to end up hidden or floating. So this compares the window's
 * bottom edge with the keyboard's top edge: 0 if the window did shrink, the
 * keyboard's height if it did not. Re-measured on layout, so a late resize
 * settles to the right answer either way.
 */
function useKeyboardOverlap(active: boolean) {
  const rootRef = useRef<View>(null);
  const keyboardTop = useRef<number | null>(null);
  const [overlap, setOverlap] = useState(0);

  const measure = useCallback(() => {
    const top = keyboardTop.current;
    if (top === null) {
      setOverlap(0);
      return;
    }
    rootRef.current?.measureInWindow((_x, y, _w, h) => setOverlap(Math.max(0, Math.round(y + h - top))));
  }, []);

  useEffect(() => {
    if (!active) return;
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (e: KeyboardEvent) => {
        keyboardTop.current = e.endCoordinates.screenY;
        measure();
      },
    );
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => {
      keyboardTop.current = null;
      setOverlap(0);
    });
    return () => {
      show.remove();
      hide.remove();
      keyboardTop.current = null;
      setOverlap(0);
    };
  }, [active, measure]);

  return { rootRef, onRootLayout: measure, overlap };
}

/** One ruled line: every row is a whole number of these, so the lines run on unbroken. */
const LINE = 26;
const RULE = "#dfe8f3";

/** Ruled lines behind a row, starting at its top. */
function Ruled() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <Pattern id="ruled" width={8} height={LINE} patternUnits="userSpaceOnUse">
          <Line x1={0} y1={LINE - 0.5} x2={8} y2={LINE - 0.5} stroke={RULE} strokeWidth={1} />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#ruled)" />
    </Svg>
  );
}

/** The red margin and the punched holes down the page's left edge. */
function PageEdge() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={s.margin} />
      <View style={s.holes}>
        {Array.from({ length: 14 }, (_, i) => <View key={i} style={s.hole} />)}
      </View>
    </View>
  );
}

/**
 * The notebook page outside the sheet (3 Dec 2026): the post screen shows a
 * listing's comments inline, in a ScrollView, so the same ruled page is drawn
 * here as a plain column rather than a FlatList.
 */
export function NotebookComments({ comments, ownerId, ownerFirst, onReply, onAuthor }: { comments: ItemComment[]; ownerId: string; ownerFirst: string; onReply: (comment: ItemComment, replyName: string, isReply: boolean) => void; onAuthor: (id: string) => void }) {
  if (comments.length === 0) {
    return (
      <View style={[s.state, { paddingVertical: 60 }]}>
        <View style={s.emptyNote}>
          <View style={[s.tape, { backgroundColor: "rgba(160,190,235,0.85)" }]} />
          <Sticker source={MASCOT.search} width={70} height={84} style={s.emptyDuck} />
          <Text style={s.emptyTitle}>No questions yet</Text>
          <Text style={s.emptyBody}>Ask the owner anything you need to know before you offer.</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={[s.page, { marginHorizontal: 12 }]}>
      <PageEdge />
      {comments.map((c) => (
        <CommentRow key={c.id} comment={c} ownerId={ownerId} ownerFirst={ownerFirst} onReply={(_id, name, _text, isReply) => onReply(c, name, !!isReply)} onAuthor={onAuthor} />
      ))}
      <View style={{ height: LINE * 3 }}><Ruled /></View>
    </View>
  );
}

/**
 * One question on the notebook page: the comment, its replies indented
 * under it, and a red handwritten "waiting for X's answer" while the owner
 * has not replied to someone else's question.
 */
function CommentRow({ comment, ownerId, ownerFirst, onReply, onAuthor }: { comment: ItemComment; ownerId: string; ownerFirst: string; onReply: (id: string, name: string, text: string, isReply?: boolean) => void; onAuthor: (id: string) => void }) {
  const waiting = comment.user.id !== ownerId && !(comment.replies ?? []).some((r) => r.user.id === ownerId);
  return (
    <View style={s.thread}>
      <Ruled />
      <Bubble c={comment} ownerId={ownerId} onAuthor={onAuthor} onReply={() => onReply(comment.id, comment.user.name, comment.content)} />
      {comment.replies?.map((reply) => (
        <View key={reply.id} style={s.replyWrap}>
          <Bubble c={reply} ownerId={ownerId} onAuthor={onAuthor} small onReply={() => onReply(comment.id, reply.user.name, reply.content, true)} />
        </View>
      ))}
      {waiting ? <Text style={s.waiting}>{`waiting for ${ownerFirst}'s answer`}</Text> : null}
    </View>
  );
}

function Bubble({ c, ownerId, onAuthor, onReply, small = false }: { c: { id: string; content: string; createdAt: string; user: ItemComment["user"] }; ownerId: string; onAuthor: (id: string) => void; onReply: () => void; small?: boolean }) {
  const isOwner = c.user.id === ownerId;
  return (
    <View style={s.row}>
      <View style={s.avatarSlot}><AuthorButton user={c.user} small={small} onPress={() => onAuthor(c.user.id)} /></View>
      <View style={s.rowText}>
        <View style={s.rowHead}>
          <Tappable onPress={() => onAuthor(c.user.id)} style={{ flexShrink: 1 }}>
            <Text style={s.name} numberOfLines={1}>{c.user.name}</Text>
          </Tappable>
          {c.user.premium ? <PremiumTag /> : null}
          {isOwner ? <Stamp label="OWNER" rotate={-4} size={9} /> : null}
          <Text style={s.metaText}>{`· ${relativeShort(c.createdAt)}`}</Text>
        </View>
        <Text style={s.body}>{c.content}</Text>
        <Tappable onPress={onReply} accessibilityRole="button" hitSlop={8} style={{ alignSelf: "flex-start" }}>
          <Text style={s.metaAction}>Reply</Text>
        </Tappable>
      </View>
    </View>
  );
}

function AuthorButton({ user, onPress, small = false }: { user: ItemComment["user"]; onPress: () => void; small?: boolean }) {
  const st = small ? s.avatarSmall : s.avatar;
  return <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={`View ${user.name}'s profile`}>{user.avatar ? <Image source={{ uri: sizedImage(user.avatar, "thumb") }} contentFit="cover" style={st} /> : <View style={[st, s.avatarFallback]}><Text style={{ fontFamily: rf.bold, fontSize: small ? 11 : 14, color: rd.green }}>{user.name.trim().charAt(0).toUpperCase() || "?"}</Text></View>}</Tappable>;
}

const s = StyleSheet.create({
  root: { flex: 1 }, scrim: { flex: 1, backgroundColor: rd.sheetScrim }, grab: { alignSelf: "stretch", paddingVertical: 10, marginVertical: -10 }, handle: { alignSelf: "center", width: size.sheet.handleW, height: size.sheet.handleH, borderRadius: size.sheet.handleH / 2, backgroundColor: rd.chipLine }, state: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.sheet.actionGap }, stateText: { textAlign: "center", color: rd.muted }, retry: { padding: 12 }, more: { paddingVertical: 16 }, avatarFallback: { alignItems: "center", justifyContent: "center" }, bubble: { alignSelf: "flex-start", maxWidth: "100%", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: rd.lineSoft }, ownerTag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: "#cfe3c8" }, ownerTagText: { fontFamily: rf.semi, fontSize: 10, color: rd.green }, meta: { flexDirection: "row", gap: 14, paddingLeft: 12, marginTop: 4 }, replyLabel: { fontFamily: rf.regular, fontSize: 12, color: rd.ink2 }, replyName: { fontFamily: rf.semi, color: rd.ink }, replyQuote: { fontFamily: rf.regular, fontSize: 13, color: rd.muted, marginTop: 1 }, replyClose: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" }, sendDisabled: { backgroundColor: rd.lineSoft },
  sheet: { backgroundColor: PAPER, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: space.sheet.top, paddingBottom: space.sheet.bottom, height: "78%", overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: space.sheet.x, marginTop: space.sheet.top },
  headPol: { backgroundColor: rd.white, padding: 3, transform: [{ rotate: "-5deg" }], shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  headPhoto: { width: 40, height: 40, overflow: "hidden", backgroundColor: rd.field },
  title: { fontFamily: rf.display, fontSize: 20, color: rd.ink },
  titleSub: { fontFamily: rf.regular, fontSize: 12, color: rd.muted, marginTop: 1 },
  list: { flex: 1, marginTop: 10, marginHorizontal: 12 },
  page: { backgroundColor: FIELD, paddingLeft: 40, paddingRight: 10, shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  margin: { position: "absolute", left: 30, top: 0, bottom: 0, width: 1.5, backgroundColor: "#f0a8a0" },
  holes: { position: "absolute", left: 6, top: 10, bottom: 0, gap: 22, overflow: "hidden" },
  hole: { width: 10, height: 10, borderRadius: 5, backgroundColor: PAPER },
  thread: { paddingBottom: 0 },
  row: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  avatarSlot: { height: LINE, justifyContent: "center", paddingTop: 2 },
  replyWrap: { paddingLeft: 40 },
  avatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#cfe3c8" },
  avatarSmall: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#cfe3c8" },
  rowText: { flex: 1, minWidth: 0 },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 6, height: LINE },
  name: { fontFamily: rf.bold, fontSize: 13, color: rd.ink },
  body: { fontFamily: rf.regular, fontSize: 14, lineHeight: LINE, color: rd.ink },
  metaText: { fontFamily: rf.regular, fontSize: 11.5, color: "#8a8f85" },
  metaAction: { fontFamily: rf.bold, fontSize: 12, lineHeight: LINE, color: rd.ink2 },
  waiting: { fontFamily: rf.display, fontSize: 13, lineHeight: LINE, color: rd.red, marginLeft: 34, transform: [{ rotate: "-2deg" }] },
  emptyNote: { width: "84%", backgroundColor: NOTE, borderRadius: 3, paddingTop: 52, paddingBottom: 16, paddingHorizontal: 16, alignItems: "center", transform: [{ rotate: "-1.5deg" }], shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  tape: { position: "absolute", top: -8, left: "50%", marginLeft: -26, width: 52, height: 16, transform: [{ rotate: "-3deg" }], zIndex: 2 },
  emptyDuck: { position: "absolute", top: -58, left: "50%", marginLeft: -35 },
  emptyTitle: { fontFamily: rf.display, fontSize: 18, color: rd.ink },
  emptyBody: { fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: rd.ink2, textAlign: "center", marginTop: 4 },
  replyBar: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: space.sheet.x, marginTop: 8, paddingVertical: 7, paddingHorizontal: 10, backgroundColor: NOTE, transform: [{ rotate: "-0.5deg" }], shadowColor: "#503c14", shadowOpacity: 0.1, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  replyMark: { width: 0 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: space.sheet.actionGap, paddingHorizontal: space.sheet.x, paddingTop: 10 },
  input: { flex: 1, minHeight: 40, maxHeight: 110, paddingHorizontal: 12, paddingTop: 9, paddingBottom: 9, fontSize: 15, lineHeight: 20, borderRadius: 10, textAlignVertical: "center", borderWidth: 1.5, borderStyle: "dashed", borderColor: DASH, backgroundColor: FIELD, color: rd.ink },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: rd.green, alignItems: "center", justifyContent: "center" },
});
