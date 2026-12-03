import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Circle, Path } from "react-native-svg";

import { useHome } from "../api/home";
import { getActingOrgId } from "../api/org-context";
import { orgLogoUrl, useOrganizations } from "../api/organizations";
import { useNewFollowers } from "../api/notifications";
import { useQuests } from "../api/quests";
import { useNeedsTodayCount } from "../api/trades";
import { DOCK_GAP, DOCK_HEIGHT, dockShown, emitDockReselect, showDock, useDockHidden } from "../lib/dock";
import { rd, rf } from "../theme/redesign";
import { tourTarget } from "../tutorial/store";
import { Glyph, HomeIcon, QuestIcon, StoreIcon, SwapIcon } from "./icons";
import { RdFace } from "./profile/RdProfile";

/**
 * THE FLOATING DOCK (30 Nov 2026, design B2, chosen on the live mockup).
 *
 * Replaces the six-icon row under the top bar. A dark pill holds four tabs
 * (Home, Market, Trades, and your photo for the Profile/menu page), and a
 * separate yellow circle beside it is Post. Tapping Post opens a speed dial:
 * labelled round buttons rise above it (Post an item, Share to your story)
 * and the + turns into ×. Food is posted from Post an item, as before (john
 * took the separate Post food choice out after trying it, 30 Nov 2026).
 *
 * While the list under it scrolls down the dock slides away to the left; a
 * small dark circle stays at the bottom left, and tapping it (or scrolling up)
 * springs the dock back out sideways from that circle. See src/lib/dock.ts for the scroll side.
 *
 * Drawn ONCE, by (app)/_layout, as a sibling after the navigator, so it floats
 * over every tab screen. It shows only on the four tab routes plus People and
 * Alerts (reached from the Profile page and the bell); every other route in the
 * group draws its own full-height page and the dock steps aside.
 */

type TabKey = "home" | "market" | "trades" | "quests" | "profile";
const TABS: { key: TabKey; label: string; path: string; href: string }[] = [
  { key: "home", label: "Home", path: "/", href: "/(app)" },
  { key: "market", label: "Market", path: "/marketplace", href: "/(app)/marketplace" },
  { key: "trades", label: "Trades", path: "/trades", href: "/(app)/trades" },
  // Quests moved here from the top bar (john, 30 Nov 2026, design Q1), so the
  // top bar has room. The red count is quests not yet done this week.
  { key: "quests", label: "Quests", path: "/quests", href: "/(app)/quests" },
  { key: "profile", label: "Profile", path: "/profile", href: "/(app)/profile" },
];

/** Paths the dock is shown on. People and Alerts are tab routes without a tab. */
const DOCK_PATHS = new Set(["/", "/marketplace", "/trades", "/quests", "/profile", "/people", "/alerts"]);

const POST_ACTIONS = [
  { key: "item", label: "Post an item", href: "/post-item", bg: "#e7f3e9", ink: rd.green, Glyph: BoxGlyph },
  { key: "story", label: "Share to your story", href: "/share-story", bg: "#f1e8f8", ink: "#7a3fb0", Glyph: StoryGlyph },
] as const;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function FloatingDock() {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const needsToday = useNeedsTodayCount();
  const quests = useQuests();
  const newFollowers = useNewFollowers();
  const questsLeft = quests.data ? quests.data.quests.filter((q) => !q.completed).length : 0;
  // Five tabs: the open tab's name only shows where the pill has room for it.
  const labels = width >= 380;
  const { viewer, acting } = useHome();
  // Round 3 (john, 3 Dec 2026): in shop mode the face is the shop's logo.
  // Read from the shops list by the acting id, which is set the moment the
  // switch happens, rather than waiting for Home to refetch.
  const actingId = getActingOrgId();
  const actingShop = useOrganizations().data?.data.organizations.find((o) => o.id === actingId) ?? null;
  const hidden = useDockHidden();
  const [menu, setMenu] = useState(false);
  const dial = useRef(new Animated.Value(0)).current;

  const visible = DOCK_PATHS.has(pathname);
  const current = TABS.find((t) => t.path === pathname)?.key ?? null;

  // A new screen starts with the dock up, and an open menu never outlives it.
  useEffect(() => {
    showDock();
    setMenu(false);
  }, [pathname]);

  useEffect(() => {
    Animated.timing(dial, {
      toValue: menu ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [menu, dial]);

  if (!visible) return null;

  const bottom = DOCK_GAP + insets.bottom;
  // Sideways: the dock leaves to the left and comes back out of the dock circle
  // with a spring, fading and growing a little as it goes.
  const slideX = dockShown.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] });
  const fade = dockShown.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.6, 1], extrapolate: "clamp" });
  const grow = dockShown.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1], extrapolate: "clamp" });
  const orbIn = dockShown.interpolate({ inputRange: [0, 0.4], outputRange: [1, 0], extrapolate: "clamp" });

  const go = (tab: (typeof TABS)[number]) => {
    if (tab.key === current) {
      emitDockReselect();
      return;
    }
    router.navigate(tab.href as never);
  };

  const post = (href: string) => {
    setMenu(false);
    router.push(href as never);
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {menu ? (
        <Pressable style={s.scrim} onPress={() => setMenu(false)} accessibilityLabel="Close the post menu" />
      ) : null}

      {/* The speed dial: three labelled circles above the + */}
      {menu ? (
        <View style={[s.dial, { bottom: bottom + DOCK_HEIGHT + 16 }]} pointerEvents="box-none">
          {POST_ACTIONS.slice()
            .reverse()
            .map((a, i) => (
              <Animated.View
                key={a.key}
                style={{
                  opacity: dial,
                  transform: [{ translateY: dial.interpolate({ inputRange: [0, 1], outputRange: [16 + i * 6, 0] }) }],
                }}
              >
                <Pressable onPress={() => post(a.href)} accessibilityRole="button" accessibilityLabel={a.label} style={s.dialRow}>
                  <View style={s.dialLabel}>
                    <Text style={s.dialLabelText}>{a.label}</Text>
                  </View>
                  <View style={[s.dialCircle, { backgroundColor: a.bg }]}>
                    <a.Glyph size={24} color={a.ink} stroke={2.1} />
                  </View>
                </Pressable>
              </Animated.View>
            ))}
        </View>
      ) : null}

      {/* The dock circle: what is left of the dock while it is away. */}
      {hidden && !menu ? (
        <AnimatedPressable
          onPress={showDock}
          accessibilityRole="button"
          accessibilityLabel={needsToday > 0 ? `Show the menu bar, ${needsToday} trades need you` : "Show the menu bar"}
          style={[s.orb, { bottom, opacity: orbIn, transform: [{ scale: orbIn.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}
        >
          <Glyph size={22} color={rd.yellow} stroke={2.6}>
            <Circle cx="7" cy="7" r="1.6" />
            <Circle cx="17" cy="7" r="1.6" />
            <Circle cx="7" cy="17" r="1.6" />
            <Circle cx="17" cy="17" r="1.6" />
          </Glyph>
          {needsToday > 0 ? <View style={s.orbDot} /> : null}
        </AnimatedPressable>
      ) : null}

      <Animated.View
        style={[s.row, { bottom }, !menu && { opacity: fade, transform: [{ translateX: slideX }, { scale: grow }] }]}
        pointerEvents={hidden && !menu ? "none" : "box-none"}
      >
        <View ref={tourTarget("dock")} collapsable={false} style={[s.pill, menu && { opacity: 0.5 }]} accessibilityRole="tablist">
          {TABS.map((tab) => {
            const on = tab.key === current;
            const ink = on ? rd.ink : rd.white;
            const badge =
              (tab.key === "trades" && needsToday > 0 && !on) ||
              // New followers: a red dot on your photo until you open People.
              (tab.key === "profile" && !acting && newFollowers.count > 0);
            const count = tab.key === "quests" && questsLeft > 0 && !on ? questsLeft : 0;
            return (
              <Pressable
                key={tab.key}
                onPress={() => go(tab)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={badge ? `${tab.label}, ${needsToday} need you` : count ? `${tab.label}, ${count} left` : tab.label}
                ref={tab.key === "quests" ? tourTarget("quests") : undefined}
                collapsable={false}
                style={[s.tab, on && (labels ? s.tabOn : s.tabOnRound)]}
              >
                {tab.key === "profile" ? (
                  <View style={[s.face, { borderColor: on ? rd.ink : rd.white }]}>
                    <RdFace
                      uri={actingShop ? orgLogoUrl(actingShop.logoUrl) : acting ? null : (viewer?.avatar ?? null)}
                      name={actingShop?.name ?? acting?.name ?? viewer?.name ?? ""}
                      size={26}
                      bg="#cfe3c8"
                      ink={rd.green}
                      fontSize={12}
                    />
                  </View>
                ) : tab.key === "home" ? (
                  <HomeIcon size={22} color={ink} stroke={2.1} />
                ) : tab.key === "market" ? (
                  <StoreIcon size={22} color={ink} stroke={2.1} />
                ) : tab.key === "quests" ? (
                  <QuestIcon size={22} color={ink} stroke={2.1} />
                ) : (
                  <SwapIcon size={22} color={ink} stroke={2.1} />
                )}
                {on && labels ? <Text style={s.tabLabel}>{tab.label}</Text> : null}
                {badge ? <View style={s.badge} /> : null}
                {count ? (
                  <View style={s.count}>
                    <Text style={s.countText}>{count > 9 ? "9+" : count}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          ref={tourTarget("post")}
          onPress={() => setMenu((m) => !m)}
          accessibilityRole="button"
          accessibilityLabel={menu ? "Close the post menu" : "Post"}
          accessibilityState={{ expanded: menu }}
          style={[s.fab, menu && s.fabOpen]}
        >
          <Animated.View style={{ transform: [{ rotate: dial.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "45deg"] }) }] }}>
            <Glyph size={24} color={rd.ink} stroke={2.6}>
              <Path d="M12 5v14M5 12h14" />
            </Glyph>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

function BoxGlyph(p: { size: number; color: string; stroke?: number }) {
  return (
    <Glyph {...p}>
      <Path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" />
      <Path d="M4 7.5l8 4.5 8-4.5M12 12v9" />
    </Glyph>
  );
}

function StoryGlyph(p: { size: number; color: string; stroke?: number }) {
  return (
    <Glyph {...p}>
      <Circle cx="12" cy="12" r="8.5" strokeDasharray="3 2.6" />
      <Path d="M12 8.5v7M8.5 12h7" />
    </Glyph>
  );
}

const shadow = {
  shadowColor: "#000",
  shadowOpacity: 0.25,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 10 },
  elevation: 10,
};

/** The yellow + beside the dock. */
const FAB_SIZE = 52;

const s = StyleSheet.create({
  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(18,20,15,0.6)" },
  row: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  pill: {
    flex: 1,
    height: DOCK_HEIGHT,
    borderRadius: DOCK_HEIGHT / 2,
    backgroundColor: rd.ink,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 6,
    ...shadow,
  },
  tab: { height: 42, minWidth: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  tabOn: { backgroundColor: rd.yellow, paddingLeft: 10, paddingRight: 12 },
  tabOnRound: { backgroundColor: rd.yellow, width: 42 },
  count: {
    position: "absolute",
    top: 3,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: rd.red,
    borderWidth: 2,
    borderColor: rd.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { fontFamily: rf.bold, fontSize: 10, lineHeight: 12, color: rd.white },
  tabLabel: { fontFamily: rf.bold, fontSize: 13.5, color: rd.ink },
  face: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 4, right: 4, width: 9, height: 9, borderRadius: 5, backgroundColor: rd.red, borderWidth: 2, borderColor: rd.ink },
  // A touch smaller than the dock so the dock leads (design D2, john, 30 Nov
  // 2026): at the dock's own 64 the yellow + was the loudest thing on screen.
  fab: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    backgroundColor: rd.yellow,
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
    shadowColor: "#b48c14",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 7,
  },
  fabOpen: { backgroundColor: rd.white },
  dial: { position: "absolute", right: 20, alignItems: "flex-end", gap: 14 },
  dialRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  dialLabel: { backgroundColor: rd.white, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, ...shadow, shadowOpacity: 0.18 },
  dialLabelText: { fontFamily: rf.bold, fontSize: 14, color: rd.ink },
  dialCircle: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", ...shadow },
  orb: {
    position: "absolute",
    left: 16,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: rd.ink,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.9)",
    ...shadow,
  },
  orbDot: { position: "absolute", top: 3, right: 3, width: 10, height: 10, borderRadius: 5, backgroundColor: rd.red, borderWidth: 2, borderColor: rd.ink },
});
