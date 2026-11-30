import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { AppHeader } from "./AppHeader";
import { BellIcon, CommunityIcon, HomeIcon, MenuIcon, StoreIcon, SwapIcon, type IconProps } from "./icons";
import { useHome } from "../api/home";
import { useNeedsTodayCount } from "../api/trades";
import { formatBadge } from "../lib/format";
import { tourTarget } from "../tutorial/store";
import { color, icon } from "../theme/tokens";
import type { TabBarProps } from "./TabBar";

/**
 * THE TOP CHROME (redesign phase 1, 29 Nov 2026): the white header bar and,
 * under it, one row of six icon tabs — the Facebook layout the design
 * approved. It replaces the bottom bar, so everything is one tap from the top.
 *
 *   Home    → `index`        the feed: composer, stories, posts
 *   People  → `people`       follow requests and who you follow
 *   Market  → `marketplace`  board 2: search listings, chips, the grid (phase 2)
 *   Trades  → `trades`       with the "needs you today" count
 *   Alerts  → `alerts`       notifications under the tab row; carries the unread count
 *   Menu    → `profile`
 *
 * Drawn by the navigator's `tabBar` prop with `tabBarPosition: "top"`, so it
 * sits above every tab screen and the screens below draw no status-bar inset
 * of their own (see `useTopInset`). Routes that cover the whole screen with
 * their own bar (a listing, a profile, a hub, quests, messages) hide it.
 */

type Glyph = (props: IconProps) => React.JSX.Element;
type Tab = { key: string; label: string; Glyph: Glyph; route?: string; push?: string };

const TABS: Tab[] = [
  { key: "home", label: "Home", Glyph: HomeIcon, route: "index" },
  { key: "people", label: "People", Glyph: CommunityIcon, route: "people" },
  { key: "market", label: "Market", Glyph: StoreIcon, route: "marketplace" },
  { key: "trades", label: "Trades", Glyph: SwapIcon, route: "trades" },
  { key: "alerts", label: "Alerts", Glyph: BellIcon, route: "alerts" },
  { key: "menu", label: "Menu", Glyph: MenuIcon, route: "profile" },
];

/** Routes that draw their own full-height bar and so take the chrome away. */
export const CHROMELESS_ROUTES = new Set(["item", "user", "hub", "connections", "quests", "messages", "me"]);

export function TopChrome({ state, navigation }: TabBarProps) {
  const router = useRouter();
  const needsToday = useNeedsTodayCount();
  const { unread } = useHome();
  const current = state.routes[state.index]?.name ?? "";
  if (CHROMELESS_ROUTES.has(current)) return null;

  return (
    <View style={s.wrap}>
      <AppHeader showQuests={current === "index" || current === "marketplace"} topTabs />
      <View ref={tourTarget("tabRow")} collapsable={false} style={s.row} accessibilityRole="tablist">
        {TABS.map((tab) => {
          const route = tab.route ? state.routes.find((r) => r.name === tab.route) : undefined;
          const focused = !!tab.route && current === tab.route;
          const count =
            tab.key === "trades" ? needsToday : tab.key === "alerts" ? (unread?.notifications ?? 0) : 0;
          const onPress = () => {
            if (tab.push) {
              router.push(tab.push as never);
              return;
            }
            if (!route) return;
            const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
          };
          const ink = focused ? color.forest : color.inkMuted;
          return (
            <Pressable
              key={tab.key}
              ref={tab.key === "trades" ? tourTarget("trades") : undefined}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={count > 0 ? `${tab.label}, ${count} new` : tab.label}
              style={s.item}
            >
              <View>
                <tab.Glyph
                  size={icon.tabActive.size + 2}
                  stroke={focused ? icon.tabActive.stroke : icon.tabInactive.stroke}
                  color={ink}
                />
                {count > 0 ? (
                  <View style={s.badge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <Text style={s.badgeText}>{formatBadge(count)}</Text>
                  </View>
                ) : null}
              </View>
              <View style={[s.underline, focused && { backgroundColor: color.forest }]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: color.surface },
  row: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.divider,
  },
  item: { flex: 1, alignItems: "center", justifyContent: "flex-end", paddingTop: 8, height: 48 },
  underline: { alignSelf: "stretch", height: 3, marginTop: 9, marginHorizontal: 10, borderRadius: 2 },
  badge: {
    position: "absolute",
    top: -6,
    right: -12,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: color.surface,
    backgroundColor: "#d93025",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
});
