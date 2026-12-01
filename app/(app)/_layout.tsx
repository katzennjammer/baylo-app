import { Redirect, Tabs } from "expo-router";
import { View } from "react-native";

import { useTradeRealtime } from "../../src/api/trade-realtime";
import { useActingShopUserId } from "../../src/api/home";
import { Splash } from "../../src/components/Splash";
import { type TabBarProps } from "../../src/components/TabBar";
import { TopChrome } from "../../src/components/TopTabs";
import { FloatingDock } from "../../src/components/FloatingDock";
import { TopChromeContext } from "../../src/lib/top-chrome";
import { TutorialOverlay } from "../../src/components/tutorial/TutorialOverlay";
import { useSession } from "../../src/auth/session";
import { useAdoptShopOnSignIn } from "../../src/auth/adopt-shop";
import { useOpeningTierSync } from "../../src/media/useOpeningTierSync";
import { useBracketSync } from "../../src/api/brackets";
import { usePushNotifications } from "../../src/notifications/push";

/**
 * The (app) group: everything behind the session gate.
 *
 * ONE guard, at the group root, rather than a check inside each screen. Every
 * route in this tree is reached through this layout, so a screen added tomorrow
 * is protected by having been put in the folder — which is the only kind of
 * guard that stays correct as screens get added.
 *
 * The redirect is not the security boundary and is not pretending to be one.
 * Every /api/v1 route calls resolveSession() and answers 401 without a valid
 * Bearer token; this only decides which screen a person looks at. It is also
 * what handles a mid-session logout: when the refresh interceptor gives up on a
 * revoked token it clears the session, this layout re-renders with none, and
 * whatever tab was open is replaced by the login screen.
 *
 * THE BAR, left to right: Home, Community, Post, Trades, Profile.
 *
 * Messages used to hold the fourth slot and is now a header icon. A bottom tab
 * costs a fifth of the bar permanently, and the bar is for the places you go to
 * do the app's job — look at what is offered, list a thing, run a trade.
 * Messages is where you go when a trade is already happening, which is a
 * notification-shaped need rather than a destination-shaped one: as a header
 * icon it keeps its unread count visible from every tab. The slot it freed went
 * to Marketplace, and then — once the redesigned Home became the marketplace
 * — to Community, the old feed.
 *
 * The route itself is untouched. `href: null` leaves it navigable, so
 * router.push("/messages") from the header still lands, deep links still
 * resolve, and the screen keeps its place in the group's guard.
 *
 * WHAT `href: null` DOES NOT DO IS TAKE IT OFF THIS BAR. expo-router turns the
 * prop into `tabBarButton: () => null` and `tabBarItemStyle: display none`,
 * which only the navigator's own bar reads; a bar that draws itself never sees
 * them. Keeping a route off THIS bar is done by leaving it out of `TABS` in
 * TabBar.tsx, which is where that is written down.
 *
 * THE BAR IS DRAWN, NOT CONFIGURED. See the note at the top of TabBar — the
 * spec's geometry is not reachable through screenOptions. Everything the
 * navigator would style is therefore left alone here.
 */
/**
 * The header for the three browsing screens — Home, Community, Marketplace —
 * which are the only ones that carry the Quests icon.
 *
 * PER-SCREEN HEADER DIFFERENCES LIVE ON THE Tabs.Screen, not in the screen
 * file. That is the convention already here (`headerShown: false` on Trades,
 * item, user, connections): the navigator mounts the header, so the screen's
 * entry in this layout is the one place that decides which header it gets.
 * Every other route falls through to `screenOptions` and renders AppHeader
 * exactly as before.
 *
 * Defined once at module scope so the three entries share one function rather
 * than three identical inline lambdas.
 */
/**
 * Quests and Messages are reached from the top bar and draw no tab row
 * (CHROMELESS_ROUTES), so they keep the plain app header of their own.
 */

export default function AppLayout() {
  const { session, isLoading } = useSession();

  // The partner's phone. Held here, for exactly as long as there is a session,
  // and released — socket and all — when there is not. See trade-realtime.ts.
  useTradeRealtime(session?.user.id);
  // And the SHOP's, while acting as one (27 Sep 2026). A shop's trade events
  // are published to its backing row's channel, which the person's channel
  // never hears -- owner and staff alike. /api/pusher/auth grants any ACTIVE
  // member; null when not acting, and the hook holds nothing.
  useTradeRealtime(useActingShopUserId(!!session) ?? undefined);
  // The opening film's cached tier, for the NEXT launch. Background only: by
  // the time this layout mounts the film has already played. See the hook.
  useOpeningTierSync(!!session);
  useBracketSync(!!session);
  // Phone notifications: registers this phone once signed in, and opens the
  // right screen when one is tapped. See src/notifications/push.ts.
  usePushNotifications(session?.user.id);
  // A shop-only owner starts in shop mode right after sign-in, not only once
  // the Profile tab is opened. See src/auth/adopt-shop.ts.
  useAdoptShopOnSignIn(session?.user.id);

  // tone="boot": this is the initial session read, on the cold-start path.
  if (isLoading) return <Splash tone="boot" waitingOn="Reading your saved session from secure storage" />;
  if (!session) return <Redirect href="/(auth)/login" />;

  return (
    // The wrapper exists for the tour: it has to draw over the header and the
    // tab bar, both of which live inside <Tabs>, so it is a sibling AFTER the
    // navigator rather than a child of any screen. See TutorialOverlay.
    <View style={{ flex: 1 }}>
    <TopChromeContext.Provider value>
    <Tabs
      // THE TOP CHROME (redesign phase 1, 29 Nov 2026): the header and the
      // six-tab row are drawn ONCE, above every tab screen, by the tab bar
      // itself at the top. Screens therefore draw no header of their own
      // and no status-bar inset (see useUnderTopChrome). See TopTabs.tsx.
      screenOptions={{ headerShown: false, tabBarPosition: "top" }}
      // "history", not the navigator's default "firstRoute". The hidden routes
      // below (item, user, hubs, hub, messages) are TABS, and router.back() on
      // a tab asks this navigator, not a stack, where to go. Under "firstRoute"
      // the answer is always the first tab — so opening a listing from
      // Marketplace and pressing back landed on Home. "history" returns to the
      // tab that was open before, which is what a hidden tab reached by push
      // should do.
      backBehavior="history"
      // The cast, and why it is here rather than an import. BottomTabBarProps
      // lives inside expo-router's vendored copy of react-navigation and has no
      // importable path; reaching into expo-router/build/… for it buys a type
      // that can move on any patch release. TabBarProps declares the four
      // members this bar actually touches, and the object the navigator passes
      // structurally contains all four — the cast is asserting that and nothing
      // more. Same reasoning as the tabBarButton props in the previous version
      // of this file.
      tabBar={(props) => <TopChrome {...(props as unknown as TabBarProps)} />}
    >
      {/* HOME REDESIGN (preview branch). The old feed keeps its route (`index`)
          and is labelled Community on the bar. Marketplace leaves the bar to
          keep five slots with Post centred — it is dropped from `TABS` in
          TabBar.tsx, NOT by the `href: null` below — and stays navigable, with
          the new Home linking to it (See all, Filter).

            HOME DRAWS ITS OWN PINNED HEADER. Its safe-area inset and status-bar
            style belong to the Home screen; other tabs keep AppHeader unchanged. */}
      {/* The old browse screen. Off the tab row since phase 2 (Market is
          `marketplace`), kept navigable so no old link breaks. */}
      <Tabs.Screen name="home" options={{ href: null, title: "Browse" }} />
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="people" options={{ title: "People" }} />
      <Tabs.Screen name="post" options={{ title: "Post" }} />
      {/* THE ONLY TAB THAT DRAWS ITS OWN BAR.

          §3.5 of the offer/trades spec gives Trades a running y that starts at 0
          with a 44 status bar. `AppHeader` above it would push every measured
          value in that table down by its own height, so the navigator's header
          is off. There is no in-screen `Trades` title either (removed 26 Sep
          2026) — it only repeated this tab's label. Every other tab keeps the
          wordmark, the Leaves pill and the two icons. */}
      <Tabs.Screen name="trades" options={{ title: "Trades", headerShown: false }} />
      {/* The bell: notifications inline under the tab row (Nov 2026). */}
      <Tabs.Screen name="alerts" options={{ title: "Alerts" }} />
      {/* The three-line Menu tab (board 6). Your own profile is `me`. */}
      <Tabs.Screen name="profile" options={{ title: "Menu" }} />

      {/* THE OFFER FLOW IS NOT HERE ANY MORE. It lives at `app/offer.tsx`, a
          root route pushed OVER this navigator, for the same reason `post-item`
          is: the offer screen pins its own bottom bar and this bar would sit
          under it. Same arrangement, same reasoning — see the note at the top of
          `app/offer.tsx`. `router.push("/offer")` still resolves, because the
          path never depended on the folder. */}

      {/* Reachable, not listed. See the header note above.

          FLAT FILES, NOT NESTED DIRECTORIES. `item` takes its id as a query
          param (`/item?id=…`) rather than living at `item/[id].tsx`, and that
          is a deliberate narrowing: expo-router's documented Tabs.Screen `name`
          is a direct child of this group, and whether a nested "item/[id]"
          resolves as a tab screen is not something the SDK 57 docs state. The
          query-param form is fully documented — useLocalSearchParams() returns
          URL parameters including the query string — so it is the version that
          cannot break on a patch release. */}
      {/* The Market tab since redesign phase 2 (board 2). */}
      <Tabs.Screen name="marketplace" options={{ title: "Market" }} />
      {/* Quests is off the bar (five slots, Post centred) and reached from the
          header icon on Home, Community and Marketplace — see `questsHeader`.
          Refetches on focus; see the note in quests.tsx. */}
      <Tabs.Screen name="quests" options={{ href: null, title: "Quests", headerShown: false }} />
      <Tabs.Screen name="messages" options={{ href: null, title: "Messages", headerShown: false }} />
      <Tabs.Screen name="item" options={{ href: null, title: "Item", headerShown: false }} />
      <Tabs.Screen name="user" options={{ href: null, title: "Profile", headerShown: false }} />
      {/* Your profile (board 8), opened from the Menu. */}
      <Tabs.Screen name="me" options={{ href: null, title: "Your profile", headerShown: false }} />
      <Tabs.Screen name="connections" options={{ href: null, title: "Connections", headerShown: false }} />

      {/* The Safe-Zone map and one hub's listings. Same flat-file, query-param
          arrangement as `item` above, and for the same reason. */}
      {/* No app header on one hub's page: its map strip runs to the top edge. */}
      <Tabs.Screen name="hub" options={{ href: null, title: "Safe hub", headerShown: false }} />
    </Tabs>
    </TopChromeContext.Provider>
    {/* The floating dock (30 Nov 2026): over every tab screen, under the tour. */}
    <FloatingDock />
    <TutorialOverlay />
    </View>
  );
}
