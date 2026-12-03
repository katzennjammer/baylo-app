import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Keyboard,
  PanResponder,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";

import { CloseIcon, ImageIcon, KebabIcon } from "../src/components/icons";
import { Ticket } from "../src/components/paper-kit";
import { useListingPlace } from "../src/lib/listing-distance";
import { bracketLabel, bracketOf } from "../src/lib/brackets";
import { Tappable } from "../src/components/Tappable";
import { CountdownPill } from "../src/components/CountdownPill";
import { ReportSheet } from "../src/components/ReportSheet";
import { showDialog } from "../src/components/dialog";
import { ApiError } from "../src/api/client";
import { useReport } from "../src/api/item";
import {
  patchStoriesSeen,
  useDeleteStory,
  useMarkStorySeen,
  useStories,
  type StoryAuthor,
} from "../src/api/stories";
import { relativeShort } from "../src/lib/format";
import { border, color, icon, radius, size, space, textStyle, type } from "../src/theme/tokens";
import { sizedImage } from "../src/media/image-url";
import { PremiumTag } from "../src/components/PremiumTag";
import { storyAvatar } from "../src/components/home/StoriesRow";
import { readPlacement } from "../src/components/stories/Movable";
import { useSendMessage } from "../src/api/messages";
import { useKeyboardState } from "../src/components/auth-sheet";
import { rd, rf } from "../src/theme/redesign";
import Svg, { Path } from "react-native-svg";

const REACTIONS = ["👍", "😍", "🔥", "🤝"] as const;

function SendGlyph() {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 12 20 4l-6 16-3-7z" />
    </Svg>
  );
}

/**
 * The full-screen story viewer (2 Oct 2026). Opened from the stories row with
 * `authorId`; plays that author's stories, then carries on to the next author
 * in the row, Instagram-style, and closes after the last.
 *
 * ── GESTURES: ONE RESPONDER DECIDES ─────────────────────────────────────────
 *
 * A single PanResponder over the photo tells the three apart, so nothing
 * competes for the touch (the app has no gesture-handler root, and three
 * separate recognisers on Android is where taps get eaten):
 *
 *   tap         left third = previous, the rest = next
 *   hold        past HOLD_MS the story pauses; releasing resumes it
 *   swipe down  past CLOSE_DY (or a quick flick) closes; a short drag springs
 *               back and resumes
 *
 * The header and the bottom card sit ABOVE that layer, so their buttons get
 * their own taps and are never read as "next".
 *
 * ── SEEN ────────────────────────────────────────────────────────────────────
 *
 * Each story is reported seen as it appears (not your own). The row's cache is
 * patched only when the viewer CLOSES: patching mid-view would re-sort the row
 * under the snapshot being played. The snapshot itself is taken once, for the
 * same reason -- a background refetch must not move the story being watched.
 */

const DURATION_MS = 5000;
const HOLD_MS = 220;
const CLOSE_DY = 120;

export default function StoryViewer() {
  const { authorId } = useLocalSearchParams<{ authorId?: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { data } = useStories();

  // The row as it was when the viewer opened. See the file note.
  const [authors] = useState<StoryAuthor[]>(() => data ?? []);
  const [authorIdx, setAuthorIdx] = useState(() =>
    Math.max(0, authors.findIndex((a) => a.user.id === authorId)),
  );
  const [storyIdx, setStoryIdx] = useState(() => firstUnseen(authors[authorIdx]));

  const author = authors[authorIdx];
  const story = author?.stories[storyIdx];

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  // A stale link, or a row that emptied: nothing to play.
  useEffect(() => {
    if (!story) close();
  }, [story, close]);

  /* ── navigation between stories ─────────────────────────────────────── */

  const next = useCallback(() => {
    if (!author) return;
    if (storyIdx < author.stories.length - 1) {
      setStoryIdx(storyIdx + 1);
    } else if (authorIdx < authors.length - 1) {
      setAuthorIdx(authorIdx + 1);
      setStoryIdx(firstUnseen(authors[authorIdx + 1]));
    } else {
      close();
    }
  }, [author, storyIdx, authorIdx, authors, close]);

  const prev = useCallback(() => {
    if (storyIdx > 0) setStoryIdx(storyIdx - 1);
    else if (authorIdx > 0) {
      setAuthorIdx(authorIdx - 1);
      setStoryIdx(0);
    } else restart();
    // `restart` is stable (refs only).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyIdx, authorIdx]);

  /* ── the progress clock ─────────────────────────────────────────────── */

  const progress = useRef(new Animated.Value(0)).current;
  const pausedAt = useRef(0);
  const pauses = useRef(0); // a hold, a menu and a sheet can overlap
  const nextRef = useRef(next);
  nextRef.current = next;

  const run = useCallback(
    (from: number) => {
      Animated.timing(progress, {
        toValue: 1,
        duration: Math.max(0, (1 - from) * DURATION_MS),
        easing: Easing.linear,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) nextRef.current();
      });
    },
    [progress],
  );

  const pause = useCallback(() => {
    pauses.current += 1;
    progress.stopAnimation((v) => {
      pausedAt.current = v;
    });
  }, [progress]);

  const resume = useCallback(() => {
    pauses.current = Math.max(0, pauses.current - 1);
    if (pauses.current === 0) run(pausedAt.current);
  }, [run]);

  const restart = useCallback(() => {
    progress.stopAnimation();
    progress.setValue(0);
    pausedAt.current = 0;
    if (pauses.current === 0) run(0);
  }, [progress, run]);

  // A new story starts its clock from zero.
  useEffect(() => {
    if (!story) return;
    restart();
    return () => progress.stopAnimation();
  }, [story?.id, restart, progress]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── seen ───────────────────────────────────────────────────────────── */

  const { mutate: markSeen } = useMarkStorySeen();
  const seenIds = useRef<string[]>([]);
  useEffect(() => {
    if (!story || !author || author.isOwn || story.seen) return;
    if (seenIds.current.includes(story.id)) return;
    seenIds.current.push(story.id);
    markSeen(story.id);
  }, [story, author, markSeen]);
  useEffect(() => () => patchStoriesSeen(qc, seenIds.current), [qc]);

  /* ── gestures ───────────────────────────────────────────────────────── */

  const dragY = useRef(new Animated.Value(0)).current;
  const handlers = useRef({ prev, next, pause, resume, close });
  handlers.current = { prev, next, pause, resume, close };

  const responder = useMemo(() => {
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let held = false;
    let dragging = false;
    let startX = 0;
    const clearHold = () => {
      if (holdTimer) clearTimeout(holdTimer);
      holdTimer = null;
    };
    const settle = () => {
      Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startX = e.nativeEvent.locationX;
        held = false;
        dragging = false;
        holdTimer = setTimeout(() => {
          held = true;
          handlers.current.pause();
        }, HOLD_MS);
      },
      onPanResponderMove: (_e, g) => {
        if (!dragging && g.dy > 12 && Math.abs(g.dy) > Math.abs(g.dx)) {
          dragging = true;
          clearHold();
          if (!held) {
            held = true;
            handlers.current.pause();
          }
        }
        if (dragging) dragY.setValue(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_e, g) => {
        clearHold();
        if (dragging) {
          dragging = false;
          if (g.dy > CLOSE_DY || g.vy > 0.9) {
            handlers.current.close();
            return;
          }
          settle();
        }
        if (held) {
          held = false;
          handlers.current.resume();
          return;
        }
        if (startX < width / 3) handlers.current.prev();
        else handlers.current.next();
      },
      onPanResponderTerminate: () => {
        clearHold();
        dragging = false;
        settle();
        if (held) {
          held = false;
          handlers.current.resume();
        }
      },
    });
  }, [dragY, width]);

  /* ── menu: delete your own, report someone else's ───────────────────── */

  const { mutate: deleteStory } = useDeleteStory();
  const report = useReport();
  const [reporting, setReporting] = useState(false);
  const send = useSendMessage();
  const [reply, setReply] = useState("");
  const [sentNote, setSentNote] = useState<string | null>(null);
  const { keyboardUp, imeHeight } = useKeyboardState();
  const { height } = useWindowDimensions();
  // Round 3 (john, 3 Dec 2026): the polaroid sits in the middle of the free
  // space between the author row and the bottom block, so it is measured.
  const [bottomH, setBottomH] = useState(0);

  const openMenu = () => {
    if (!story || !author) return;
    pause();
    if (author.isOwn) {
      showDialog("Delete this story?", "It leaves your story right away. Your listing stays up.", [
        { text: "Cancel", style: "cancel", onPress: resume },
        {
          text: "Delete",
          style: "destructive",
          onPress: () =>
            deleteStory(story.id, {
              onSuccess: close,
              onError: () => {
                showDialog(
                  "Couldn't delete the story",
                  "Check your connection and try again.",
                  [{ text: "Got it", onPress: resume }],
                  { pose: "worry" },
                );
              },
            }),
        },
      ]);
    } else {
      showDialog(`${author.user.name}'s story`, undefined, [
        { text: "Cancel", style: "cancel", onPress: resume },
        { text: "Report story", style: "destructive", onPress: () => setReporting(true) },
      ]);
    }
  };

  const onReport = (category: string) => {
    if (!story) return;
    report.mutate(
      { targetType: "story", targetId: story.id, category },
      {
        onSuccess: () => {
          setReporting(false);
          showDialog("Thanks for reporting", "A moderator will look at this story.", [
            { text: "OK", onPress: resume },
          ]);
        },
        onError: (e) => {
          setReporting(false);
          const already = e instanceof ApiError && e.status === 409;
          showDialog(
            already ? "Already reported" : "Couldn't send the report",
            already ? "You've already reported this story." : "Check your connection and try again.",
            [{ text: "OK", onPress: resume }],
          );
        },
      },
    );
  };

  /* ── leaving for the listing ────────────────────────────────────────── */

  const openListing = () => {
    if (!story) return;
    const id = story.item.id;
    close();
    router.push({ pathname: "/item", params: { id } });
  };

  if (!story || !author) return <View style={s.root} />;

  const item = story.item;
  const captionAt = readPlacement(story.layout?.caption);

  /**
   * Board H1's reactions and reply. The server has no story-reply endpoint,
   * so both go to the author as a `story_reply` chat message, which the chat
   * draws with the story's photo; the chat carries on from there.
   */
  /** A `story_reply` message: the chat draws it with the story's photo. */
  const storyPayload = (extra: { text: string } | { reaction: string }) =>
    JSON.stringify({ type: "story_reply", itemId: item.id, title: item.title, imageUrl: item.images[0] ?? null, ...extra });
  const sendToAuthor = (content: string, done: string) => {
    if (send.isPending) return;
    send.mutate(
      { partnerId: author.user.id, content },
      {
        onSuccess: () => {
          setSentNote(done);
          setTimeout(() => setSentNote(null), 1800);
        },
        onError: (e) => showDialog("Couldn't send", e instanceof Error ? e.message : "Try again.", [{ text: "Got it" }], { pose: "worry" }),
      },
    );
  };
  const sendReply = () => {
    const text = reply.trim();
    if (!text) return;
    sendToAuthor(storyPayload({ text }), "Reply sent");
    setReply("");
    Keyboard.dismiss();
    resume();
  };
  const cover = item.images[0];
  const when = relativeShort(story.createdAt);
  const opacity = dragY.interpolate({ inputRange: [0, 400], outputRange: [1, 0.4], extrapolate: "clamp" });

  return (
    <View style={s.root}>
      <StatusBar style="light" />
      <Animated.View style={[s.stage, { opacity, transform: [{ translateY: dragY }] }]}>
        {/* ── the photo, and the gesture layer over it ── */}
        {cover ? (
          // The whole photo, sharp, over a blurred copy of itself that fills
          // the screen. Filling the screen with the photo itself ("cover")
          // cropped a landscape shot and blew it up about three times on a
          // tall phone, which is what made stories look blurry. The blurred
          // copy keeps the no-black-bands look.
          // Round 2 (john, 3 Dec 2026): the listing as a taped polaroid over
          // a blurred copy of its photo, with its bracket, place and a See
          // listing ticket, in place of the bare full-screen photo.
          <>
            <Image source={{ uri: sizedImage(cover, "thumb") }} contentFit="cover" blurRadius={40} style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.3)" }]} />
          </>
        ) : (
          <View style={[StyleSheet.absoluteFill, s.noPhoto]}>
            <ImageIcon size={icon.failedPhoto.size} stroke={icon.failedPhoto.stroke} color={color.failedIcon} />
          </View>
        )}
        <View
          style={StyleSheet.absoluteFill}
          {...responder.panHandlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Story ${storyIdx + 1} of ${author.stories.length} from ${author.user.name}: ${item.title}`}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }, { name: "escape" }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === "increment") next();
            else if (e.nativeEvent.actionName === "decrement") prev();
            else close();
          }}
        />

        <StoryPolaroid item={item} width={width} from={insets.top + 70} to={height - (bottomH || 160)} />

        {/* ── top: progress, author, menu, close ── */}
        <View style={[s.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <View style={s.bars}>
            {author.stories.map((st, i) => (
              <View key={st.id} style={s.bar}>
                <Animated.View
                  style={[
                    s.barFill,
                    {
                      width:
                        i < storyIdx
                          ? "100%"
                          : i > storyIdx
                            ? "0%"
                            : progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
                    },
                  ]}
                />
              </View>
            ))}
          </View>

          <View style={s.authorRow}>
            <Avatar uri={storyAvatar(author)} name={author.user.name} />
            <Text style={[textStyle(type.username), s.onDark]} numberOfLines={1}>
              {author.isOwn ? "Your story" : author.user.name}
            </Text>
            {!author.isOwn && author.user.premium ? <PremiumTag /> : null}
            {when ? <Text style={[textStyle(type.metadata), s.onDarkMuted]}>{when}</Text> : null}
            <View style={{ flex: 1 }} />
            <Tappable
              onPress={openMenu}
              accessibilityRole="button"
              accessibilityLabel={author.isOwn ? "Story options" : "More options"}
              style={s.iconButton}
              pressedStyle={s.iconPressed}
            >
              <KebabIcon size={icon.kebab.size} color={color.onScrim} />
            </Tappable>
            <Tappable
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel="Close story"
              style={s.iconButton}
              pressedStyle={s.iconPressed}
            >
              <CloseIcon size={22} stroke={2} color={color.onScrim} />
            </Tappable>
          </View>
        </View>

        {/* A caption the poster placed sits where they put it. */}
        {story.caption && captionAt ? (
          <Text
            style={[s.captionPlaced, { left: captionAt.x * width, top: captionAt.y * height, width: width - 40, transform: [{ scale: captionAt.scale }] }]}
            pointerEvents="none"
          >
            {story.caption}
          </Text>
        ) : null}

        {/* ── bottom: caption, reactions + Swap, reply ── */}
        <View
          style={[s.bottom, { paddingBottom: (keyboardUp ? imeHeight : insets.bottom) + 18 }]}
          pointerEvents="box-none"
          onLayout={(e) => {
            if (!keyboardUp) setBottomH(e.nativeEvent.layout.height);
          }}
        >
          {story.caption && !captionAt ? (
            <Text style={s.captionText} pointerEvents="none">{story.caption}</Text>
          ) : null}
          {item.perishable ? (
            <View pointerEvents="none" style={{ alignSelf: "flex-start" }}>
              <CountdownPill expiresAt={item.perishable.expiresAt} expired={item.perishable.expired} />
            </View>
          ) : null}

          {author.isOwn ? (
            <View style={s.ownRow}>
              <View style={s.seenBy}>
                <Text style={s.seenText}>
                  {typeof story.seenBy === "number" ? (story.seenBy === 0 ? "No views yet" : `Seen by ${story.seenBy}`) : "Your story"}
                </Text>
              </View>
              <Ticket label="See listing" onPress={openListing} height={44} cutFrom="#3a3a33" style={{ marginLeft: "auto", paddingHorizontal: 26 }} textStyle={{ fontSize: 15 }} />
            </View>
          ) : (
            <>
              {!keyboardUp ? (
                <View style={s.reactRow}>
                  {REACTIONS.map((r) => (
                    <Tappable key={r} onPress={() => sendToAuthor(storyPayload({ reaction: r }), `Sent ${r}`)} accessibilityRole="button" accessibilityLabel={`React ${r}`} style={s.react} pressedStyle={s.iconPressed}>
                      <Text style={s.reactGlyph}>{r}</Text>
                    </Tappable>
                  ))}
                  {item.status === "AVAILABLE" && !item.hiddenByModerator ? (
                    <Ticket label="See listing" onPress={openListing} accessibilityLabel={`See the listing for ${item.title}`} height={44} cutFrom="#3a3a33" style={{ flex: 1 }} textStyle={{ fontSize: 15 }} />
                  ) : null}
                </View>
              ) : null}
              <View style={s.replyRow}>
                <TextInput
                  value={reply}
                  onChangeText={setReply}
                  onFocus={pause}
                  onBlur={() => {
                    if (!reply.trim()) resume();
                  }}
                  placeholder={`Reply to ${author.user.name.trim().split(/\s+/)[0]}…`}
                  placeholderTextColor="rgba(255,255,255,0.85)"
                  style={s.replyInput}
                  returnKeyType="send"
                  onSubmitEditing={sendReply}
                  maxLength={500}
                />
                <Tappable onPress={sendReply} disabled={!reply.trim() || send.isPending} accessibilityRole="button" accessibilityLabel="Send reply" style={[s.sendBtn, !reply.trim() && { opacity: 0.5 }]}>
                  <SendGlyph />
                </Tappable>
              </View>
            </>
          )}
          {sentNote ? <Text style={s.sentNote}>{sentNote}</Text> : null}
        </View>
      </Animated.View>

      {reporting ? (
        <ReportSheet
          target="story"
          targetName="this story"
          busy={report.isPending}
          onPick={onReport}
          onClose={() => {
            setReporting(false);
            resume();
          }}
        />
      ) : null}
    </View>
  );
}

/** The shared listing as a taped polaroid. Taps fall through to the story's gesture layer. */
function StoryPolaroid({ item, width, from, to }: { item: StoryAuthor["stories"][number]["item"]; width: number; from: number; to: number }) {
  const place = useListingPlace(item);
  const cover = item.images[0];
  const [h, setH] = useState(0);
  // As wide as fits, but short enough to leave the free space a margin.
  const w = Math.max(160, Math.min(300, Math.round(width * 0.8), Math.round(to - from - 90)));
  const top = h ? Math.max(from, from + (to - from - h) / 2) : from;
  const line = [item.valueLeaves !== null ? bracketLabel(bracketOf(item.valueLeaves)) : item.categoryLabel, place].filter(Boolean).join(" · ");
  return (
    <View pointerEvents="none" onLayout={(e) => setH(e.nativeEvent.layout.height)} style={[s.pol, { width: w, top, left: (width - w) / 2, opacity: h ? 1 : 0 }]}>
      <View style={s.polTape} />
      <View style={[s.polPhoto, { height: w - 16 }]}>
        {cover ? <Image source={{ uri: sizedImage(cover, "card") }} contentFit="cover" style={StyleSheet.absoluteFill} transition={120} /> : null}
      </View>
      <Text style={s.polTitle} numberOfLines={1}>{item.title}</Text>
      {line ? <Text style={s.polSub} numberOfLines={1}>{line}</Text> : null}
    </View>
  );
}

/** The first story this viewer has not seen, else the first. */
function firstUnseen(author: StoryAuthor | undefined): number {
  if (!author) return 0;
  const i = author.stories.findIndex((s) => !s.seen);
  return i === -1 ? 0 : i;
}

function Avatar({ uri, name }: { uri: string | null; name: string }) {
  if (uri) return <Image source={{ uri: sizedImage(uri, "thumb") }} contentFit="cover" style={s.avatar} />;
  return (
    <View style={[s.avatar, s.avatarFallback]}>
      <Text style={[textStyle(type.avatarInitials40), { color: color.forest }]}>
        {name.trim().charAt(0).toUpperCase() || "?"}
      </Text>
    </View>
  );
}

const AVATAR = 32;

const s = StyleSheet.create({
  captionPlaced: { position: "absolute", textAlign: "center", fontFamily: rf.bold, fontSize: 22, color: "#ffffff", textShadowColor: "rgba(0,0,0,0.5)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } },
  captionText: { fontFamily: rf.semi, fontSize: 16.5, color: "#ffffff", textShadowColor: "rgba(0,0,0,0.4)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  reactRow: { flexDirection: "row", gap: 8 },
  react: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" },
  reactGlyph: { fontSize: 22 },
  pol: { position: "absolute", backgroundColor: "#ffffff", padding: 8, paddingBottom: 12, borderRadius: 3, transform: [{ rotate: "-3deg" }], shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  polTape: { position: "absolute", top: -10, left: "50%", marginLeft: -34, width: 68, height: 20, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  polPhoto: { backgroundColor: color.control, overflow: "hidden" },
  polTitle: { fontFamily: rf.bold, fontSize: 16, color: rd.ink, marginTop: 9 },
  polSub: { fontFamily: rf.regular, fontSize: 12, color: rd.muted, marginTop: 1 },
  replyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  replyInput: { flex: 1, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.7)", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, fontFamily: rf.regular, fontSize: 14, color: "#ffffff" },
  sendBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  sentNote: { alignSelf: "center", fontFamily: rf.semi, fontSize: 13, color: "#ffffff", backgroundColor: "rgba(0,0,0,0.5)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, overflow: "hidden" },
  ownRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  seenText: { fontFamily: rf.semi, fontSize: 13, color: "#ffffff" },
  seenBy: { alignSelf: "flex-start", marginBottom: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: "rgba(20,20,15,0.55)" },
  root: { flex: 1, backgroundColor: color.ink },
  stage: { flex: 1 },
  noPhoto: { alignItems: "center", justifyContent: "center", backgroundColor: color.ink },

  top: { position: "absolute", left: 0, right: 0, top: 0, paddingHorizontal: space.screenX - 6 },
  bars: { flexDirection: "row", gap: 4, paddingHorizontal: 6 },
  bar: { flex: 1, height: 3, borderRadius: 2, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.35)" },
  barFill: { height: 3, backgroundColor: color.onScrim },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10, paddingLeft: 6 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, backgroundColor: color.greenWash },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  onDark: { color: color.onScrim, flexShrink: 1 },
  onDarkMuted: { color: "rgba(255,255,255,0.75)" },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  iconPressed: { opacity: 0.6 },

  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: space.screenX, gap: 10 },
  caption: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.photoCaption + 6,
    backgroundColor: color.captionFill,
  },
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.gridTile + 4,
    padding: 12,
    gap: 12,
  },
  cardRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  thumbBox: { width: 64, height: 64, borderRadius: radius.gridTile, overflow: "hidden", backgroundColor: color.control },
  thumb: { width: "100%", height: "100%" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.card.offerGap,
    minHeight: size.control.offerInline,
    paddingHorizontal: size.control.offerInlineX,
    borderRadius: radius.offerInline,
    borderWidth: border.chip,
  },
  viewAction: { borderColor: color.controlLineStrong },
  viewPressed: { backgroundColor: color.control },
  offerAction: { borderColor: color.forest },
  offerPressed: { backgroundColor: color.greenWash },
});
