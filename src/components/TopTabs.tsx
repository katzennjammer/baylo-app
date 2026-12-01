import { View } from "react-native";

import { color } from "../theme/tokens";
import { AppHeader } from "./AppHeader";
import type { TabBarProps } from "./TabBar";

/**
 * THE TOP CHROME: the white header bar above every tab screen.
 *
 * Redesign phase 1 (29 Nov 2026) drew a row of six icon tabs under it, the
 * Facebook layout. The floating dock (30 Nov 2026, design B2) replaced that
 * row: Home, Market, Trades and Profile moved into the dark dock at the
 * bottom (FloatingDock.tsx), the bell moved into this bar, and People moved
 * onto the Profile page. What is left here is the header alone.
 *
 * Drawn by the navigator's `tabBar` prop with `tabBarPosition: "top"`, so it
 * sits above every tab screen and the screens below draw no status-bar inset
 * of their own (see `useUnderTopChrome`). Routes that cover the whole screen
 * with their own bar (a listing, a profile, a hub, quests, messages) hide it.
 */

/** Routes that draw their own full-height bar and so take the chrome away. */
export const CHROMELESS_ROUTES = new Set(["item", "user", "hub", "connections", "quests", "messages", "me"]);

export function TopChrome({ state }: TabBarProps) {
  const current = state.routes[state.index]?.name ?? "";
  if (CHROMELESS_ROUTES.has(current)) return null;
  return (
    <View style={{ backgroundColor: color.surface }}>
      <AppHeader showQuests topTabs />
    </View>
  );
}
