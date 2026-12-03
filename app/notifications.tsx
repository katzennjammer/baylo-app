import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { ApiError, apiV1 } from "../src/api/client";
import { itemKey, useDeleteItem } from "../src/api/item";
import {
  notificationTarget,
  useMarkAllNotificationsRead,
  useMarkNotificationsRead,
  useNotifications,
} from "../src/api/notifications";
import type { ItemDetailPayload, NotificationItem } from "../src/api/types";
import { showDialog } from "../src/components/dialog";
import { startRelist } from "../src/post/relist";
import { Splash } from "../src/components/Splash";
import { Hairline } from "../src/components/offer/chrome";
import { BellIcon, CommentIcon, MessageIcon, PersonIcon, PinIcon, StarIcon, SwapIcon } from "../src/components/icons";
import { orgLogoUrl } from "../src/api/organizations";
import { TradesErrorPanel } from "../src/components/trades/states";
import { Tappable } from "../src/components/Tappable";
import { MascotEmptyState } from "../src/components/MascotEmptyState";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RdBack, RdClock } from "../src/components/market/glyphs";
import { MASCOT } from "../src/media/mascots";
import { sizedImage } from "../src/media/image-url";
import { rd, rf } from "../src/theme/redesign";
import { relativeShort } from "../src/lib/format";
import {
  offerColor,
  offerSize,
  offerSpace,
} from "../src/theme/offer-tokens";
import { useDockScroll, useDockSpace } from "../src/lib/dock";
import { MINT, NOTE, PAPER, PaperDots, Ticket } from "../src/components/paper-kit";

/**
 * The bell's destination.
 *
 * ══ WHY IT EXISTS ══════════════════════════════════════════════════════════
 *
 * `AppHeader` has been rendering an accurate unread count on the bell for the
 * life of this client, behind `onPress={() => {}}`. Twenty-four notifications,
 * no way to see any of them. A count with no destination is worse than no count:
 * it states an obligation, refuses to say what it is, and teaches the reader
 * that the app's badges are decoration.
 *
 * ══ WHAT A ROW IS ══════════════════════════════════════════════════════════
 *
 * The actor's face, the sentence, and how long ago. `message` from the server
 * starts MID-SENTENCE — "accepted your offer on \"Pizza\"" — because the actor's
 * name is its subject and the web dashboard supplied that from its own join. So
 * the name is prepended here rather than the message being rewritten server-side,
 * which would break the web rendering of the same rows.
 *
 * A system row has no actor. "your offer on X expired after 3 days" is already a
 * whole sentence, and it gets the leaf-less placeholder rather than a face.
 *
 * A row about an ORGANISATION -- an invitation to its staff, the outcome of its
 * document review -- shows the shop's logo, not the inviting owner's face: the
 * shop is what the row is about, and the owner is usually photo-less, which
 * drew a blank grey tile. No logo draws the store glyph, never a blank.
 *
 * ══ VISIBLE ROWS ARE READ ON OPEN. THE DOTS STAY ANYWAY. ══════════════════
 *
 * Opening the list marks its visible activity rows read. Message notifications
 * are excluded here and are marked read by fetching their conversation thread.
 * The unread DOT is drawn from a snapshot taken on the first render and does
 * not move while the screen is up.
 *
 * If it cleared live, the screen would blank its own dots a beat after opening
 * and the reader would never learn which rows were the new ones — the single
 * piece of information they came here for. So the mutation clears the BADGE
 * immediately and the marks on screen survive until the screen is left. Nothing
 * is lied about: the dot means "this was unread when you walked in", which is
 * exactly what it looks like it means.
 */
/**
 * `embedded`: drawn as the Alerts tab, under the top bar and the tab row
 * (like Facebook's bell), so no status-bar inset and no back arrow.
 */
export default function NotificationsScreen({ embedded = false }: { embedded?: boolean } = {}) {
  // Under the floating dock when embedded as the Alerts tab (30 Nov 2026).
  const dockSpace = useDockSpace();
  const onDockScroll = useDockScroll();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<Filter>("all");
  const list = useNotifications();
  const markVisible = useMarkNotificationsRead();
  // "Mark all as read" (18 Nov 2026): one tap clears every dot and the bell
  // count, for the whole inbox (the shop's in shop mode), not just the rows
  // loaded here. Nothing is removed. Uses PATCH /api/notifications.
  const markAll = useMarkAllNotificationsRead();
  const [allMarked, setAllMarked] = useState(false);
  const markAllRead = () =>
    markAll.mutate(undefined, {
      onSuccess: () => setAllMarked(true),
      onError: (e) =>
        showDialog(
          "Couldn't mark them as read",
          e instanceof ApiError ? e.message : "Check your connection and try again.",
          [{ text: "Got it" }],
          { pose: "worry" },
        ),
    });

  /*
   * The snapshot behind the dots. Captured the first time rows arrive and never
   * rewritten — `markVisible` invalidates the query a moment later and the refetched
   * rows all come back `read: true`, which is correct data and the wrong thing
   * to render. See the note above.
   */
  const unreadOnEntry = useRef<Set<string> | null>(null);
  if (unreadOnEntry.current === null && list.data) {
    unreadOnEntry.current = new Set(
      list.data.notifications.filter((n) => !n.read).map((n) => n.id),
    );
  }

  /*
   * Fire once, and only for visible unread activity rows.
   *
   * `markVisible.mutate` is deliberately NOT in the dependency array: the mutation
   * object is a new reference on every render, and depending on it would fire
   * this effect on each one. The ref guard is what makes "once" true rather
   * than merely likely.
   */
  const cleared = useRef(false);
  const visibleUnreadIds = list.data?.notifications.filter((n) => !n.read).map((n) => n.id) ?? [];
  useEffect(() => {
    if (cleared.current || visibleUnreadIds.length === 0) return;
    cleared.current = true;
    markVisible.mutate(visibleUnreadIds, {
      onError: (error: unknown) =>
        showDialog(
          "Could not mark those as read",
          error instanceof ApiError ? error.message : "Something went wrong. Try again.",
        ),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleUnreadIds]);

  const apiError = list.error instanceof ApiError ? list.error : null;
  if (apiError?.code === "UNAUTHENTICATED") {
    return <Splash waitingOn="Signing you back in" />;
  }

  const all = list.data?.notifications ?? [];
  const isNew = (n: NotificationItem) => !allMarked && (unreadOnEntry.current?.has(n.id) ?? false);
  const unreadCount = all.filter(isNew).length;
  const rows = filter === "all" ? all : all.filter(isNew);
  const fresh = rows.filter(isNew);
  const earlier = rows.filter((n) => !isNew(n));
  // Always shown, as on board 4d (it used to hide once nothing was unread,
  // which on the bell tab was nearly always). Greyed when there's nothing left.
  const anyUnread = !allMarked && ((unreadOnEntry.current?.size ?? 0) > 0 || (list.data?.unreadCount ?? 0) > 0);
  const showMarkAll = all.length > 0;

  return (
    <View style={[st.screen, { paddingTop: embedded ? 0 : insets.top }]}>
      <PaperDots />
      <View style={[st.head, embedded && { paddingLeft: 16, paddingTop: 12 }]}>
        {embedded ? null : (
          <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={st.back}>
            <RdBack size={22} color={rd.ink} />
          </Tappable>
        )}
        <Text style={st.h1} accessibilityRole="header">
          Notifications
        </Text>
        {unreadCount > 0 ? (
          <View style={st.cheer} accessible={false}>
            <Text style={st.cheerText}>{unreadCount === 1 ? "1 new thing for you!" : `${unreadCount} new things for you!`}</Text>
            <Image source={MASCOT.celebrate} contentFit="contain" style={st.cheerMascot} />
          </View>
        ) : null}
      </View>

      {list.isError ? (
        <TradesErrorPanel onRetry={() => void list.refetch()} />
      ) : list.isPending ? (
        <NotificationSkeleton />
      ) : all.length === 0 ? (
        <View style={{ flex: 1, justifyContent: "center", paddingBottom: 60 }}>
          <MascotEmptyState
            pose="search"
            title="No notifications yet"
            message="Offers on your items, accepted trades, meetup reminders and reviews will show up here."
            action={{ label: "Browse the Market", onPress: () => router.push("/marketplace") }}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: embedded ? dockSpace : 30 }}
          onScroll={embedded ? onDockScroll : undefined}
          scrollEventThrottle={16}
        >
          <View style={st.chips}>
            {(["all", "unread"] as const).map((f) => {
              const on = filter === f;
              return (
                <Tappable
                  key={f}
                  onPress={() => setFilter(f)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[st.chip, on && st.chipOn]}
                  pressedStyle={{ opacity: 0.8 }}
                >
                  <View style={[st.chipDash, on && st.chipDashOn]}>
                    <Text style={st.chipText}>
                      {f === "all" ? "All" : unreadCount > 0 ? `Unread · ${unreadCount}` : "Unread"}
                    </Text>
                  </View>
                </Tappable>
              );
            })}
            <View style={{ flex: 1 }} />
            {showMarkAll ? (
              <Tappable
                onPress={markAll.isPending || !anyUnread ? undefined : markAllRead}
                disabled={!anyUnread}
                accessibilityRole="button"
                accessibilityLabel={anyUnread ? "Mark all notifications as read" : "All notifications are read"}
                accessibilityState={{ disabled: !anyUnread }}
                hitSlop={8}
              >
                <Text style={[st.markAll, (markAll.isPending || !anyUnread) && { color: rd.muted }]}>
                  {markAll.isPending ? "Marking…" : anyUnread ? "Mark all as read" : "All read"}
                </Text>
              </Tappable>
            ) : null}
          </View>
          {rows.length === 0 ? (
            <View style={{ paddingTop: 40 }}>
              <MascotEmptyState pose="search" size={110} title="You're all caught up" message="New offers, trades and followers show up here." />
            </View>
          ) : null}
          {fresh.length > 0 ? <SectionTape label="NEW" color={MINT} tilt="-2deg" /> : null}
          {fresh.map((n) => (
            <NotificationRow key={n.id} item={n} wasUnread onOpen={(path) => router.push(path as never)} />
          ))}
          {earlier.length > 0 ? <SectionTape label="EARLIER" color="#c9daf2" tilt="1.5deg" /> : null}
          {earlier.map((n) => (
            <NotificationRow key={n.id} item={n} wasUnread={false} onOpen={(path) => router.push(path as never)} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

type Filter = "all" | "unread";

type Kind = "offer" | "meetup" | "review" | "comment" | "follow" | "expired" | "message" | "other";

function kindOf(n: NotificationItem): Kind {
  const ty = n.type;
  if (ty === "LISTING_EXPIRED" || ty.includes("EXPIRED")) return "expired";
  if (ty === "TRADE_REQUEST" || ty.includes("OFFER")) return "offer";
  if (ty.startsWith("MEETUP_") || ty.startsWith("TRADE_")) return "meetup";
  if (ty.includes("REVIEW")) return "review";
  if (ty.startsWith("FOLLOW_")) return "follow";
  if (ty === "NEW_MESSAGE") return "message";
  if (n.entityType === "item" || ty.includes("COMMENT")) return "comment";
  return "other";
}

const BADGE: Record<Kind, string> = {
  offer: rd.green,
  meetup: rd.check,
  review: "#e2a91b",
  comment: rd.muted,
  follow: "#7b4fc4",
  expired: rd.red,
  message: rd.green,
  other: rd.muted,
};

/** New rows sit on a card tinted by kind, under a red pin (board 2, 3 Dec 2026). */
const CARD_NEW: Record<Kind, string> = {
  offer: NOTE,
  meetup: "#eaf2fd",
  review: "#fdeeea",
  comment: rd.white,
  follow: "#f4ecfb",
  expired: NOTE,
  message: rd.white,
  other: rd.white,
};

/** "NEW" and "EARLIER" as strips of washi tape. */
function SectionTape({ label, color, tilt }: { label: string; color: string; tilt: string }) {
  return (
    <View style={st.sectionRow}>
      <View style={[st.tape, { backgroundColor: color, transform: [{ rotate: tilt }] }]}>
        <Text style={st.tapeText} accessibilityRole="header">
          {label}
        </Text>
      </View>
    </View>
  );
}

const TINTS = ["#e7d3f5", "#f6d35a", "#cfe3c8", "#fde2d4", "#f4efe4"];

/** "2h", "Yesterday", "3 days ago". */
function when(iso: string): string {
  const then = Date.parse(iso);
  const d = Math.floor((Date.now() - then) / 86_400_000);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  if (then >= start.getTime()) return relativeShort(iso).replace(/ ago$/, "");
  if (then >= start.getTime() - 86_400_000) return "Yesterday";
  if (d < 28) return `${Math.max(2, d)} days ago`;
  return relativeShort(iso);
}

function NotificationSkeleton() {
  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: 30 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Hairline />
      {Array.from({ length: 5 }, (_, index) => (
        <View key={index}>
          <View
            style={{
              minHeight: 82,
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingHorizontal: offerSpace.screenX,
              paddingVertical: 14,
            }}
          >
            <View
              style={{
                width: offerSize.tradeRow.thumb,
                height: offerSize.tradeRow.thumb,
                borderRadius: offerSize.tradeRow.thumb / 2,
                backgroundColor: offerColor.sunk,
              }}
            />
            <View style={{ flex: 1, minWidth: 0, gap: 7 }}>
              <SkeletonLine width="88%" height={14} />
              <SkeletonLine width="64%" height={14} />
              <SkeletonLine width="24%" height={10} />
            </View>
            <View style={{ width: 8 }} />
          </View>
          <Hairline />
        </View>
      ))}
    </ScrollView>
  );
}

function SkeletonLine({
  width,
  height,
}: {
  width: `${number}%`;
  height: number;
}) {
  return (
    <View
      style={{
        width,
        height,
        borderRadius: height / 2,
        backgroundColor: offerColor.sunk,
      }}
    />
  );
}

/**
 * One row.
 *
 * NOT TAPPABLE WHEN THERE IS NOWHERE TO GO. `notificationTarget()` returns null
 * for a row this client has no screen for — a resolved report, a pre-v1 row whose
 * entityId was never recorded — and such a row is drawn as plain text with no
 * chevron and no press feedback. A control that responds to a tap by doing
 * nothing is the same broken promise as the bell that led here.
 */
function NotificationRow({
  item,
  wasUnread,
  onOpen,
}: {
  item: NotificationItem;
  wasUnread: boolean;
  onOpen: (path: string) => void;
}) {
  const target = notificationTarget(item);
  const name = item.actor?.name?.trim() || null;
  const kind = kindOf(item);
  const [later, setLater] = useState(false);
  const rest = name && item.message.startsWith(name) ? item.message.slice(name.length).trimStart() : item.message;
  const line = name ? `${name} ${rest}` : rest;

  const card = wasUnread ? CARD_NEW[kind] : rd.white;
  const actions =
    kind === "expired" && item.entityId ? (
      <View style={st.actions}>
        <RelistButton itemId={item.entityId} cutFrom={card} />
        <RemoveButton itemId={item.entityId} cutFrom={card} />
      </View>
    ) : kind === "offer" && wasUnread && target && !later ? (
      <View style={st.actions}>
        <Ticket label="See offer" onPress={() => onOpen(target)} height={40} cutFrom={card} style={st.ticket} textStyle={st.ticketText} />
        <Ticket label="Later" tone="white" onPress={() => setLater(true)} height={40} cutFrom={card} style={st.ticket} textStyle={st.ticketText} />
      </View>
    ) : null;

  const body = (
    <View style={[st.row, { backgroundColor: card }]}>
      {wasUnread ? <View style={st.pin} /> : null}
      <RowPicture item={item} kind={kind} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.line} numberOfLines={target ? 3 : undefined}>
          {name ? <Text style={st.b}>{name}</Text> : null}
          {name ? ` ${rest}` : rest}
        </Text>
        <Text style={[st.time, wasUnread && st.timeNew]}>{when(item.createdAt)}</Text>
        {actions}
      </View>
    </View>
  );

  if (!target) {
    return (
      <View accessible={!actions} accessibilityRole="text" accessibilityLabel={wasUnread ? `Unread. ${line}` : line}>
        {body}
      </View>
    );
  }

  return (
    <Tappable
      onPress={() => onOpen(target)}
      accessibilityRole="button"
      accessibilityLabel={wasUnread ? `Unread. ${line}` : line}
      pressedStyle={{ opacity: 0.85 }}
    >
      {body}
    </Tappable>
  );
}

/** The face (or shop logo, or Chiggy for the system), and what kind of thing happened. */
function RowPicture({ item, kind }: { item: NotificationItem; kind: Kind }) {
  let image: string | null = null;
  let letter: string | null = null;
  if (item.org) {
    image = orgLogoUrl(item.org.logoUrl);
    letter = item.org.name.charAt(0);
  } else if (item.actor) {
    image = item.actor.avatar;
    letter = (item.actor.name ?? "?").trim().charAt(0);
  }
  const tint = TINTS[(letter?.charCodeAt(0) ?? 0) % TINTS.length];
  return (
    <View style={st.pic}>
      {image ? (
        <Image source={{ uri: sizedImage(image, "thumb") }} contentFit="cover" style={st.face} />
      ) : letter ? (
        <View style={[st.face, { backgroundColor: tint }]}>
          <Text style={st.faceText}>{letter.toUpperCase()}</Text>
        </View>
      ) : (
        <View style={[st.face, { backgroundColor: "#f4f1e8", justifyContent: "flex-end" }]}>
          <Image source={MASCOT.box} contentFit="contain" style={{ width: 50, height: 50 }} accessible={false} />
        </View>
      )}
      <View style={[st.badge, { backgroundColor: BADGE[kind] }]}>
        <BadgeGlyph kind={kind} />
      </View>
    </View>
  );
}

function BadgeGlyph({ kind }: { kind: Kind }) {
  const p = { size: 12, stroke: 2.4, color: rd.white } as const;
  switch (kind) {
    case "offer":
      return <SwapIcon {...p} />;
    case "meetup":
      return <PinIcon {...p} />;
    case "review":
      return <StarIcon {...p} />;
    case "comment":
      return <CommentIcon {...p} />;
    case "follow":
      return <PersonIcon {...p} />;
    case "expired":
      return <RdClock size={12} color={rd.white} w={2.6} />;
    case "message":
      return <MessageIcon {...p} />;
    default:
      return <BellIcon {...p} />;
  }
}

function RelistButton({ itemId, cutFrom }: { itemId: string; cutFrom: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const relist = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const detail = await qc.fetchQuery({
        queryKey: itemKey(itemId),
        queryFn: () => apiV1<ItemDetailPayload>(`/api/v1/items/${encodeURIComponent(itemId)}`),
        staleTime: 0,
      });
      const { item, viewer } = detail.data;
      if (!viewer.isOwner || item.status !== "EXPIRED") {
        showDialog("Can't relist this", "This listing is no longer an expired listing of yours.");
        return;
      }
      await startRelist(item, () => router.push("/post-item"));
    } catch (e) {
      showDialog(
        "Can't relist this",
        e instanceof ApiError && e.status === 404 ? "This listing no longer exists." : "Something went wrong. Please try again.",
        [{ text: "Got it" }],
        { pose: "worry" },
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Ticket label="Relist" busy={busy} onPress={() => void relist()} height={40} cutFrom={cutFrom} style={st.ticket} textStyle={st.ticketText} />
  );
}

/** Board 4d's Remove: deletes the expired listing for good, after asking. */
function RemoveButton({ itemId, cutFrom }: { itemId: string; cutFrom: string }) {
  const del = useDeleteItem();
  const [gone, setGone] = useState(false);
  if (gone) return <Text style={[st.time, { alignSelf: "center" }]}>Removed</Text>;
  const remove = () =>
    showDialog("Remove this listing?", "It's deleted for good. You can still post it again later.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          del.mutate(itemId, {
            onSuccess: () => setGone(true),
            onError: () => showDialog("Couldn't remove it", "Check your connection and try again.", [{ text: "Got it" }], { pose: "worry" }),
          }),
      },
    ]);
  return (
    <Ticket
      label="Remove"
      tone="white"
      busy={del.isPending}
      onPress={remove}
      height={40}
      cutFrom={cutFrom}
      style={st.ticket}
      textStyle={st.ticketText}
      accessibilityLabel="Remove listing"
    />
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  head: { flexDirection: "row", alignItems: "center", gap: 4, paddingTop: 8, paddingBottom: 4, paddingLeft: 4, paddingRight: 16 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  h1: { flex: 1, fontFamily: rf.display, fontSize: 24, color: rd.ink },
  markAll: { fontFamily: rf.bold, fontSize: 13.5, color: rd.green, textDecorationLine: "underline" },
  cheer: { flexDirection: "row", alignItems: "center", gap: 2 },
  cheerText: { fontFamily: rf.bold, fontSize: 12.5, color: "#c8361d", transform: [{ rotate: "-4deg" }] },
  cheerMascot: { width: 54, height: 54 },
  chips: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 6 },
  chip: { backgroundColor: rd.white, borderRadius: 8, padding: 3, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  chipOn: { backgroundColor: rd.yellow },
  chipDash: { borderWidth: 1.5, borderStyle: "dashed", borderColor: "#d9cfb8", borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 },
  chipDashOn: { borderColor: "rgba(122,90,0,0.5)" },
  chipText: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  sectionRow: { flexDirection: "row", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  tape: { paddingHorizontal: 12, paddingVertical: 3, opacity: 0.95 },
  tapeText: { fontFamily: rf.bold, fontSize: 11.5, letterSpacing: 1.5, color: rd.ink2 },
  row: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginHorizontal: 14,
    marginBottom: 10,
    borderRadius: 4,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  pin: {
    position: "absolute",
    top: -6,
    left: "50%",
    marginLeft: -6,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#e0533b",
    borderWidth: 1,
    borderColor: "#b23a24",
  },
  pic: { width: 52, height: 52 },
  face: { width: 52, height: 52, borderRadius: 26, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  faceText: { fontFamily: rf.bold, fontSize: 18, color: rd.ink },
  badge: {
    position: "absolute",
    right: -3,
    bottom: -3,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: rd.white,
    alignItems: "center",
    justifyContent: "center",
  },
  line: { fontFamily: rf.regular, fontSize: 14.5, lineHeight: 20, color: rd.ink },
  b: { fontFamily: rf.bold },
  time: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 2 },
  timeNew: { fontFamily: rf.bold, color: rd.green },
  actions: { flexDirection: "row", gap: 10, marginTop: 10 },
  ticket: { width: 112 },
  ticketText: { fontSize: 15 },
});
