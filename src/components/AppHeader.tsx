import { useRouter } from "expo-router";
import { useEffect } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";

import { ApiError } from "../api/client";
import { getActingOrgId } from "../api/org-context";
import { BellIcon, LeafIcon, MessageIcon, QuestIcon, SearchIcon } from "./icons";
import { Divider } from "./Divider";
import { OfflineBar } from "./home/OfflineBar";
import { formatBadge, formatLeaves } from "../lib/format";
import {
  border,
  breakpoint,
  color,
  icon,
  radius,
  size,
  space,
  textStyle,
  type,
} from "../theme/tokens";
import { useHome } from "../api/home";
import { useQuests } from "../api/quests";
import { subscribeToUserChannel } from "../api/pusher";
import { useSession } from "../auth/session";
import { tourTarget } from "../tutorial/store";

/**
 * The tab screens' bar (topTabs) is a little taller with bigger icons: with
 * the tab row gone it is the only thing at the top, and at 56 / 21 it read as
 * small on a phone (john, 30 Nov 2026). A bit bigger again in round 2
 * (icons 25, wordmark 26), still well under the wordmark.
 */
const TOP_ROW = 62;
const TOP_ICON = { size: 25, stroke: 2 } as const;

/**
 * The header on every tab: wordmark, Leaves balance, notifications, messages
 * (and Quests on three of them — see `showQuests` below).
 *
 * All four numbers come from useHome(), the SAME query the feed renders from.
 * That is the point of /api/v1/home being a composite endpoint — the viewer
 * block and the three unread counts ride along with the feed page, so the
 * header costs nothing. Calling the hook here does not issue a second request;
 * TanStack dedupes on the query key, and this component and the Home screen
 * share one.
 *
 * The consequence, and it is a real one: on tabs that are not Home, the numbers
 * are whatever the last /home fetch returned. They go stale until something
 * refetches it. That is the correct trade at this stage — the alternative is a
 * second polling endpoint for two integers — but it is why the balance is not
 * treated as authoritative anywhere a decision depends on it.
 *
 * MESSAGES IS A HEADER ICON rather than a bottom tab. A bottom tab spends a
 * fifth of the bar permanently, and the bar is for the places you go to do the
 * app's job — look at what is offered, list a thing, run a trade. Messages is
 * where you go when a trade is already happening, which is a notification-
 * shaped need rather than a destination-shaped one: as a header icon it keeps
 * its unread count visible from every tab and hands the freed slot to
 * Marketplace.
 *
 * GEOMETRY. The spec's 98 px is 44 of safe area + a 44 content row + 10 below
 * it. Only the last two are fixed here; the first is whatever the handset
 * actually reserves, which on Android is frequently 24 rather than 44. Pinning
 * it to 44 would paint 20 px of dead space above the wordmark on most of the
 * devices this ships to.
 *
 * QUESTS IS OPT-IN, via `showQuests`. Only the three browsing screens — Home,
 * Community, Marketplace — pass it, from their Tabs.Screen entries in
 * (app)/_layout.tsx; every other route gets the header without it. It sits
 * first in the icon group, before the bell, and opens the Quests screen
 * (today's five quests from /api/v1/quests). Its badge is quests left today:
 * the unfinished count, 5 → 0. Opening the screen does not clear it; only
 * finishing quests does. It comes from the server per person, so every
 * account shows its own number.
 */
export function AppHeader({
  showQuests = false,
  topTabs = false,
}: {
  showQuests?: boolean;
  /**
   * Drawn as part of the top chrome (redesign phase 1, 29 Nov 2026): the bell
   * moves to the Alerts tab in the row under this bar, and a Search button
   * takes its place.
   */
  topTabs?: boolean;
} = {}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { viewer, acting, unread, isPending, isFetching, isError, error, dataUpdatedAt } = useHome();
  const queryClient = useQueryClient();
  const { session } = useSession();

  const quests = useQuests({ enabled: showQuests });
  const questBadge = quests.data ? quests.data.quests.filter((q) => !q.completed).length : 0;
  // Ride the bell's refreshes. The tabs stay mounted, so on its own this query
  // only refetches on mount and app foreground; /home also refetches on focus
  // and on every Pusher event, which is when the bell's count moves. Joins a
  // fetch already in flight rather than starting a second one.
  const refetchQuests = quests.refetch;
  useEffect(() => {
    if (showQuests && dataUpdatedAt) void refetchQuests({ cancelRefetch: false });
  }, [showQuests, dataUpdatedAt, refetchQuests]);
  const questsResetAt = quests.data?.resetsAt;
  useEffect(() => {
    if (!showQuests || !questsResetAt) return;

    const resetDelay = Date.parse(questsResetAt) - Date.now();
    const timeout = setTimeout(
      () => void refetchQuests({ cancelRefetch: false }),
      Math.max(0, resetDelay) + 1_000,
    );
    return () => clearTimeout(timeout);
  }, [showQuests, questsResetAt, refetchQuests]);

  // The badges below count the acting shop's inbox while acting as it (see
  // `unread` on /api/v1/home), so the channel that refreshes them is the
  // shop's: notifications to the shop are published there, not to the person.
  const inboxChannelId = acting?.orgUserId ?? session?.user.id;
  useEffect(() => {
    if (!inboxChannelId) return;
    return subscribeToUserChannel(
      inboxChannelId,
      () => undefined,
      undefined,
      undefined,
      () => {
        void queryClient.invalidateQueries({ queryKey: ["home"] });
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      },
    ) ?? undefined;
  }, [queryClient, inboxChannelId]);

  // A 401 is not a connection problem, and saying so would be the last thing
  // someone reads before being bounced to the login screen. By the time the
  // query fails this way the interceptor has already tried to refresh and given
  // up, so the session is cleared and (app)/_layout.tsx is one render away from
  // replacing this whole tree.
  const offline = isError && !(error instanceof ApiError && error.code === "UNAUTHENTICATED");

  // ── Whose Leaves the pill shows (25 Sep 2026) ──────────────────────────────
  //
  // Acting as a shop, the SHOP's: /api/v1/home reads the same X-Baylo-Org
  // header every request carries and returns `acting` with the shop's balance.
  // Same query, same refreshes as the person's balance -- no second fetch.
  //
  // A SWITCH IS IMMEDIATE BECAUSE IT INVALIDATES THIS QUERY: every switch path
  // (Profile's shop picker and "Switch to Myself", the post
  // flow's "Post as myself") calls invalidateQueries() straight after, so
  // /home refetches as the new identity. Until it lands, the cached answer
  // belongs to the OLD identity, so while it disagrees with this device's
  // context AND a fetch is in flight the pill shows the dash -- never the
  // other account's number. Once nothing is in flight, the server's answer
  // wins: a context it refused comes back `acting: null`, and the person is
  // then who a boost would charge.
  //
  // getActingOrgId() is read fresh, not held: the switch re-renders this via
  // the query's fetching state. See (app)/profile.tsx on why the context is not state.
  const answeredFor = acting?.organizationId ?? null;
  const pillStale = answeredFor !== getActingOrgId() && isFetching;
  const pillValue =
    (isPending && viewer === undefined) || pillStale
      ? null
      : acting
        ? acting.leaves
        : (viewer?.leaves ?? 0);

  // The spec's second breakpoint. Only the header reflows; everything below it
  // is on flex and needs nothing.
  const tight = width <= breakpoint.tight;

  return (
    <View style={{ backgroundColor: color.surface }}>
      {/* paddingTop rather than SafeAreaView: the header must PAINT behind the
          status bar and merely inset its contents. A SafeAreaView here would
          leave an unpainted strip above it in whatever the window colour is. */}
      <View style={{ paddingTop: insets.top }}>
        <View
          style={[
            s.row,
            {
              height: topTabs ? TOP_ROW : space.header.row,
              marginBottom: space.header.bottom,
              paddingHorizontal: tight ? space.screenXTight : space.screenX,
            },
          ]}
        >
          {/*
            The wordmark is what yields. The spec is explicit that the Leaves
            pill never shrinks, so the pill is the rigid one and this is the
            flexible one — at 360 px with a five-digit balance and a 99+ badge
            the space has to come from somewhere, and a clipped "Bayl…" is a
            better failure than a balance the reader cannot trust.
          */}
          <Text
            style={[
              textStyle(tight ? type.wordmarkTight : type.wordmark),
              // flexShrink is 0 by default in React Native, unlike CSS. Without
              // this the wordmark refuses to give ground and the row overflows
              // instead of eliding — which is the opposite of the rule above.
              { color: color.ink, flexShrink: 1 },
              topTabs ? { fontSize: tight ? 23 : 26, letterSpacing: -0.5 } : null,
            ]}
            numberOfLines={1}
            accessibilityLabel="Baylo"
          >
            Baylo<Text style={s.wordmarkDot}>.</Text>
          </Text>

          {/* Four icons sit here since the bell came back (floating dock, 30
              Nov 2026), so in that bar they pack closer: the wordmark is what
              yields when space runs out, and "Bay…" on a 360 phone was the
              result. */}
          <View style={[s.actions, { gap: topTabs ? (tight ? 0 : 2) : tight ? space.header.gapTight : space.header.gap }]}>
            <View ref={topTabs ? tourTarget("leaves") : undefined} collapsable={false}>
            <LeavesPill
              // A dash, not 0. Before the first response lands the balance is
              // unknown, and 0 is a number someone might act on. The same dash
              // covers the moment after a switch; see pillValue above.
              value={pillValue}
              owner={acting && !pillStale ? acting.name : undefined}
              stale={offline}
              tight={tight}
            />
            </View>

            {/* In the tab screens' bar (topTabs) Quests is a dock tab now
                (30 Nov 2026); the query above still runs to keep its count fresh. */}
            {showQuests && !topTabs ? (
              <View collapsable={false}>
              <HeaderIconButton
                label="Quests"
                count={questBadge}
                tight={tight}
                compact={topTabs}
                onPress={() => router.push("/quests")}
              >
                <QuestIcon
                  size={topTabs ? TOP_ICON.size : icon.headerAction.size}
                  stroke={topTabs ? TOP_ICON.stroke : icon.headerAction.stroke}
                  color={color.ink}
                />
              </HeaderIconButton>
              </View>
            ) : null}

            {topTabs ? (
              <View ref={tourTarget("headerSearch")} collapsable={false}>
              <HeaderIconButton
                label="Search"
                count={0}
                tight={tight}
                compact={topTabs}
                // The full search page (boards 1c/1d/1j, phase 2): listings,
                // people, shops and hubs in one box.
                onPress={() => router.push("/search")}
              >
                <SearchIcon
                  size={topTabs ? TOP_ICON.size : icon.headerAction.size}
                  stroke={topTabs ? TOP_ICON.stroke : icon.headerAction.stroke}
                  color={color.ink}
                />
              </HeaderIconButton>
              </View>
            ) : null}

            {/* The bell is back in the top bar on every screen (floating dock,
                30 Nov 2026): the Alerts tab left with the six-icon row. */}
            <View ref={topTabs ? tourTarget("bell") : undefined} collapsable={false}>
            <HeaderIconButton
              label="Notifications"
              count={unread?.notifications ?? 0}
              tight={tight}
              compact={topTabs}
              // It opens something now. This was `() => {}` for the life of the
              // client while the badge beside it reported a real, accurate,
              // unreachable number — see the note at the top of
              // `app/notifications.tsx`.
              onPress={() => router.navigate("/(app)/alerts")}
            >
              <BellIcon
                size={topTabs ? TOP_ICON.size : icon.headerAction.size}
                stroke={topTabs ? TOP_ICON.stroke : icon.headerAction.stroke}
                color={color.ink}
              />
            </HeaderIconButton>
            </View>

            <HeaderIconButton
              label="Messages"
              count={unread?.messageConversations ?? 0}
              tight={tight}
              compact={topTabs}
              onPress={() => router.push("/messages")}
            >
              <MessageIcon
                size={topTabs ? TOP_ICON.size : icon.headerAction.size}
                stroke={topTabs ? TOP_ICON.stroke : icon.headerAction.stroke}
                color={color.ink}
              />
            </HeaderIconButton>
            {/* The account dropdown that sat here on the profile went with
                the Menu tab (board 6, phase 5): its items are on that page. */}
          </View>
        </View>
      </View>

      {/*
        Under the top bar, above everything else, and pinned. It lives here
        rather than on the Home screen so it survives a tab change — the
        connection is gone on Trades too. The divider goes BELOW it so the
        header always ends in one rule, whether or not the bar is showing.
      */}
      {offline ? <OfflineBar lastSyncedAt={dataUpdatedAt || null} /> : null}
      <Divider />
    </View>
  );
}

/**
 * The Leaves balance. Fixed height, never shrinks, tabular numerals.
 *
 * `tabular-nums` is honoured on iOS and is a no-op on Android, where React
 * Native exposes no way to switch on an OpenType feature. That asymmetry is
 * survivable because nothing here is positioned off the digits' width: the pill
 * hugs its content and the row reserves space for it before the wordmark. The
 * digits may breathe by a pixel on Android; nothing moves.
 *
 * `stale` is the offline treatment — the numerals drop to the disabled grey.
 * The balance is the one number on this screen someone might act on, and while
 * the app cannot reach the server it is a number of unknown age.
 *
 * EXPORTED for the Home redesign (preview), which sits it in the search row
 * beside FilterButton. `style` is merged LAST so that row can give it the
 * filter button's 44 box and radius without a second copy of the pill.
 */
export function LeavesPill({
  value,
  stale,
  tight,
  style,
  owner,
}: {
  value: number | null;
  stale: boolean;
  tight: boolean;
  style?: StyleProp<ViewStyle>;
  /** Whose balance, for screen readers, when it is not the person's own. */
  owner?: string;
}) {
  const leaf = tight ? icon.headerLeafTight : icon.headerLeaf;
  const ink = stale ? color.inkStale : color.forest;

  return (
    <View
      style={[
        s.pill,
        {
          height: tight ? size.leaves.headerPillTight : size.leaves.headerPill,
          borderRadius: tight ? radius.leavesPillHeaderTight : radius.leavesPillHeader,
          paddingLeft: tight ? size.leaves.headerPillLeftTight : size.leaves.headerPillLeft,
          paddingRight: tight ? size.leaves.headerPillRightTight : size.leaves.headerPillRight,
        },
        style,
      ]}
      accessibilityRole="text"
      accessibilityLabel={
        value === null ? "Points balance loading" : `${owner ? `${owner} balance, ` : ""}${value} points`
      }
    >
      <LeafIcon size={leaf.size} stroke={leaf.stroke} color={ink} />
      <Text
        style={[textStyle(tight ? type.leavesHeaderTight : type.leavesHeader), { color: ink }]}
      >
        {value === null ? "—" : formatLeaves(value)}
      </Text>
    </View>
  );
}

/**
 * A 44 px target with a count on it.
 *
 * The glyph is 21 px inside a 44 px box, so most of what a thumb lands on is
 * empty space around the mark. That is the point — the artboard draws no button
 * chrome at all, and the only thing keeping this reachable is the box being
 * much larger than what it contains. At the tight breakpoint the box gives up
 * width and keeps its height: height is the axis a thumb misses on in a row of
 * icons, so it is the one that is fixed.
 */
function HeaderIconButton({
  label,
  count,
  tight,
  compact = false,
  onPress,
  children,
}: {
  label: string;
  count: number;
  tight: boolean;
  /** Narrower, for the four-icon top bar. Height (the thumb's axis) is kept. */
  compact?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${label}, ${count} unread` : label}
      style={{
        width: compact ? (tight ? 34 : 38) : tight ? size.control.headerIconTight : size.control.headerIcon,
        height: size.control.headerIcon,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {children}
      {count > 0 ? <UnreadBadge count={count} /> : null}
    </Pressable>
  );
}

/**
 * 17 px tall, capped at 99+, ringed in the surface colour.
 *
 * The ring is not decoration. The badge overlaps the glyph it belongs to, and
 * a bright green shape on a dark stroke at 10 px has no edge of its own; the
 * 2 px of surface around it is what separates the two. It is drawn as a border
 * rather than a shadow so it renders identically on both platforms.
 *
 * "99+" is wider than a digit, so it also shifts 4 px further right — otherwise
 * the third glyph pushes past the button's own box and clips against whatever
 * is beside it.
 */
function UnreadBadge({ count }: { count: number }) {
  const label = formatBadge(count);
  const wide = label === "99+";

  return (
    <View
      style={[
        s.badge,
        {
          height: size.badge.unread,
          minWidth: size.badge.unread,
          borderRadius: radius.unreadBadge,
          borderWidth: border.unreadRing,
          paddingHorizontal: wide ? size.badge.unreadXWide : size.badge.unreadX,
          top: size.badge.unreadTop,
          right: wide ? size.badge.unreadRightWide : size.badge.unreadRight,
        },
      ]}
      // The count is already in the button's accessibilityLabel; announcing it
      // twice makes the button read "Messages, 3 unread, 3".
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={[textStyle(type.unreadBadge), { color: "#ffffff" }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  actions: { flexShrink: 0, flexDirection: "row", alignItems: "center" },
  menuAnchor: { position: "relative" },
  pill: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: size.leaves.gap,
    backgroundColor: color.homeYellow,
    borderWidth: 0,
    borderColor: color.homeYellow,
  },
  wordmarkDot: { color: color.homeYellow },
  badge: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    // Red, like the dock's counts (john, 1 Dec 2026). rd.red.
    backgroundColor: "#c8361d",
    borderColor: color.surface,
  },
});
