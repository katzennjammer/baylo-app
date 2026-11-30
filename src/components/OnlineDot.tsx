import { View } from "react-native";

import { isOnline } from "../lib/presence";

/**
 * The green online dot, drawn over an avatar's bottom-right edge. Renders
 * nothing unless `lastSeenAt` is within the online window. The parent must be
 * the avatar's own box (position relative, the default).
 */
export function OnlineDot({ lastSeenAt, size = 14, ring = "#ffffff", inset = 0, top = false }: { lastSeenAt: string | null | undefined; size?: number; ring?: string; inset?: number; /** Top-right instead, when something else sits bottom-right. */ top?: boolean }) {
  if (!isOnline(lastSeenAt)) return null;
  return (
    <View
      accessibilityLabel="Online now"
      pointerEvents="none"
      style={{
        position: "absolute",
        right: inset,
        ...(top ? { top: inset } : { bottom: inset }),
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: "#2fb344",
        borderWidth: Math.max(2, Math.round(size / 6)),
        borderColor: ring,
      }}
    />
  );
}
