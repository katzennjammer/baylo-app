import { includedIcon } from "../../src/lib/included";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "../../src/api/client";
import { PROFILE_ME_KEY, useProfileMe, usePublicProfile } from "../../src/api/profile";
import { useBrowse } from "../../src/api/browse";
import { RdBack, RdBookmark, RdClock, RdLock, RdShare, RdCheckBadge } from "../../src/components/market/glyphs";
import { rd, rf } from "../../src/theme/redesign";
import { listingArea } from "../../src/lib/listing-area";
import { formatCountdown } from "../../src/lib/perishable";
import { useReach } from "../../src/api/offer";
import { firstName, premium as premiumCopy, vip as vipCopy } from "../../src/components/offer/copy";
import {
  WhereYouStand,
  shouldShowWhereYouStand,
} from "../../src/components/offer/WhereYouStand";
import { bracketLabel, bracketOf, bracketsWord } from "../../src/lib/brackets";
import { openHubOnMap } from "../../src/lib/open-hub-map";
import { useHere } from "../../src/lib/listing-distance";
import { distanceKm, formatDistanceKm } from "../../src/lib/hub-distance";
import { bracketsBeyondReach, shelfMisses } from "../../src/lib/gap";
import { secondsLeft } from "../../src/lib/perishable";
import { useLiveDerived } from "../../src/lib/live-clock";
import { useRefetchOnFocus } from "../../src/lib/refetch-on-focus";
import { Splash } from "../../src/components/Splash";
import { useBlockUser, useDeleteItem, useItem, useReport } from "../../src/api/item";
import { useLike } from "../../src/api/social";
import {
  BlockIcon,
  ChevronLeftIcon,
  CommentIcon,
  FlagIcon,
  HeartIcon,
  PersonIcon,
  ShareIcon,
  WarningIcon,
} from "../../src/components/icons";
import { unitLabel } from "../../src/post/state";
import { startRelist } from "../../src/post/relist";
import { NoticeDialog } from "../../src/components/NoticeDialog";
import { ReportReasonRows } from "../../src/components/ReportSheet";
import { SheetRow, SheetRows, SheetShell } from "../../src/components/sheet-ui";
import { EditListingSheet } from "../../src/components/home/EditListingSheet";
import { HubMap } from "../../src/components/map/HubMap";
import { MapErrorBoundary } from "../../src/components/map/MapErrorBoundary";
import { LISTING_PREVIEW_ZOOM_OUT } from "../../src/components/map/osm";
import { openDirections } from "../../src/components/map/directions";
import { BrowseError } from "../../src/components/marketplace/BrowseStates";
import { MascotEmptyState } from "../../src/components/MascotEmptyState";
import { PhotoCarousel } from "../../src/components/marketplace/PhotoCarousel";
import { CommentsSheet } from "../../src/components/home/CommentsSheet";
import { Tappable } from "../../src/components/Tappable";
import { PremiumTag } from "../../src/components/PremiumTag";
import { openPremium, type PremiumReason } from "../../src/lib/premium";
import { businessCategoryLabel } from "../../src/lib/business-category";
import {
  border,
  categoryTone,
  color,
  font,
  icon,
  radius,
  size,
  space,
  textStyle,
  type,
} from "../../src/theme/tokens";
import type { Item, SafeZoneHub } from "../../src/api/types";
import { showDialog } from "../../src/components/dialog";
import { listingUrl } from "../../src/lib/share";
import * as Clipboard from "expo-clipboard";
import { Ionicons } from "@expo/vector-icons";
import { ShareListingSheet } from "../../src/components/messages/ShareListingSheet";
import { sizedImage } from "../../src/media/image-url";
import { useQueryClient } from "@tanstack/react-query";
import { confirmRelist } from "../../src/api/relist";
import { offerHref } from "../../src/components/trades/present";
import { Highlight, MINT, NOTE, PAPER, Stamp, Ticket } from "../../src/components/paper-kit";
import { CONDITIONS, type Category } from "../../src/api/post";
import { FALLBACK_CATEGORY_ICON, HOME_CATEGORY_ICONS } from "../../src/components/home-redesign/category-icon-map";
import { aboutText } from "../../src/post/auto-description";

/**
 * The listing screen. Every listing opens here, whatever its kind: a person's
 * or a shop's, perishable or not, in reach or not, yours or someone else's.
 *
 * ONE REQUEST. /api/v1/items/[id] is a composite: the item, the owner with a
 * REAL trust tier, the Safe-Zone hubs, and everything an offer sheet would
 * need. Nothing on this screen issues a second fetch.
 *
 * ── LAYOUT (1 Oct 2026) ─────────────────────────────────────────────────────
 *
 *   Photo, full bleed, with round back / share / ⋯ buttons over it and page
 *   dots from the second photo. Report and Block live in the ⋯ menu, with the
 *   same handlers and confirmations they had as rows at the bottom.
 *
 *   The live CountdownPill (large), for perishables only. A standard listing
 *   has no pill and no gap: the title moves up.
 *
 *   Title, description, then the bracket with the viewer's distance to it
 *   ("within your reach" / "2 brackets above you", the Marketplace tile's
 *   rule), then condition · category · quantity as tags.
 *
 *   "Trades for": `wanted` (the owner's words) over `lookingForLabels` (the
 *   categories the matcher uses), in one card. Gone when both are empty.
 *
 *   The seller directly after, then "Ask a question" (the comments), then the
 *   Safe Zone. No like/comment count row: the heart is in the bottom bar.
 *
 *   A sticky bottom bar in place of the tab bar (TabBar hides itself on this
 *   route): the heart and "Send offer" for a visitor; the owner's own actions
 *   for the owner. The offer rules underneath it are unchanged -- see
 *   `BottomBar` for the order they are checked in.
 *
 * ── THE TRUST TIER IS THE SERVER'S OR IT IS NOTHING ─────────────────────────
 *
 * `resolveTier()` — the client-side approximation the feed and the grid fall
 * back to — is NOT used here. It reads `totalTrades`, a denormalised counter
 * that sits above the real completed count on live rows, and it cannot see
 * deferred-agreement defaults at all, so it reads HIGH for exactly the people
 * it matters most for. This is the screen where somebody decides whether to go
 * and meet a stranger in person, so when `trustTier` is null no tier is shown.
 *
 * ── THE MAP ─────────────────────────────────────────────────────────────────
 *
 * All 22 hub coordinates were confirmed by hand on 2026-08-29, so the pins
 * mean something. The preview opens two levels wider than the full map would
 * (LISTING_PREVIEW_ZOOM_OUT) and takes no gestures: one tap opens the full map.
 * The hub rows stay under it -- a pin gets two people to the same building,
 * the LANDMARK gets them to the same spot inside it. Each active hub has a
 * "Directions" link to the phone's own maps app, at the hub's coordinates.
 *
 * THE SELLER'S OWN PICKUP POINT IS NOT RENDERED AT ALL. `item.pickup` arrives
 * coarsened to ~1 km for anyone who is not the owner or an accepted
 * counterparty, and even coarsened it is a claim about where somebody lives.
 * The hub coordinate is the only location this screen puts anywhere.
 */
export default function ItemDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, comments } = useLocalSearchParams<{ id?: string; comments?: string }>();
  const { data, isPending, isError, error, refetch, isFetching } = useItem(id);
  // "More from Marco" and "Similar near you" (board 3b). Both are reads the
  // app already makes: the owner's public profile and a browse by category.
  const ownerProfile = usePublicProfile(data && !data.viewer.isOwner ? data.item.owner.id : undefined);
  const similarQuery = useBrowse({ categories: data ? [data.item.category] : undefined });
  const qc = useQueryClient();
  useRefetchOnFocus(refetch);

  /*
   * §7 of the offer spec, fetched HERE rather than below the early returns:
   * hooks must run in the same order on every render, and three of the branches
   * under this line return before the item exists.
   *
   * Both are the queries the marketplace grid already ran on the way in, so
   * arriving from a tile costs nothing — TanStack dedupes by key. Arriving by
   * deep link, it is one extra request for the viewer's own shelf.
   */
  const { reach } = useReach();
  const me = useProfileMe().data;
  /**
   * The item §10.8's paragraph names by title. Highest AVAILABLE, per §7.1.
   * Null for an empty shelf — which is NOT a reason to skip the insert: the
   * reach is then §7.1's floor and the grid greys against it, so the insert
   * draws its empty-shelf variant instead. See the WhereYouStand header.
   */
  const highestItem = (me?.items ?? []).reduce<Item | null>(
    (best, row) =>
      row.status === "AVAILABLE" &&
      !row.hiddenByModerator &&
      row.valueLeaves !== null &&
      (best === null || row.valueLeaves > (best.valueLeaves ?? 0))
        ? row
        : best,
    null,
  );

  /**
   * Whether a perishable's window has run out, by the live clock or by the
   * server's flag. Re-renders this screen once, when it flips -- the pill does
   * the per-second work.
   */
  const perishable = data?.item.perishable ?? null;
  const ended = useLiveDerived(
    (now) => perishable !== null && (perishable.expired || secondsLeft(perishable.expiresAt, now) <= 0),
    perishable !== null && !perishable.expired,
  );

  const report = useReport();
  const block = useBlockUser();
  const remove = useDeleteItem();
  const [acted, setActed] = useState<"reported" | "blocked" | null>(null);
  const [reachDialogOpen, setReachDialogOpen] = useState(false);
  /**
   * The ⋯ menu, and which panel of it is showing. The report reasons are a
   * PANEL of the menu, not a second modal over it -- see SheetShell's note on
   * `onBack`. The reasons themselves are ReportReasonRows: never an Alert,
   * which on Android silently drops every button past the third.
   */
  const [menu, setMenu] = useState<null | "menu" | "report">(null);
  const [copied, setCopied] = useState(false);
  const [sendingToChat, setSendingToChat] = useState(false);
  const [editing, setEditing] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(comments === "1");
  const [barHeight, setBarHeight] = useState<number>(size.detail.actionButton + space.detail.actionBarY * 2);
  const { mutate: like } = useLike();

  /*
   * THE STATUS BAR OVER A SCROLLING PHOTO. The page draws under the status
   * bar so the photo can run to the top edge; once the photo has scrolled
   * away, text would slide under the clock. So a surface-coloured backdrop
   * fades in behind the status bar over the last 48 px of the photo, and the
   * status bar's own icons switch from light (over the photo, with a top
   * scrim) to dark (over the page). Set only while this screen is focused:
   * expo-status-bar keeps a stack, and a hidden tab must not hold it.
   */
  const { width: screenWidth } = useWindowDimensions();
  // Board 3: a 330 photo; a food listing's is 200 so the countdown is in view.
  const photoHeight = data?.item.perishable ? 200 : 330;
  const scrollY = useRef(new Animated.Value(0)).current;
  const fadeEnd = Math.max(1, photoHeight - insets.top);
  const backdropOpacity = scrollY.interpolate({
    inputRange: [Math.max(0, fadeEnd - 48), fadeEnd],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const [overPhoto, setOverPhoto] = useState(true);
  useEffect(() => {
    const id = scrollY.addListener(({ value }) => setOverPhoto(value < fadeEnd - 24));
    return () => scrollY.removeListener(id);
  }, [scrollY, fadeEnd]);
  const focused = useIsFocused();

  const apiError = error instanceof ApiError ? error : null;

  // Same rule as every other screen: a 401 means the interceptor has already
  // given up and cleared the session, so the group guard is about to swap in
  // the login screen. An error card would flash for one frame.
  if (isError && apiError?.code === "UNAUTHENTICATED") {
    return <Splash waitingOn="Signing you back in" />;
  }

  if (!id) {
    return (
      <View style={s.screen}>
        <BackRow onPress={() => router.back()} />
        <BrowseError
          headline="Could not open this listing"
          message="No item was named in that link."
          onRetry={() => router.back()}
        />
      </View>
    );
  }

  if (isPending) {
    return (
      <View style={s.screen}>
        <BackRow onPress={() => router.back()} />
        <DetailSkeleton />
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View style={s.screen}>
        <BackRow onPress={() => router.back()} />
        {apiError?.code === "NOT_FOUND" ? (
          // Gone for good (traded, removed or taken down), so "Try again" was
          // the wrong button: the way on is back. Reached from a review's
          // traded item, too, once that item has changed hands.
          <View style={{ flex: 1, justifyContent: "center", paddingBottom: 80 }}>
            <MascotEmptyState
              pose="worry"
              size={120}
              title="Listing unavailable"
              message="This listing is no longer available. It may have been traded, removed by its owner, or taken down."
              action={{ label: "Go back", onPress: () => router.back() }}
            />
          </View>
        ) : <BrowseError
          headline={
            apiError?.code === "NOT_FOUND" ? "Listing unavailable" : "Could not open this listing"
          }
          message={
            apiError?.code === "NOT_FOUND"
              ? "This listing is no longer available. It may have been traded, removed by its owner, or taken down."
              : (apiError?.message ??
                "Check your mobile data or Wi-Fi and try again. Nothing you posted was lost.")
          }
          onRetry={refetch}
        />}
      </View>
    );
  }

  const { item, viewer, review } = data;
  const hubs = item.safeZones ?? [];
  const own = viewer.isOwner;

  /**
   * THE LOCK WINS OVER THE INSERT. `Where you stand` ends "you can send an
   * offer regardless", and the premium lock says you cannot; drawing both
   * would put a contradiction on one screen. Precedence on this screen, top
   * to bottom: owner / unavailable → premium lock → tier cap (the composer's)
   * → out-of-reach, which is advisory. The server applies the same order in
   * `enforceInitiateTrade()`.
   */
  // "vip" locks the control too (bracket 9+, which Premium does not open).
  const locked = viewer.offerLock !== null;
  // SHOP MODE (16 Nov 2026): an offer from here is the SHOP's, so the shelf
  // is the shop's items (the server's `tradeableItems`, with values), not
  // the person's. The person's reach and "where you stand" do not apply.
  const asShop = !!viewer.sendingAs?.shop;
  const showReach = !asShop && !locked && shouldShowWhereYouStand(item.valueLeaves, reach);
  const outOfReach =
    !asShop && !locked && item.valueLeaves !== null && reach !== null && bracketOf(item.valueLeaves) > reach;
  /**
   * THE RULE, NOT THE REACH. The reach is the upper edge — one bracket above
   * the best item — and the grid greys against it. But an offer may also be
   * one bracket BELOW the listing, so the real test for "can this person
   * offer on this at all" is whether ANY item on their shelf is within a
   * bracket of it, in either direction. `shelfMisses()` answers that and says
   * which way it missed, so the notice can name the actual reason.
   */
  const listingBracket = item.valueLeaves !== null ? bracketOf(item.valueLeaves) : null;
  const shelfValues = asShop
    ? viewer.tradeableItems.map((row) => row.valueLeaves ?? null)
    : (me?.items ?? [])
        .filter((row) => row.status === "AVAILABLE" && !row.hiddenByModerator)
        .map((row) => row.valueLeaves);
  const misses = listingBracket !== null && me ? shelfMisses(shelfValues, listingBracket) : null;
  const cannotOffer = !locked && listingBracket !== null && (outOfReach || misses !== null);
  const reachInsert =
    showReach && me ? (
      <WhereYouStand
        listingValue={item.valueLeaves as number}
        highestItem={
          highestItem && highestItem.valueLeaves !== null
            ? { title: highestItem.title, valueLeaves: highestItem.valueLeaves }
            : null
        }
        reach={reach as number}
      />
    ) : null;

  /**
   * The Marketplace tile's distance line, beside the bracket: strictly
   * greater is out of reach; in the reach bracket is in reach. Nothing while
   * the reach is loading (null is not zero), for an unvalued listing, or on
   * your own.
   */
  const beyond =
    !own && reach != null && item.valueLeaves !== null
      ? bracketsBeyondReach(item.valueLeaves, reach)
      : null;
  const amount = item.perishable ? perishableAmount(item.perishable) : null;
  const wanted = item.wanted?.trim() ?? "";
  const condIndex = CONDITIONS.findIndex((c) => c.value === item.condition);
  const condition = condIndex >= 0 ? CONDITIONS[condIndex]! : null;
  const own_words = aboutText(item.description, item.title);

  /**
   * A reason was picked. The menu stays up while the request is in flight —
   * SheetShell swaps its Cancel for a spinner — and comes down on either
   * outcome, because both of them are answered by a dialog.
   */
  const onPickReason = (category: string) => {
    report.mutate(
      { targetType: "listing", targetId: item.id, category },
      {
        onSuccess: () => {
          setMenu(null);
          setActed("reported");
          showDialog(
            "Thanks — that is with a moderator",
            "They review every report and will let you know the outcome.",
          );
        },
        onError: (e) => {
          setMenu(null);
          showDialog(
            // A 409 is not a failure: it means this reporter already has an
            // open report against this listing. Saying "already reported" is
            // the truthful answer and stops them retrying.
            e instanceof ApiError && e.code === "CONFLICT"
              ? "Already reported"
              : "Could not send that report",
            e instanceof ApiError ? e.message : "Something went wrong. Please try again.",
          );
        },
      },
    );
  };

  // The confirmation is the themed dialog, which stacks over the open menu.
  const onBlock = () => {
    showDialog(
      `Block ${item.owner.name}?`,
      "You will not see each other's listings and neither of you can message the other. " +
        "Trades already in progress are not cancelled — a block cannot undo a handover " +
        "that has already happened.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Block",
          style: "destructive",
          onPress: () =>
            block.mutate(item.owner.id, {
              onSuccess: () => {
                setMenu(null);
                setActed("blocked");
                // The listing is now invisible to this viewer, so staying on it
                // would show something the rest of the app has just hidden.
                router.back();
              },
              onError: (e) => {
                setMenu(null);
                showDialog(
                  "Could not block",
                  e instanceof ApiError ? e.message : "Something went wrong.",
                );
              },
            }),
        },
      ],
    );
  };

  // Board 3c: one sheet for Messages and for outside Baylo (src/lib/share.ts
  // still makes the link; "More" there opens the OS sheet).
  const onShare = () => setSendingToChat(true);

  // ── Board 3 / 3b / 2f / 2g / 3d, from here down (redesign phase 2) ──────
  const area = listingArea(item);
  const ownerFirst = firstName(item.owner.org ? item.owner.org.name : item.owner.name);
  const noFee =
    listingBracket !== null &&
    shelfValues.some((v) => v !== null && v !== undefined && bracketOf(v) === listingBracket);
  const reachText = own
    ? item.valueLeaves !== null
      ? `Your listing · ${item.valueLeaves.toLocaleString("en-US")} Leaves`
      : "Your listing"
    : locked
      ? viewer.offerLock === "vip"
        ? "VIP bracket"
        : "Premium bracket"
      : beyond === null
        ? null
        : beyond === 0
          ? noFee
            ? "within reach · no bridging fee"
            : "within reach"
          : `${bracketsWord(beyond)} above you`;
  const subLine = [
    item.perishable ? "Food" : null,
    amount,
    reachText,
  ]
    .filter(Boolean)
    .join(" · ");
  const subLineCased = subLine ? subLine.charAt(0).toUpperCase() + subLine.slice(1) : "";
  const placedLine = item.perishable
    ? `${own ? "Your listing · posted" : "Posted"} ${clockTime(item.createdAt)}${area ? ` in ${area}` : ""}`
    : `Listed ${ago(item.createdAt)}${area ? ` in ${area}` : ""}`;
  const moreFromOwner = (ownerProfile.data?.items ?? []).filter(
    (row) => row.id !== item.id && row.status === "AVAILABLE",
  );
  const similar = similarQuery.items.filter((row) => row.id !== item.id && row.owner.id !== item.owner.id).slice(0, 2);
  const lockKind = viewer.offerLock ?? "premium";
  const openMessage = () =>
    router.push({
      pathname: "/messages/thread",
      params: { partner: item.owner.id, partnerName: item.owner.org?.name ?? item.owner.name, partnerAvatar: item.owner.avatar ?? "" },
    });

  return (
    <View style={s.screen}>
      {focused ? <StatusBar style={overPhoto ? "light" : "dark"} /> : null}

      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: barHeight + 16 }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
        })}
        scrollEventThrottle={16}
      >
        <View>
          <View style={item.perishable && ended ? { opacity: 0.6 } : undefined}>
            <PhotoCarousel
              images={item.images}
              title={item.title}
              counter={item.images.length > 1}
              counterAt="bottom"
              aspectRatio={screenWidth / photoHeight}
              hairline={false}
              bottomInset={18}
            />
          </View>

          {/* Only enough shade for the clock to read on a white photo. */}
          <LinearGradient
            colors={["rgba(18,20,15,0.35)", "rgba(18,20,15,0)"]}
            style={[s.photoScrim, { height: insets.top + 24 }]}
            pointerEvents="none"
          />

          <View style={[s.photoButtons, { top: insets.top + 14 }]} pointerEvents="box-none">
            <PhotoButton label="Go back" onPress={() => router.back()}>
              <RdBack size={20} color={rd.ink} />
            </PhotoButton>
            <View style={s.photoButtonsRight} pointerEvents="box-none">
              <PhotoButton label="Share" onPress={onShare}>
                <RdShare size={20} color={rd.ink} />
              </PhotoButton>
              {/* Report and Block act on someone else; the server refuses
                  both on your own listing, so there is no menu to open. */}
              {!own ? (
                <PhotoButton label="More options" onPress={() => setMenu("menu")}>
                  <Text style={s.dots}>···</Text>
                </PhotoButton>
              ) : null}
            </View>
          </View>

          {item.perishable ? (
            <View style={[s.timeBadge, ended && { backgroundColor: rd.ink }]} pointerEvents="none">
              <Text style={s.timeBadgeText}>{ended ? "Expired" : <LeftBadge expiresAt={item.perishable.expiresAt} />}</Text>
            </View>
          ) : null}
        </View>

        <View style={s.body}>
          {own && review ? (
            <Tappable
              onPress={() => router.push({ pathname: "/listing-review", params: { id: item.id } })}
              accessibilityRole="button"
              style={s.reviewBanner}
              pressedStyle={{ opacity: 0.85 }}
            >
              <Text style={[s.p, { flex: 1 }]}>
                {review.state === "hidden"
                  ? "Hidden by a moderator. Only you can see this."
                  : review.state === "waiting"
                    ? "Waiting for a value review. Only you can see this."
                    : "Value not approved. Only you can see this."}
              </Text>
              <Text style={[s.p, { color: rd.green, fontFamily: rf.bold }]}>What now?</Text>
            </Tappable>
          ) : null}

          <View>
            <Text style={s.h1}>{item.title}</Text>
            {listingBracket !== null || subLineCased ? (
              <View
                style={s.chipLine}
                accessible
                accessibilityRole="text"
                accessibilityLabel={[listingBracket !== null ? bracketLabel(listingBracket) : null, subLineCased].filter(Boolean).join(", ")}
              >
                {listingBracket !== null ? (
                  <View style={s.bracketChip}>
                    <Text style={s.bracketChipText}>
                      {locked ? `${bracketLabel(listingBracket)} · ${lockKind === "vip" ? "VIP" : "Premium"}` : bracketLabel(listingBracket)}
                    </Text>
                  </View>
                ) : null}
                {subLineCased ? (
                  <Text style={s.muted14} numberOfLines={2}>
                    {subLineCased}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <Text style={s.placed}>{placedLine}</Text>
            {item.similarPhotoPct ? (
              <Text
                style={s.placed}
                accessibilityLabel={`Photo check: ${item.similarPhotoPct} percent similar to another listing`}
              >
                {`Photo check: ${item.similarPhotoPct}% similar to another listing`}
              </Text>
            ) : null}
          </View>

          {/* Perishables: the live countdown, or what happened when it ran out. */}
          {item.perishable && !ended ? (
            <ClosingCard
              perishable={item.perishable}
              onEnd={item.perishable.expired ? undefined : () => void refetch()}
            />
          ) : null}
          {item.perishable && ended ? (
            <View style={s.endedCard}>
              <RdClock size={20} color={rd.muted} w={2.2} />
              <View style={{ flex: 1 }}>
                <Text style={s.cardTitle}>{`Expired ${ago(item.perishable.expiresAt)}`}</Text>
                <Text style={s.cardBody}>
                  {own
                    ? "It's hidden from Home and Market, and no one can offer on it."
                    : "This listing has ended, so no one can offer on it."}
                </Text>
              </View>
            </View>
          ) : null}

          {/* Board 3d: the lock explains and hides nothing. */}
          {!own && locked && listingBracket !== null ? (
            <View style={s.lockCard}>
              <View style={s.lockSquare}>
                <RdLock size={18} color={rd.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.lockTitle}>{lockKind === "vip" ? vipCopy.heading : premiumCopy.heading}</Text>
                <Text style={s.lockBody}>
                  {lockKind === "vip"
                    ? vipCopy.body(listingBracket, ownerFirst)
                    : `This listing is in ${bracketLabel(listingBracket)}. Nothing here is hidden: ${ownerFirst}'s listing stays in view, only proposing on it needs Premium.`}
                </Text>
              </View>
            </View>
          ) : null}

          {own && item.status === "OWNED" ? (
            <Text style={s.p}>You got this in a trade. Relist it to put it back on the market.</Text>
          ) : null}

          {!own ? reachInsert : null}

          {/* Details, design A (john, 3 Dec 2026): one taped card. Condition
              gets its own spot with the post flow's five steps; Comes with and
              Looking for are icon chips; "About this item" is the
              listing's description, minus the old template's list lines.
              No category label, and never the leaves value. */}
          <View style={s.detailsCard}>
            <View style={s.detailsTape} />
            <Highlight style={s.h2}>Details</Highlight>
            {item.perishable ? (
              <View style={s.details}>
                {amount ? <DetailRow label="Amount" value={amount} /> : null}
                <DetailRow
                  label="Trade within"
                  value={`${item.perishable.tradeWithinHours} hours${own || ended ? "" : ` (set by ${ownerFirst})`}`}
                />
              </View>
            ) : condition ? (
              <View>
                <Text style={s.kicker}>CONDITION</Text>
                <View style={s.condRow}>
                  <Stamp label={condition.label.toUpperCase()} size={12} rotate={-5} />
                  <Text style={s.condText}>{condition.description}.</Text>
                </View>
                <View style={s.condScale} accessible accessibilityLabel={`Condition: ${condition.label}, step ${condIndex + 1} of ${CONDITIONS.length}`}>
                  {CONDITIONS.map((c, i) => (
                    <View key={c.value} style={{ flex: 1, alignItems: "center", gap: 4 }}>
                      <View style={[s.condBar, i === condIndex && s.condBarOn]} />
                      <Text style={[s.condStep, i === condIndex && s.condStepOn]} numberOfLines={1}>{c.label}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            {item.included && item.included.length > 0 ? (
              <View>
                <Text style={s.kicker}>COMES WITH</Text>
                <View style={s.lookingForChips}>
                  {item.included.map((label) => (
                    <View key={label} style={s.includedChip}>
                      <Ionicons name={includedIcon(label)} size={16} color={rd.green} />
                      <Text style={s.lookingForChipText}>{label}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            {item.lookingFor.length > 0 || wanted ? (
              <View>
                <Text style={s.kicker}>LOOKING FOR</Text>
                {item.lookingFor.length > 0 ? (
                  <View style={s.lookingForChips}>
                    {item.lookingFor.map((code, i) => {
                      const Icon = HOME_CATEGORY_ICONS[code as Category] ?? FALLBACK_CATEGORY_ICON;
                      return (
                        <View key={code} style={s.wantChip}>
                          <Icon size={15} color={rd.muted} weight="bold" />
                          <Text style={s.lookingForChipText}>{item.lookingForLabels[i] ?? code}</Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
                {wanted ? <Text style={[s.p, { marginTop: 6 }]}>{wanted}</Text> : null}
              </View>
            ) : null}
            {own_words ? (
              <View>
                <Text style={s.kicker}>ABOUT THIS ITEM</Text>
                <View style={s.ownerSlip}>
                  <Text style={s.ownerText}>{own_words}</Text>
                </View>
              </View>
            ) : null}
          </View>

          {hubs.length > 0 ? (
            <View style={s.section}>
              <View style={s.sectionHead}>
                <Text style={s.h2}>Meet at a Safe Hub</Text>
                <Tappable onPress={() => openHubOnMap(router, hubs[0]!.id)} accessibilityRole="button" hitSlop={8}>
                  <Text style={s.link}>Open map</Text>
                </Tappable>
              </View>
              <Tappable
                onPress={() => openHubOnMap(router, hubs[0]!.id)}
                accessibilityRole="button"
                accessibilityLabel={`Open the map. ${hubs.length} safe ${hubs.length === 1 ? "hub" : "hubs"} for this listing: ${hubs.map((x) => x.name).join(", ")}.`}
                style={[s.mapPreview, { height: item.perishable ? 120 : 150 }]}
              >
                <MapErrorBoundary hubs={hubs} listHubs={false}>
                  <HubMap
                    hubs={hubs}
                    interactive={false}
                    zoomOut={LISTING_PREVIEW_ZOOM_OUT}
                    emptyMessage="No safe hub set for this listing."
                    style={s.mapSurface}
                  />
                </MapErrorBoundary>
              </Tappable>
              <View>
                {hubs.map((h, i) => (
                  <HubLine key={h.id} hub={h} n={i + 1} />
                ))}
              </View>
              {!own ? <Text style={s.small}>You pick one of these when you send your offer.</Text> : null}
            </View>
          ) : null}

          <OwnerLine
            owner={item.owner}
            onPress={() => router.push({ pathname: "/user", params: { id: item.owner.id } })}
          />

          <Tappable onPress={() => setCommentsOpen(true)} accessibilityRole="button" style={s.askRow} pressedStyle={{ opacity: 0.7 }}>
            <CommentIcon size={18} stroke={1.8} color={rd.green} />
            <Text style={s.link}>
              {own ? "See questions" : item.owner.org ? "Ask the shop a question" : `Ask ${ownerFirst} a question`}
            </Text>
          </Tappable>

          {!own && moreFromOwner.length > 0 ? (
            <View style={s.section}>
              <View style={s.sectionHead}>
                <Text style={s.h2}>{`More from ${ownerFirst}`}</Text>
                <Tappable onPress={() => router.push({ pathname: "/user", params: { id: item.owner.id } })} accessibilityRole="button" hitSlop={8}>
                  <Text style={s.link}>{`See all ${moreFromOwner.length}`}</Text>
                </Tappable>
              </View>
              <View style={s.three}>
                {moreFromOwner.slice(0, 3).map((row) => (
                  <MiniTile key={row.id} item={row} height={104} onPress={() => router.push({ pathname: "/item", params: { id: row.id } })} />
                ))}
              </View>
            </View>
          ) : null}

          {!own && similar.length > 0 ? (
            <View style={s.section}>
              <View style={s.sectionHead}>
                <Text style={s.h2}>Similar near you</Text>
                <Tappable
                  onPress={() =>
                    router.push({ pathname: "/(app)/marketplace", params: { category: item.category, applyAt: String(Date.now()) } })
                  }
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text style={s.link}>See all</Text>
                </Tappable>
              </View>
              <View style={s.two}>
                {similar.map((row) => (
                  <MiniTile key={row.id} item={row} height={110} withText onPress={() => router.push({ pathname: "/item", params: { id: row.id } })} />
                ))}
              </View>
            </View>
          ) : null}
        </View>
      </Animated.ScrollView>

      {/* Board 3b: once the photo scrolls away, a compact bar takes its place. */}
      <Animated.View
        pointerEvents={overPhoto ? "none" : "box-none"}
        style={[s.statusBackdrop, { paddingTop: insets.top, opacity: backdropOpacity }]}
      >
        <View style={s.scrolledBar}>
          <Tappable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back" style={s.scrolledButton}>
            <RdBack size={20} color={rd.ink} />
          </Tappable>
          {item.images[0] ? (
            <Image source={{ uri: sizedImage(item.images[0], "thumb") }} contentFit="cover" style={s.scrolledThumb} />
          ) : null}
          <Text style={s.scrolledTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <Tappable onPress={onShare} accessibilityRole="button" accessibilityLabel="Share" style={s.scrolledButton}>
            <RdShare size={20} color={rd.ink} />
          </Tappable>
        </View>
      </Animated.View>

      {!editing ? (
        <View
          style={[s.bar, { paddingBottom: 16 + insets.bottom }]}
          onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
        >
          <BottomBar
            own={own}
            available={item.status === "AVAILABLE" && !item.hiddenByModerator}
            status={item.status}
            action={viewer.action}
            canOffer={viewer.canOffer}
            ownAccount={viewer.ownAccount === true}
            checkingAvailability={isFetching}
            existingOfferId={viewer.existingOfferId}
            incomingOfferId={viewer.incomingOfferId ?? null}
            onSeeIncoming={(id) => router.push(offerHref(id) as never)}
            sendAs={{
              shopName: viewer.sendingAs?.shop ? viewer.sendingAs.name : null,
              shopVerified: viewer.sendingAs?.shop?.verified ?? true,
              otherAccount: viewer.otherAccountOffer?.name ?? null,
            }}
            ended={ended}
            lock={
              locked && item.valueLeaves !== null
                ? {
                    kind: lockKind,
                    bracket: bracketOf(item.valueLeaves),
                    owner: ownerFirst,
                    onPress: () => openPremium(router, lockKind, bracketOf(item.valueLeaves!)),
                  }
                : null
            }
            liked={item.stats.liked}
            onLike={() => like({ itemId: item.id, next: !item.stats.liked })}
            onMessage={openMessage}
            onEdit={() => setEditing(true)}
            onRelist={() => void startRelist(item, () => router.push("/post-item"))}
            onRelistOwned={() =>
              confirmRelist(item, () => {
                void refetch();
                void qc.invalidateQueries({ queryKey: PROFILE_ME_KEY });
              })
            }
            deleting={remove.isPending}
            onDelete={() =>
              showDialog("Remove this listing?", "It is removed from your profile for good.", [
                { text: "Keep it", style: "cancel" },
                {
                  text: "Remove",
                  style: "destructive",
                  onPress: () =>
                    remove.mutate(item.id, {
                      onSuccess: () => router.back(),
                      onError: () => showDialog("Could not remove that", "Check your connection and try again."),
                    }),
                },
              ])
            }
            onSeeOffers={() => router.push(`/listing-offers?id=${encodeURIComponent(item.id)}`)}
            onOffer={() => {
              // NOTHING POSTED YET. An offer swaps one of your own items, so
              // with none the real answer is "post one first".
              if (me && shelfValues.length === 0) {
                showDialog(
                  "Post an item first",
                  "An offer swaps one of your items for this one, and you haven't posted anything yet. " +
                    "Post an item, then come back and send your offer.",
                  [
                    { text: "Not now", style: "cancel" },
                    { text: "Post an item", onPress: () => router.push("/post-item") },
                  ],
                  { pose: "box" },
                );
                return;
              }
              if (cannotOffer) {
                setReachDialogOpen(true);
                return;
              }
              router.push({ pathname: "/offer", params: { itemId: item.id, title: item.title } });
            }}
          />
        </View>
      ) : null}

      {/*
        THE ONE-BRACKET RULE, STATED THE RIGHT WAY ROUND.

        An offer may be the same bracket as the listing, one below, or one
        above; what is not allowed is two or more apart, in either direction.
        So the sentence names the rule and then the direction this shelf
        missed in. `misses === null` with `outOfReach` true cannot happen (the
        reach is one above the best item, so anything past it is two above),
        but the fallback wording is still true if it ever did.
      */}
      <NoticeDialog
        visible={reachDialogOpen}
        title={
          misses === "below"
            ? "This item is below everything you have"
            : "This item is too far above your items"
        }
        body={
          listingBracket === null
            ? "This listing has no value yet, so there is no bracket to match it against."
            : misses === "below"
              ? `An offer can be the same bracket as the listing, one below, or one above. ` +
                `This listing is in ${bracketLabel(listingBracket)}, and everything you have posted ` +
                `is two or more brackets above it. Post something smaller, or find a listing nearer your own.`
              : `Trading for an item 2 or more brackets above your item isn't allowed — one bracket ` +
                `above at most. This listing is in ${bracketLabel(listingBracket)}. ` +
                `Trade for items closer to what you own to move your reach higher.`
        }
        icon={<WarningIcon size={24} stroke={2} color={color.forest} />}
        // The worried duck, centred above the title, like the app's other
        // refusals. The warning icon stays as the no-mascot fallback.
        pose="worry"
        onDismiss={() => setReachDialogOpen(false)}
      />

      {menu ? (
        <SheetShell
          // No title on the menu itself: the listing's row at the top already
          // says what these options are about.
          title={menu === "report" ? "Why are you reporting this listing?" : undefined}
          onBack={menu === "report" ? () => setMenu("menu") : undefined}
          onClose={() => setMenu(null)}
          busy={report.isPending || block.isPending}
        >
          {menu === "report" ? (
            <ReportReasonRows onPick={onPickReason} disabled={report.isPending} />
          ) : (
            <>
            {/* The listing this menu is about. */}
            <View style={s.menuHead}>
              <View style={s.menuThumb}>
                {item.images[0] ? <Image source={{ uri: sizedImage(item.images[0], "thumb") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.menuTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={s.menuSub} numberOfLines={1}>
                  {[firstName(item.owner.name), item.valueLeaves !== null ? bracketLabel(bracketOf(item.valueLeaves)) : null].filter(Boolean).join(" · ")}
                </Text>
              </View>
            </View>
            {/* One-tap actions first: share and save. Safety rows below. */}
            <View style={s.menuActions}>
              <MenuAction
                label="Share"
                onPress={() => {
                  setMenu(null);
                  onShare();
                }}
              >
                <ShareIcon size={22} stroke={1.9} color={color.ink} />
              </MenuAction>
              <MenuAction
                label={copied ? "Copied" : "Copy link"}
                onPress={() => {
                  const url = listingUrl(item.id);
                  if (!url) {
                    showDialog("No link yet", "This build has no Baylo web address set, so there is no link to copy.");
                    return;
                  }
                  void Clipboard.setStringAsync(url).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  });
                }}
              >
                <Ionicons name={copied ? "checkmark" : "link"} size={22} color={color.ink} />
              </MenuAction>
              <MenuAction label="Send in chat" onPress={() => { setMenu(null); setSendingToChat(true); }}>
                <Ionicons name="chatbubble-outline" size={21} color={color.ink} />
              </MenuAction>
              <MenuAction
                label={item.stats.liked ? "Saved" : "Save"}
                onPress={() => like({ itemId: item.id, next: !item.stats.liked })}
              >
                <HeartIcon liked={item.stats.liked} size={22} stroke={1.9} color={item.stats.liked ? color.like : color.ink} />
              </MenuAction>
            </View>
            <SheetRows>
              <SheetRow
                glyph={<PersonIcon size={icon.menuRow.size} stroke={icon.menuRow.stroke} color={color.inkSecondary} />}
                label={`View ${firstName(item.owner.name)}'s profile`}
                onPress={() => {
                  setMenu(null);
                  router.push({ pathname: "/user", params: { id: item.owner.id } });
                }}
              />
              <SheetRow
                glyph={<FlagIcon size={icon.menuRow.size} stroke={icon.menuRow.stroke} color={color.inkSecondary} />}
                label={acted === "reported" ? "Reported — a moderator will review it" : "Report this listing"}
                disabled={acted === "reported" || report.isPending}
                onPress={() => setMenu("report")}
              />
              <SheetRow
                glyph={<BlockIcon size={icon.menuRow.size} stroke={icon.menuRow.stroke} color={color.urgent} />}
                label={`Block ${item.owner.name}`}
                destructive
                disabled={block.isPending || acted === "blocked"}
                onPress={onBlock}
              />
            </SheetRows>
            </>
          )}
        </SheetShell>
      ) : null}
      {sendingToChat ? <ShareListingSheet item={item} onClose={() => setSendingToChat(false)} /> : null}
      <EditListingSheet
        item={editing ? item : null}
        onClose={() => setEditing(false)}
        onEditHubs={(listing) => {
          setEditing(false);
          router.push({ pathname: "/edit-hubs", params: { itemId: listing.id } });
        }}
      />
      <CommentsSheet item={commentsOpen ? item : null} onClose={() => setCommentsOpen(false)} />
    </View>
  );
}

/* ─────────────────────────────── pieces ─────────────────────────────── */

/** The plain back row, for the loading and error states that have no photo. */
function BackRow({ onPress }: { onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.backRow, { paddingTop: insets.top + 4 }]}>
      <Tappable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={s.back}
        pressedStyle={s.pressed}
      >
        <ChevronLeftIcon size={icon.back.size} stroke={icon.back.stroke} color={color.ink} />
      </Tappable>
    </View>
  );
}

/** A round button over the photo: the scrim and ink the photo badges use. */
/** A round action in the listing menu: icon in a soft circle, label under it. */
function MenuAction({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={s.menuAction}>
      <View style={s.menuActionCircle}>{children}</View>
      <Text style={[textStyle(type.gridMeta), s.menuActionLabel]}>{label}</Text>
    </Tappable>
  );
}

function PhotoButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={s.photoButton}
      pressedStyle={s.pressed}
      hitSlop={4}
    >
      {children}
    </Tappable>
  );
}

/** "1.5 kg", "3 pcs", "2 L" — or null when the owner gave no amount. */
function perishableAmount(p: NonNullable<Item["perishable"]>): string | null {
  if (p.quantity == null || !p.quantityUnit) return null;
  // The post flow's formatter, so the tag and the review screen agree. The wire
  // types the unit as a plain string; anything unknown is shown lowercased.
  const u = p.quantityUnit;
  const unit = u === "KG" || u === "PCS" || u === "LITERS" ? unitLabel(u) : u.toLowerCase();
  return `${p.quantity} ${unit}`;
}

/** "Juan dela Cruz" → "JD", "Sari-sari ni Nena" → "SN", "" → "?". */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = (words.length > 1 ? [words[0], words[words.length - 1]] : words).map((w) =>
    w.charAt(0).toUpperCase(),
  );
  return letters.join("") || "?";
}

/**
 * The phone's own maps app at the hub's coordinates, through the same helper
 * the map's hub card uses (`geo:`, then OpenStreetMap on the web). See
 * components/map/directions for why it tries the open instead of asking.
 */
async function directionsTo(hub: SafeZoneHub) {
  const outcome = await openDirections({ latitude: hub.latitude, longitude: hub.longitude, name: hub.name });
  if (outcome === "failed") {
    showDialog(
      "Could not open maps",
      "No maps app or browser is available on this phone.",
      [{ text: "Got it" }],
      { pose: "worry" },
    );
  }
}

/**
 * The sticky bar. Checked in this order, so each state is the first true one:
 *
 *   1. Your own listing: your action — Edit (Boost went with Featured boosts
 *      in schema v2) — or the inert "In trade" / "Traded". No heart, no offer.
 *   2. In trade / traded: said, inert. (Unchanged.)
 *   3. A perishable that has ended: "This listing has ended", inert.
 *   4. The premium / VIP lock: the lock line and its explanation, opening the
 *      Premium screen. (Unchanged: it says what is locked, never "Upgrade".)
 *   5. "Send offer", or "See your offer" when one is pending. An out-of-reach
 *      tap still opens the one-bracket notice instead of the composer.
 *
 * The heart sits beside 2–5.
 */
function BottomBar({
  own,
  available,
  status,
  action,
  canOffer,
  ownAccount,
  checkingAvailability,
  existingOfferId,
  incomingOfferId,
  onSeeIncoming,
  sendAs,
  ended,
  lock,
  liked,
  onLike,
  onMessage,
  onEdit,
  onRelist,
  onRelistOwned,
  onDelete,
  deleting,
  onSeeOffers,
  onOffer,
}: {
  own: boolean;
  available: boolean;
  status: string;
  action: "EDIT" | "SEND_OFFER" | "IN_TRADE" | "TRADED" | "UNAVAILABLE" | "RELIST";
  canOffer: boolean;
  /** The listing is another of the viewer's own accounts: say so. */
  ownAccount: boolean;
  checkingAvailability: boolean;
  existingOfferId: string | null;
  /** A live offer that puts THIS item up for one of the viewer's listings. */
  incomingOfferId: string | null;
  onSeeIncoming: (offerId: string) => void;
  /** Who an offer from here goes out as (shop mode, or another own account). */
  sendAs: { shopName: string | null; shopVerified: boolean; otherAccount: string | null };
  ended: boolean;
  lock: { kind: PremiumReason; bracket: number; owner: string; onPress: () => void } | null;
  liked: boolean;
  onLike: () => void;
  onMessage: () => void;
  onEdit: () => void;
  /** An ended perishable: start a NEW listing from it. */
  onRelist: () => void;
  /** An item you got in a trade (OWNED): put it back on the market. */
  onRelistOwned: () => void;
  /** An ended perishable: remove it for good. */
  onDelete: () => void;
  deleting: boolean;
  /** Your own listing: the offers inbox for it. */
  onSeeOffers: () => void;
  onOffer: () => void;
}) {
  // Board 3's pinned bar: [main action][Message][Save]. Every state below
  // swaps only the main action; Message and Save stay beside it.
  const inert = (label: string) => (
    <View style={[s.main, s.mainInert]} accessible accessibilityRole="text">
      <Text style={[s.mainText, { color: rd.muted }]} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
  // Ticket buttons (john, 3 Dec 2026): the main action is the yellow ticket,
  // Message and Edit the white one.
  const message = <Ticket label="Message" tone="white" height={52} onPress={onMessage} style={s.ticketSide} textStyle={s.ticketSideText} />;
  const save = (
    <Tappable
      onPress={onLike}
      accessibilityRole="button"
      accessibilityLabel={liked ? "Saved. Unsave" : "Save"}
      accessibilityState={{ selected: liked }}
      style={s.save}
      pressedStyle={s.pressed}
    >
      <RdBookmark size={20} color={rd.ink} filled={liked} />
    </Tappable>
  );
  const row = (main: React.ReactNode, note?: string) => (
    <View>
      <View style={s.barRow}>
        {main}
        {message}
        {save}
      </View>
      {note ? <Text style={s.barNote}>{note}</Text> : null}
    </View>
  );
  const green = (label: string, onPress: () => void, disabled = false) => (
    <Ticket label={label} onPress={onPress} disabled={disabled} height={52} style={{ flex: 1 }} textStyle={s.ticketMainText} />
  );

  if (own) {
    if (action === "RELIST" || status === "OWNED") {
      return <View style={s.barRow}>{green("Relist", onRelistOwned)}</View>;
    }
    if (action === "IN_TRADE" || action === "TRADED" || status === "IN_TRADE") {
      return <View style={s.barRow}>{inert(action === "IN_TRADE" ? "In trade" : "Traded")}</View>;
    }
    if (ended) {
      // Board 2g: your own expired food. Relist opens the post flow filled
      // in from it (a fresh listing, a fresh window); Remove deletes it.
      return (
        <View style={s.barRow}>
          {green("Relist", onRelist)}
          <Ticket label="Remove" tone="white" height={52} onPress={onDelete} busy={deleting} style={s.ticketSide} textStyle={[s.ticketSideText, { color: rd.red }]} />
        </View>
      );
    }
    return (
      <View style={s.barRow}>
        {green("See offers", onSeeOffers)}
        <Ticket label="Edit" tone="white" height={52} onPress={onEdit} accessibilityLabel="Edit listing" style={s.ticketSide} textStyle={s.ticketSideText} />
      </View>
    );
  }

  if (!available) {
    return row(
      inert(
        status === "IN_TRADE"
          ? "This item is in a trade"
          : status === "TRADED" || status === "SWAPPED"
            ? "This item has been traded"
            : "No longer available",
      ),
    );
  }
  if (checkingAvailability && action === "SEND_OFFER") return row(inert("Checking…"));
  if (ownAccount) return row(inert("Your own account"), "You can't offer to your own account.");
  if (!canOffer || action === "UNAVAILABLE") return row(inert("Not available"));
  if (ended) return row(inert("This listing has ended"));
  if (incomingOfferId && !existingOfferId) return row(green("See their offer", () => onSeeIncoming(incomingOfferId)));
  // The lock comes before the other-account notes: an account without
  // Premium can't offer here, whatever another of your accounts has sent.
  if (lock && !existingOfferId) {
    // Board 3d: the lock replaces Send offer. It never implies a purchase is
    // possible today; the Premium sheet says payments are not open yet.
    const c = lock.kind === "vip" ? vipCopy : premiumCopy;
    return row(
      <Tappable
        onPress={lock.onPress}
        accessibilityRole="button"
        accessibilityLabel={c.a11y(lock.bracket)}
        style={[s.main, s.mainDark]}
        pressedStyle={s.pressed}
      >
        <RdLock size={16} color={rd.yellow} w={2.4} />
        <Text style={[s.mainText, { flexShrink: 1, color: rd.white }]} numberOfLines={1}>
          {c.seeShort}
        </Text>
      </Tappable>,
    );
  }
  if (sendAs.shopName && !sendAs.shopVerified && !existingOfferId) {
    return row(
      inert(`Send offer as ${sendAs.shopName}`),
      "Only verified shops can send offers. Switch to your personal profile to send one.",
    );
  }
  if (sendAs.otherAccount && !existingOfferId) {
    return row(
      inert("Offer already sent"),
      `You already have an offer on this listing as ${sendAs.otherAccount}. Switch to ${sendAs.otherAccount} to see it.`,
    );
  }
  return row(
    green(
      existingOfferId ? "See your offer" : sendAs.shopName ? `Send offer as ${sendAs.shopName}` : "Send offer",
      onOffer,
      action !== "SEND_OFFER",
    ),
  );
}

/** "3 days ago", "2 hours ago", "just now". */
function ago(iso: string): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const s = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return "just now";
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"} ago`;
  if (s < 3600) return unit(Math.floor(s / 60), "minute");
  if (s < 86400) return unit(Math.floor(s / 3600), "hour");
  if (s < 86400 * 30) return unit(Math.floor(s / 86400), "day");
  if (s < 86400 * 365) return unit(Math.floor(s / (86400 * 30)), "month");
  return unit(Math.floor(s / (86400 * 365)), "year");
}

/** "5:12 PM" today; "Nov 28, 5:12 PM" before today. */
function clockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, "0");
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  const time = `${h}:${m} ${ampm}`;
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return time;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[d.getMonth()]} ${d.getDate()}, ${time}`;
}

/** The photo's red "47 min left" badge (board 2f), once a minute. */
function LeftBadge({ expiresAt }: { expiresAt: string }) {
  const minutes = useLiveDerived((now) => Math.ceil(secondsLeft(expiresAt, now) / 60));
  const label = minutes >= 60 ? `${Math.floor(minutes / 60)} h left` : `${Math.max(1, minutes)} min left`;
  return <Text style={s.timeBadgeText}>{label}</Text>;
}

/** Board 2f's countdown card: "Closes in 47:12", then it's gone. */
function ClosingCard({ perishable, onEnd }: { perishable: NonNullable<Item["perishable"]>; onEnd?: () => void }) {
  const left = useLiveDerived((now) => secondsLeft(perishable.expiresAt, now));
  const ranOut = useRef(false);
  useEffect(() => {
    if (left <= 0 && !ranOut.current) {
      ranOut.current = true;
      onEnd?.();
    }
  }, [left, onEnd]);
  const total = Math.max(1, perishable.tradeWithinHours * 3600);
  const pct = Math.max(0, Math.min(1, left / total));
  const clock = left >= 3600 ? formatCountdown(left).replace(/^0/, "") : formatCountdown(left).slice(3);
  return (
    <View style={s.closingCard} accessibilityLiveRegion="none">
      <View style={s.closingHead}>
        <RdClock size={18} color={rd.red} w={2.2} />
        <Text style={s.closingText}>{`Closes in ${clock}`}</Text>
        <Text style={s.closingNote}>then it&apos;s gone</Text>
      </View>
      <View style={s.closingTrack}>
        <View style={[s.closingFill, { width: `${Math.round(pct * 100)}%` }]} />
      </View>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.detailRow}>
      <Text style={s.detailLabel}>{label}</Text>
      <Text style={s.detailValue}>{value}</Text>
    </View>
  );
}

/**
 * One numbered hub under the map (board 3b). A hub that is no longer a Safe
 * Hub is struck through and gets no directions.
 */
function HubLine({ hub, n }: { hub: SafeZoneHub; n: number }) {
  // "2.1 km" from where the phone is, when it already knows (design gap 3b).
  const here = useHere();
  const km = here && hub.isActive ? formatDistanceKm(distanceKm(here.latitude, here.longitude, hub)) : null;
  return (
    <View style={s.hubLine}>
      <View style={[s.hubNum, !hub.isActive && { backgroundColor: rd.muted }]}>
        <Text style={s.hubNumText}>{n}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.hubName, !hub.isActive && s.struck]} numberOfLines={1}>
          {hub.name}
        </Text>
        <Text style={s.hubSub} numberOfLines={1}>
          {hub.isActive ? [km, hub.typeLabel, hub.landmark].filter(Boolean).join(" · ") : "No longer a Safe Hub, agree somewhere else"}
        </Text>
      </View>
      {hub.isActive ? (
        <Tappable onPress={() => void directionsTo(hub)} accessibilityRole="link" accessibilityLabel={`Directions to ${hub.name}`} hitSlop={8}>
          <Text style={s.hubGo}>Directions</Text>
        </Tappable>
      ) : null}
    </View>
  );
}

/** "Marco Dizon / Trusted · 14 trades · 4.9 rating / View profile". */
function OwnerLine({ owner, onPress }: { owner: Item["owner"]; onPress: () => void }) {
  const org = owner.org;
  const name = org ? org.name : owner.name;
  const photo = org ? org.logoUrl : owner.avatar;
  const tier = owner.trustTier ? owner.trustTier.replace(/ Trader$/, "") : null;
  const meta = org
    ? [businessCategoryLabel(org.businessCategory), org.verified ? "Verified shop" : null].filter(Boolean).join(" · ")
    : [
        tier,
        `${owner.totalTrades} ${owner.totalTrades === 1 ? "trade" : "trades"}`,
        owner.rating > 0 ? `${owner.rating.toFixed(1)} rating` : null,
      ]
        .filter(Boolean)
        .join(" · ");
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}. ${meta}. View profile.`} style={s.ownerLine} pressedStyle={s.pressed}>
      {photo ? (
        <Image source={{ uri: sizedImage(photo, "thumb") }} contentFit="cover" style={s.ownerAvatar} />
      ) : (
        <View style={[s.ownerAvatar, { backgroundColor: org ? "#f4efe4" : rd.yellow }]}>
          <Text style={s.ownerInitial}>{initials(name).charAt(0)}</Text>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Text style={s.ownerName} numberOfLines={1}>
            {name}
          </Text>
          {org?.verified ? <RdCheckBadge size={15} /> : null}
          {owner.premium ? <PremiumTag /> : null}
        </View>
        <Text style={s.ownerMeta} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <Text style={s.ownerLink}>View profile</Text>
    </Tappable>
  );
}

/** A small tile with its bracket on the photo ("B2"), for 3b's two shelves. */
function MiniTile({ item, height, withText, onPress }: { item: Item; height: number; withText?: boolean; onPress: () => void }) {
  const bracket = item.valueLeaves !== null ? bracketOf(item.valueLeaves) : null;
  const area = listingArea(item);
  return (
    <Tappable onPress={onPress} accessibilityRole="button" accessibilityLabel={item.title} style={{ flex: 1, gap: 3 }} pressedStyle={s.pressed}>
      <View style={[s.miniPhoto, { height }]}>
        {item.images[0] ? <Image source={{ uri: sizedImage(item.images[0], "card") }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        {bracket !== null ? (
          <View style={s.miniBadge}>
            <Text style={s.miniBadgeText}>{`B${bracket}`}</Text>
          </View>
        ) : null}
      </View>
      {withText ? (
        <>
          <Text style={s.miniTitle} numberOfLines={1}>
            {item.title}
          </Text>
          {area ? <Text style={s.miniMeta}>{area}</Text> : null}
        </>
      ) : null}
    </Tappable>
  );
}

function DetailSkeleton() {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={s.skeletonPhoto} />
      <View style={s.body}>
        <View style={[s.skeletonLine, { width: "80%", height: 22 }]} />
        <View style={[s.skeletonLine, { width: 90, height: 16, marginTop: 14 }]} />
        <View style={[s.skeletonLine, { width: 170, height: 26, marginTop: 16 }]} />
        <View style={[s.skeletonLine, { width: "100%", height: 56, marginTop: 22 }]} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PAPER },
  pressed: { opacity: 0.7 },

  backRow: { paddingHorizontal: space.screenXTight, paddingTop: 4 },
  back: {
    width: size.detail.backButton,
    height: size.detail.backButton,
    alignItems: "center",
    justifyContent: "center",
  },

  photoButtons: {
    position: "absolute",
    left: space.screenXTight,
    right: space.screenXTight,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  photoButtonsRight: { flexDirection: "row", gap: 8 },
  photoButton: {
    width: size.detail.overlayButton,
    height: size.detail.overlayButton,
    borderRadius: size.detail.overlayButton / 2,
    backgroundColor: rd.photoButton,
    alignItems: "center",
    justifyContent: "center",
  },
  // The kebab glyph is vertical; the photo's "more" is the horizontal ⋯.
  horizontal: { transform: [{ rotate: "90deg" }] },

  // Style C (3 Dec 2026): the paper slides up over the photo; each section is a white card.
  body: { marginTop: -18, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: PAPER, paddingHorizontal: 16, paddingTop: 18, gap: 12 },
  reviewBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    borderRadius: 10,
    backgroundColor: color.greenWash,
  },
  countdown: { marginBottom: space.detail.titleToLeaves },
  title: { color: color.ink },
  description: { color: color.inkSecondary, marginTop: 10 },

  bracketRow: {
    marginTop: space.detail.titleToLeaves + 4,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: size.leaves.gap,
    rowGap: 2,
  },
  reachLine: { color: color.inkSecondary },

  tags: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.card.chipGap,
    marginTop: space.detail.leavesToChips,
  },
  tag: {
    paddingHorizontal: space.chip.x,
    paddingVertical: space.chip.y,
    borderRadius: radius.chip,
    borderWidth: border.chip,
    borderColor: color.controlLine,
    backgroundColor: color.control,
  },

  /* The swap ticket: forest hairline, surface fill, a dashed seam. */
  ticket: {
    marginTop: space.detail.sectionY,
    flexDirection: "row",
    borderRadius: radius.hubRow,
    borderWidth: border.hairline,
    borderColor: color.forest,
    backgroundColor: color.surface,
  },
  ticketHalf: { flex: 1, padding: space.browse.tileBody + 2, gap: 3 },
  ticketLabel: { color: color.inkSecondary },
  ticketSub: { color: color.inkSecondary, marginTop: 1 },

  // Inside the seller card (4 Nov 2026): no hairlines of its own.
  seller: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.card.ownerGap,
    padding: 14,
  },
  avatar: {
    width: size.avatar.owner,
    height: size.avatar.owner,
    borderRadius: radius.ownerAvatar,
  },
  // A shop's mark, photo or monogram: square, so a wordmark keeps its corners.
  avatarSquare: { borderRadius: radius.chip },
  monogram: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: categoryTone.sand.bg,
  },
  sellerText: { flex: 1 },
  sellerNameRow: { flexDirection: "row", alignItems: "center", gap: space.card.nameToMeta + 1 },
  sellerName: { flexShrink: 1, color: color.ink },
  sellerMeta: { marginTop: space.card.nameToMeta, color: color.inkSecondary },

  askRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 40,
    alignSelf: "flex-start",
  },

  // A hairline above, not a box around.
  // Where you'd meet, compact (4 Nov 2026): each hub one white card.
  section: { backgroundColor: rd.white, borderRadius: 14, padding: 14, gap: 8, shadowColor: "#503c14", shadowOpacity: 0.07, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  meetAt: { color: color.inkSecondary },
  hubBlock: {
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: color.controlLine,
    backgroundColor: color.searchSurface,
  },
  bracketPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: color.ink,
  },
  detailsCard: { marginTop: 18, backgroundColor: rd.white, borderRadius: 4, padding: 14, paddingTop: 16, gap: 14, transform: [{ rotate: "-0.5deg" }], shadowColor: "#503c14", shadowOpacity: 0.12, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  detailsTape: { position: "absolute", top: -9, left: "42%", width: 56, height: 17, backgroundColor: "rgba(240,190,40,0.85)", transform: [{ rotate: "-3deg" }], zIndex: 2 },
  kicker: { fontFamily: rf.bold, fontSize: 11, letterSpacing: 1.3, color: rd.muted, marginBottom: 7 },
  condRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  condText: { flex: 1, fontFamily: rf.regular, fontSize: 13.5, lineHeight: 18, color: rd.ink2 },
  condScale: { flexDirection: "row", gap: 4, marginTop: 10 },
  condBar: { alignSelf: "stretch", height: 8, borderRadius: 4, backgroundColor: "#e7e0cf" },
  condBarOn: { backgroundColor: rd.green },
  condStep: { fontFamily: rf.regular, fontSize: 10.5, color: "#9a9e94" },
  condStepOn: { fontFamily: rf.bold, color: rd.ink },
  wantChip: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingLeft: 10, paddingRight: 12, borderRadius: 16, backgroundColor: rd.white, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#e0d3b8" },
  ownerSlip: { backgroundColor: NOTE, borderRadius: 2, paddingHorizontal: 12, paddingVertical: 10, transform: [{ rotate: "0.4deg" }] },
  ownerText: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink },
  lookingFor: { marginTop: 16, gap: 8 },
  lookingForTitle: { fontFamily: font.sansBold, fontSize: 13, letterSpacing: 0.4, color: color.inkSecondary },
  lookingForChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  lookingForChip: { height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: color.controlLineStrong, justifyContent: "center" },
  includedChip: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingLeft: 10, paddingRight: 12, borderRadius: 16, backgroundColor: MINT },
  lookingForChipText: { fontFamily: font.sansMedium, fontSize: 13, color: color.ink },
  sellerCard: { marginTop: 16, borderRadius: 18, borderWidth: 1, borderColor: color.controlLine, backgroundColor: color.searchSurface, overflow: "hidden" },
  askInCard: { alignSelf: "stretch", borderTopWidth: 1, borderTopColor: color.divider, paddingHorizontal: 14 },
  tierPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: color.control },
  tierPillText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5, color: color.ink },
  reachCard: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: color.greenWash,
  },
  menuHead: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: space.sheet.x, paddingTop: 12, paddingBottom: 18 },
  menuThumb: { width: 48, height: 48, borderRadius: 12, overflow: "hidden", backgroundColor: color.control },
  menuTitle: { fontFamily: font.sansBold, fontSize: 15, color: color.ink },
  menuSub: { fontFamily: font.sans, fontSize: 12, color: color.inkSecondary },
  menuActions: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space.sheet.x, paddingBottom: 18, marginBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.divider },
  menuAction: { alignItems: "center", gap: 6, minWidth: 60 },
  menuActionCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: color.control,
    alignItems: "center",
    justifyContent: "center",
  },
  menuActionLabel: { color: color.ink, fontWeight: "600" },
  hubName: { fontFamily: rf.semi, fontSize: 14.5, color: rd.ink },
  hubNote: { marginTop: space.detail.hubNameToLandmark, color: color.inkSecondary },
  struck: { textDecorationLine: "line-through" },

  /* 16:10 — wide enough to hold two hubs on opposite sides of the channel,
     short enough that the note above it stays on screen with it. */
  mapPreview: {
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: rd.line,
    backgroundColor: rd.field,
  },
  mapSurface: { flex: 1, borderRadius: 0 },

  hubFoot: {
    marginTop: space.detail.headingToBody + 2,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  hubType: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  directionsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: size.browse.chip,
    paddingHorizontal: size.browse.chipX,
    borderRadius: radius.trendingChip,
    borderWidth: border.chip,
    borderColor: color.forest,
  },

  photoScrim: { position: "absolute", top: 0, left: 0, right: 0 },
  scrolledBar: { flexDirection: "row", alignItems: "center", paddingVertical: 6, paddingHorizontal: 8, gap: 8 },
  scrolledButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  scrolledTitle: { flex: 1, fontFamily: rf.bold, fontSize: 15, color: rd.ink },
  statusBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 3,
    backgroundColor: PAPER,
  },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: PAPER,
  },
  barRow: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  // 54 square, bordered, white (4 Nov 2026), beside a 54-high Send offer.
  heart: {
    width: 54,
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.controlLineStrong,
    backgroundColor: color.searchSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  action: {
    flex: 1,
    minHeight: 54,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: color.green,
    alignItems: "center",
    justifyContent: "center",
  },
  actionPlain: { backgroundColor: color.searchSurface, borderWidth: 1, borderColor: color.controlLineStrong },
  actionInert: { backgroundColor: color.control },
  actionRow: { flexDirection: "row", gap: 8 },
  // Same 54 square as the heart, in the warm colour that only ever means
  // "this goes away".
  deleteSquare: {
    width: 54,
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.urgentLine,
    backgroundColor: color.searchSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLocked: { flexDirection: "row", gap: 8 },
  // Wraps to a second line at large text sizes rather than truncating beside
  // the heart; the bar measures itself, so the scroll padding follows.
  barLabel: { textAlign: "center", paddingVertical: 6 },
  lockedBody: { color: color.inkMuted, marginTop: 8 },
  lockedLink: { color: color.forest, fontFamily: font.sansSemi },

  skeletonPhoto: {
    width: "100%",
    aspectRatio: size.detail.photoAspect,
    backgroundColor: color.skeleton,
  },
  skeletonLine: { borderRadius: 4, backgroundColor: color.skeletonSoft },

  /* Phase 2 listing page (boards 3, 3b, 2f, 2g, 3d). */
  dots: { fontFamily: rf.bold, fontSize: 18, lineHeight: 20, color: rd.ink, letterSpacing: 1 },
  timeBadge: {
    position: "absolute",
    left: 12,
    bottom: 30,
    backgroundColor: rd.red,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  timeBadgeText: { fontFamily: rf.bold, fontSize: 12.5, color: rd.white },
  p: { fontFamily: rf.regular, fontSize: 14, lineHeight: 20, color: rd.ink2 },
  h1: { fontFamily: rf.display, fontSize: 24, lineHeight: 30, color: rd.ink },
  h2: { fontFamily: rf.display, fontSize: 17, lineHeight: 22, color: rd.ink },
  chipLine: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 6 },
  bracketChip: { backgroundColor: rd.yellow, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3, transform: [{ rotate: "-2deg" }] },
  bracketChipText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  muted14: { fontFamily: rf.regular, fontSize: 14, color: rd.muted, flexShrink: 1 },
  placed: { fontFamily: rf.regular, fontSize: 13, color: rd.muted, marginTop: 4 },
  closingCard: { borderWidth: 1.5, borderStyle: "dashed", borderColor: rd.redLine, backgroundColor: rd.white, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, gap: 8 },
  closingHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  closingText: { fontFamily: rf.bold, fontSize: 15, color: rd.red },
  closingNote: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  closingTrack: { height: 5, borderRadius: 3, backgroundColor: rd.redTrack, overflow: "hidden" },
  closingFill: { height: 5, borderRadius: 3, backgroundColor: rd.red },
  endedCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, backgroundColor: rd.ended, borderRadius: 12, padding: 12 },
  cardTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  cardBody: { fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: rd.ink2, marginTop: 2 },
  lockCard: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: "#fff3c4", borderRadius: 12, padding: 12, transform: [{ rotate: "-0.6deg" }] },
  lockSquare: { width: 36, height: 36, borderRadius: 10, backgroundColor: rd.yellow, alignItems: "center", justifyContent: "center" },
  lockTitle: { fontFamily: rf.bold, fontSize: 14.5, color: rd.ink },
  lockBody: { fontFamily: rf.regular, fontSize: 13, lineHeight: 18, color: rd.ink2, marginTop: 2 },
  details: { gap: 6 },
  detailRow: { flexDirection: "row", alignItems: "flex-start" },
  detailLabel: { width: 96, fontFamily: rf.regular, fontSize: 14, color: rd.muted },
  detailValue: { flex: 1, fontFamily: rf.medium, fontSize: 14, color: rd.ink },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { fontFamily: rf.semi, fontSize: 14, color: rd.green },
  small: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted },
  hubLine: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 8, marginTop: 6, borderRadius: 10, backgroundColor: "#fffdf6", borderWidth: 1.5, borderStyle: "dashed", borderColor: "#e0d3b8" },
  hubNum: { width: 34, height: 34, borderRadius: 6, backgroundColor: rd.green, alignItems: "center", justifyContent: "center" },
  hubNumText: { fontFamily: rf.display, fontSize: 16, color: rd.white },
  hubSub: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 1 },
  hubGo: { fontFamily: rf.semi, fontSize: 13.5, color: rd.green },
  ownerLine: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: rd.white, borderRadius: 14, padding: 12, shadowColor: "#503c14", shadowOpacity: 0.07, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  ownerAvatar: { width: 44, height: 44, borderRadius: 22, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  ownerInitial: { fontFamily: rf.bold, fontSize: 18, color: rd.ink },
  ownerName: { fontFamily: rf.bold, fontSize: 15, color: rd.ink, flexShrink: 1 },
  ownerMeta: { fontFamily: rf.regular, fontSize: 13, color: rd.muted, marginTop: 1 },
  ownerLink: { fontFamily: rf.bold, fontSize: 14, color: rd.green },
  three: { flexDirection: "row", gap: 8 },
  two: { flexDirection: "row", gap: 10 },
  miniPhoto: { borderRadius: 8, overflow: "hidden", backgroundColor: rd.field },
  miniBadge: { position: "absolute", left: 6, bottom: 6, backgroundColor: rd.scrimBadge, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  miniBadgeText: { fontFamily: rf.bold, fontSize: 11, color: rd.white },
  miniTitle: { fontFamily: rf.semi, fontSize: 14, color: rd.ink },
  miniMeta: { fontFamily: rf.regular, fontSize: 12, color: rd.muted },
  scrolledThumb: { width: 32, height: 32, borderRadius: 6, backgroundColor: rd.field },
  main: { flex: 1, minHeight: 52, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 12, backgroundColor: rd.yellow, alignItems: "center", justifyContent: "center" },
  mainInert: { backgroundColor: rd.control },
  mainDark: { backgroundColor: rd.ink, flexDirection: "row", gap: 8 },
  mainText: { fontFamily: rf.display, fontSize: 16, color: rd.ink, textAlign: "center" },
  save: { width: 52, minHeight: 52, borderRadius: 10, backgroundColor: rd.white, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#e0d3b8", alignItems: "center", justifyContent: "center" },
  ticketMainText: { fontSize: 16 },
  ticketSide: { paddingHorizontal: 26 },
  ticketSideText: { fontFamily: rf.bold, fontSize: 15 },
  barNote: { fontFamily: rf.regular, fontSize: 12.5, color: rd.muted, marginTop: 6 },
});
